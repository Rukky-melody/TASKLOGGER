'use strict';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-key-with-more-than-32-characters-123456';

const request = require('supertest');
const { startTestDB, clearTestDB, stopTestDB } = require('./setup');
const { createApp } = require('../server/app');
const { formatLagosDate } = require('../server/utils/countdown');

const CSRF = { 'X-Requested-With': 'XMLHttpRequest' };

function addDays(dateStr, delta) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d) + delta * 86400000);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

async function registerAgent(app, { name, email, password = 'Password123!' }) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/register').set(CSRF).send({ name, email, password });
  expect(res.status).toBe(201);
  return { agent, user: res.body.user };
}

describe('Logs API (CRUD, filters, stats, CSV export & user isolation)', () => {
  let app;
  let todayStr;
  let yesterdayStr;
  let twoDaysAgoStr;
  let tenDaysAgoStr;
  let tomorrowStr;

  beforeAll(async () => {
    await startTestDB();
    todayStr = formatLagosDate(new Date());
    yesterdayStr = addDays(todayStr, -1);
    twoDaysAgoStr = addDays(todayStr, -2);
    tenDaysAgoStr = addDays(todayStr, -10);
    tomorrowStr = addDays(todayStr, 1);
  });

  beforeEach(() => {
    app = createApp();
  });

  afterEach(async () => {
    await clearTestDB();
  });

  afterAll(async () => {
    await stopTestDB();
  });

  test('All /api/logs endpoints require authentication and CSRF on mutations', async () => {
    expect((await request(app).get('/api/logs')).status).toBe(401);
    expect((await request(app).get('/api/logs/stats')).status).toBe(401);
    expect((await request(app).get('/api/logs/export')).status).toBe(401);
    expect((await request(app).post('/api/logs').set(CSRF).send({})).status).toBe(401);
    expect((await request(app).post('/api/logs').send({})).status).toBe(403);
    expect((await request(app).patch('/api/logs/507f1f77bcf86cd799439011').send({})).status).toBe(403);
    expect((await request(app).delete('/api/logs/507f1f77bcf86cd799439011')).status).toBe(403);
    expect((await request(app).post('/api/logs/507f1f77bcf86cd799439011/restore')).status).toBe(403);
  });

  test('POST /api/logs creates log with defaults and validates inputs (incl. no future dates)', async () => {
    const { agent } = await registerAgent(app, { name: 'Ada', email: 'ada@example.com' });

    const created = await agent.post('/api/logs').set(CSRF).send({
      patientName: '  LAB-2026-001  ',
      resultType: 'Upper GI',
      notes: '  Antral gastritis  ',
    });
    expect(created.status).toBe(201);
    expect(created.body.log).toMatchObject({
      patientName: 'LAB-2026-001',
      resultType: 'Upper GI',
      status: 'Drafted',
      date: todayStr,
      notes: 'Antral gastritis',
    });

    const invalid = await agent.post('/api/logs').set(CSRF).send({
      patientName: '',
      resultType: 'BadType',
      date: tomorrowStr,
      notes: 'x'.repeat(501),
    });
    expect(invalid.status).toBe(422);
    expect(invalid.body.code).toBe('VALIDATION_ERROR');
    expect(invalid.body.fieldErrors.patientName).toBeDefined();
    expect(invalid.body.fieldErrors.resultType).toBeDefined();
    expect(invalid.body.fieldErrors.date).toBeDefined();
    expect(invalid.body.fieldErrors.notes).toBeDefined();
  });

  test('GET /api/logs supports search (with regex escaping), type, status, date filters, sort, and pagination', async () => {
    const { agent } = await registerAgent(app, { name: 'Filter User', email: 'filter@example.com' });

    const seed = [
      { patientName: 'LAB-001', resultType: 'Laboratory', status: 'Drafted', date: todayStr, notes: 'Hb 12.4 (normal)' },
      { patientName: 'UGI-002', resultType: 'Upper GI', status: 'Reviewed', date: todayStr, notes: 'Biopsy sent' },
      { patientName: 'LGI-003', resultType: 'Lower GI', status: 'Signed', date: yesterdayStr, notes: 'Polyp excised' },
      { patientName: 'HIS-004', resultType: 'Histology', status: 'Printed', date: twoDaysAgoStr, notes: 'Benign mucosa' },
      { patientName: 'SCN-005', resultType: 'Scan', status: 'Drafted', date: tenDaysAgoStr, notes: 'Old scan' },
    ];
    for (const item of seed) {
      const r = await agent.post('/api/logs').set(CSRF).send(item);
      expect(r.status).toBe(201);
    }

    // Default sort: date_desc, pagination
    const page1 = await agent.get('/api/logs?page=1&limit=2');
    expect(page1.status).toBe(200);
    expect(page1.body.items).toHaveLength(2);
    expect(page1.body.pagination).toEqual({ page: 1, limit: 2, total: 5, totalPages: 3 });
    expect(page1.body.items[0].date).toBe(todayStr);

    // Date=today
    const todayRes = await agent.get('/api/logs?date=today');
    expect(todayRes.body.pagination.total).toBe(2);

    // Date=week (rolling 7 days ending today)
    const weekRes = await agent.get('/api/logs?date=week');
    expect(weekRes.body.pagination.total).toBe(4);

    // Specific date
    const exactDateRes = await agent.get(`/api/logs?date=${yesterdayStr}`);
    expect(exactDateRes.body.items.map((x) => x.patientName)).toEqual(['LGI-003']);

    // Type filter
    const typeRes = await agent.get('/api/logs?type=Histology');
    expect(typeRes.body.items.map((x) => x.patientName)).toEqual(['HIS-004']);

    // Status filter (exact and grouped shortcuts)
    const draftRes = await agent.get('/api/logs?status=Drafted');
    expect(draftRes.body.pagination.total).toBe(2);
    const pendingRes = await agent.get('/api/logs?status=pending');
    expect(pendingRes.body.pagination.total).toBe(3);
    const completedRes = await agent.get('/api/logs?status=completed');
    expect(completedRes.body.pagination.total).toBe(2);

    // Search with regex special characters
    const searchRes = await agent.get('/api/logs').query({ q: '(normal)' });
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.items.map((x) => x.patientName)).toEqual(['LAB-001']);

    // Sort ascending
    const ascRes = await agent.get('/api/logs?sort=date_asc&limit=5');
    expect(ascRes.body.items[0].patientName).toBe('SCN-005');
  });

  test('PATCH /api/logs/:id updates fields and cycles status Drafted -> Reviewed -> Signed -> Printed -> Drafted', async () => {
    const { agent } = await registerAgent(app, { name: 'Edit User', email: 'edit@example.com' });
    const created = await agent.post('/api/logs').set(CSRF).send({
      patientName: 'AO-1',
      resultType: 'Laboratory',
    });
    const id = created.body.log.id;

    // Cycle through all statuses
    const s1 = await agent.patch(`/api/logs/${id}`).set(CSRF).send({ cycleStatus: true });
    expect(s1.body.log.status).toBe('Reviewed');
    const s2 = await agent.patch(`/api/logs/${id}`).set(CSRF).send({ cycleStatus: true });
    expect(s2.body.log.status).toBe('Signed');
    const s3 = await agent.patch(`/api/logs/${id}`).set(CSRF).send({ cycleStatus: true });
    expect(s3.body.log.status).toBe('Printed');
    const s4 = await agent.patch(`/api/logs/${id}`).set(CSRF).send({ cycleStatus: true });
    expect(s4.body.log.status).toBe('Drafted');

    // Update fields
    const edited = await agent.patch(`/api/logs/${id}`).set(CSRF).send({
      patientName: 'AO-1B',
      notes: 'Updated finding',
    });
    expect(edited.status).toBe(200);
    expect(edited.body.log.patientName).toBe('AO-1B');
    expect(edited.body.log.notes).toBe('Updated finding');

    // Malformed ID -> 404
    const badId = await agent.patch('/api/logs/not-an-id').set(CSRF).send({ notes: 'x' });
    expect(badId.status).toBe(404);
  });

  test('Soft delete hides log from list/stats/export, restore brings it back, permanent delete removes it', async () => {
    const { agent } = await registerAgent(app, { name: 'Undo User', email: 'undo@example.com' });
    const created = await agent.post('/api/logs').set(CSRF).send({
      patientName: 'DEL-1',
      resultType: 'Scan',
    });
    const id = created.body.log.id;

    const delRes = await agent.delete(`/api/logs/${id}`).set(CSRF);
    expect(delRes.status).toBe(200);
    expect(delRes.body.undoWindowSeconds).toBe(8);

    expect((await agent.get('/api/logs')).body.pagination.total).toBe(0);
    expect((await agent.get('/api/logs/stats')).body.totalLogged).toBe(0);

    // Restore
    const restoreRes = await agent.post(`/api/logs/${id}/restore`).set(CSRF);
    expect(restoreRes.status).toBe(200);
    expect(restoreRes.body.log.id).toBe(id);
    expect((await agent.get('/api/logs')).body.pagination.total).toBe(1);

    // Permanent delete
    const permRes = await agent.delete(`/api/logs/${id}?permanent=true`).set(CSRF);
    expect(permRes.status).toBe(200);
    expect(permRes.body.permanent).toBe(true);

    // Cannot restore after permanent delete
    const restoreAgain = await agent.post(`/api/logs/${id}/restore`).set(CSRF);
    expect(restoreAgain.status).toBe(404);
  });

  test('GET /api/logs/stats aggregates KPIs and all 5 result types server-side', async () => {
    const { agent } = await registerAgent(app, { name: 'Stats User', email: 'stats@example.com' });
    const rows = [
      { patientName: 'S1', resultType: 'Laboratory', status: 'Drafted', date: todayStr },
      { patientName: 'S2', resultType: 'Laboratory', status: 'Reviewed', date: todayStr },
      { patientName: 'S3', resultType: 'Upper GI', status: 'Signed', date: yesterdayStr },
      { patientName: 'S4', resultType: 'Histology', status: 'Printed', date: twoDaysAgoStr },
    ];
    for (const row of rows) {
      await agent.post('/api/logs').set(CSRF).send(row);
    }

    const stats = await agent.get('/api/logs/stats');
    expect(stats.status).toBe(200);
    expect(stats.body).toEqual({
      loggedToday: 2,
      totalLogged: 4,
      pendingDrafted: 2,
      signedPrinted: 2,
      byType: {
        Laboratory: 2,
        'Upper GI': 1,
        'Lower GI': 0,
        Histology: 1,
        Cytology: 0,
        Scan: 0,
      },
    });
  });

  test('GET /api/logs/export streams filtered CSV with header row and neutralised formulas', async () => {
    const { agent } = await registerAgent(app, { name: 'CSV User', email: 'csv@example.com' });
    await agent.post('/api/logs').set(CSRF).send({
      patientName: '=CMD|calc',
      resultType: 'Upper GI',
      status: 'Drafted',
      date: todayStr,
      notes: 'Contains, comma and "quotes"',
    });
    await agent.post('/api/logs').set(CSRF).send({
      patientName: 'SKIP-ME',
      resultType: 'Scan',
      status: 'Signed',
      date: yesterdayStr,
    });

    const csvRes = await agent.get('/api/logs/export?type=Upper%20GI');
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toMatch(/text\/csv/);
    expect(csvRes.headers['content-disposition']).toBe(
      `attachment; filename="ppa-logs-${todayStr}.csv"`
    );
    const text = csvRes.text;
    expect(text).toContain(
      'Date,Patient initials or case ID,Result Type,Status,S/N,Age,Sex,Time Given,Type of Test,Histology Number,USS Code,Type of Scan,Notes,Created At,Updated At'
    );
    expect(text).toContain("'=CMD|calc");
    expect(text).toContain('"Contains, comma and ""quotes"""');
    expect(text).not.toContain('SKIP-ME');
  });

  test('Strict user data isolation: users can never view, count, export, edit, delete, or restore another user\'s logs', async () => {
    const userA = await registerAgent(app, { name: 'User A', email: 'iso-a@example.com' });
    const userB = await registerAgent(app, { name: 'User B', email: 'iso-b@example.com' });

    const createdA = await userA.agent.post('/api/logs').set(CSRF).send({
      patientName: 'SECRET-A',
      resultType: 'Histology',
      notes: 'Confidential A note',
    });
    const idA = createdA.body.log.id;

    // User B list, search, stats, export must NOT see User A's log
    const listB = await userB.agent.get('/api/logs?q=SECRET-A');
    expect(listB.body.pagination.total).toBe(0);

    const statsB = await userB.agent.get('/api/logs/stats');
    expect(statsB.body.totalLogged).toBe(0);

    const exportB = await userB.agent.get('/api/logs/export');
    expect(exportB.text).not.toContain('SECRET-A');

    // User B PATCH, DELETE, permanent DELETE must all return 404
    expect((await userB.agent.patch(`/api/logs/${idA}`).set(CSRF).send({ notes: 'hacked' })).status).toBe(404);
    expect((await userB.agent.delete(`/api/logs/${idA}`).set(CSRF)).status).toBe(404);
    expect((await userB.agent.delete(`/api/logs/${idA}?permanent=true`).set(CSRF)).status).toBe(404);

    // Even after User A soft-deletes, User B cannot restore it
    expect((await userA.agent.delete(`/api/logs/${idA}`).set(CSRF)).status).toBe(200);
    expect((await userB.agent.post(`/api/logs/${idA}/restore`).set(CSRF)).status).toBe(404);

    // User A's data remains untouched
    expect((await userA.agent.post(`/api/logs/${idA}/restore`).set(CSRF)).status).toBe(200);
    const listA = await userA.agent.get('/api/logs');
    expect(listA.body.items[0].patientName).toBe('SECRET-A');
    expect(listA.body.items[0].notes).toBe('Confidential A note');
  });

  test('Supports category-specific details for Upper GI, Lower GI, Laboratory, Histology, Cytology, and Scan', async () => {
    const { agent } = await registerAgent(app, { name: 'Details User', email: 'details@example.com' });

    const ugi = await agent.post('/api/logs').set(CSRF).send({
      patientName: 'A.O.',
      resultType: 'Upper GI',
      details: { serialNumber: '014', age: '42', sex: 'Male', timeGiven: '10:30', ussCode: 'SHOULD-STRIP' },
    });
    expect(ugi.status).toBe(201);
    expect(ugi.body.log.details).toMatchObject({
      serialNumber: '014',
      age: '42',
      sex: 'Male',
      timeGiven: '10:30',
      ussCode: '',
    });

    const lab = await agent.post('/api/logs').set(CSRF).send({
      patientName: 'B.K.',
      resultType: 'Laboratory',
      details: { age: '29', sex: 'Female', testType: 'FBC' },
    });
    expect(lab.status).toBe(201);
    expect(lab.body.log.details).toMatchObject({ age: '29', sex: 'Female', testType: 'FBC' });

    const cyto = await agent.post('/api/logs').set(CSRF).send({
      patientName: 'T.E.',
      resultType: 'Cytology',
      details: { histologyNumber: 'C-2026-019' },
    });
    expect(cyto.status).toBe(201);
    expect(cyto.body.log.resultType).toBe('Cytology');
    expect(cyto.body.log.details.histologyNumber).toBe('C-2026-019');

    const scan = await agent.post('/api/logs').set(CSRF).send({
      patientName: 'S.A.',
      resultType: 'Scan',
      details: { ussCode: 'USS-031', scanType: 'Abdominopelvic scan' },
    });
    expect(scan.status).toBe(201);
    expect(scan.body.log.details).toMatchObject({
      ussCode: 'USS-031',
      scanType: 'Abdominopelvic scan',
    });

    // Search matches detail fields
    const searchHist = await agent.get('/api/logs?q=C-2026-019');
    expect(searchHist.body.items.map((x) => x.patientName)).toEqual(['T.E.']);

    const searchScan = await agent.get('/api/logs?q=Abdominopelvic');
    expect(searchScan.body.items.map((x) => x.patientName)).toEqual(['S.A.']);
  });
});
