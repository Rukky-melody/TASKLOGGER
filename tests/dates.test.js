'use strict';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-key-with-more-than-32-characters-123456';

const request = require('supertest');
const { startTestDB, clearTestDB, stopTestDB } = require('./setup');
const { createApp } = require('../server/app');

const CSRF = { 'X-Requested-With': 'XMLHttpRequest' };

describe('Dates API (PUT /api/user/dates) & GET /api/auth/me countdown', () => {
  let app;

  beforeAll(async () => {
    await startTestDB();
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

  test('PUT /api/user/dates requires authentication and CSRF header', async () => {
    const noCsrf = await request(app).put('/api/user/dates').send({
      serviceStartDate: '2026-11-01',
      resumptionDate: '2027-01-01',
      endDate: '2027-09-01',
    });
    expect(noCsrf.status).toBe(403);
    expect(noCsrf.body.code).toBe('CSRF_ERROR');

    const unauth = await request(app).put('/api/user/dates').set(CSRF).send({
      serviceStartDate: '2026-11-01',
      resumptionDate: '2027-01-01',
      endDate: '2027-09-01',
    });
    expect(unauth.status).toBe(401);
    expect(unauth.body.code).toBe('UNAUTHORIZED');
  });

  test('GET /api/auth/me returns default Africa/Lagos serviceDates and countdown', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/register').set(CSRF).send({
      name: 'Ada Corps',
      email: 'ada@example.com',
      password: 'Password123!',
    });

    const res = await agent.get('/api/auth/me');
    expect(res.status).toBe(200);
    expect(res.body.serviceDates).toEqual({
      serviceStartDate: '2026-11-04',
      resumptionDate: '2027-01-04',
      endDate: '2027-09-01',
    });
    expect(res.body.countdown).toMatchObject({
      timezone: 'Africa/Lagos',
      totalDays: 301,
      serviceStartDate: '2026-11-04',
      resumptionDate: '2027-01-04',
      endDate: '2027-09-01',
    });
    expect(typeof res.body.countdown.weeksLeft).toBe('number');
    expect(typeof res.body.countdown.percentComplete).toBe('number');
  });

  test('PUT /api/user/dates validates Start < Resumption <= End and rejects bad dates', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/register').set(CSRF).send({
      name: 'Date Validator',
      email: 'validator@example.com',
      password: 'Password123!',
    });

    const equalStart = await agent.put('/api/user/dates').set(CSRF).send({
      serviceStartDate: '2026-11-04',
      resumptionDate: '2026-11-04',
      endDate: '2027-09-01',
    });
    expect(equalStart.status).toBe(422);
    expect(equalStart.body.code).toBe('VALIDATION_ERROR');
    expect(equalStart.body.fieldErrors.resumptionDate).toBeDefined();

    const resumptionAfterEnd = await agent.put('/api/user/dates').set(CSRF).send({
      serviceStartDate: '2026-11-04',
      resumptionDate: '2027-10-01',
      endDate: '2027-09-01',
    });
    expect(resumptionAfterEnd.status).toBe(422);
    expect(resumptionAfterEnd.body.fieldErrors.endDate).toBeDefined();

    const badCalendarDate = await agent.put('/api/user/dates').set(CSRF).send({
      serviceStartDate: '2027-02-30',
      resumptionDate: '2027-03-10',
      endDate: '2027-09-01',
    });
    expect(badCalendarDate.status).toBe(422);
    expect(badCalendarDate.body.fieldErrors.serviceStartDate).toBeDefined();
  });

  test('PUT /api/user/dates persists changes per user without affecting other users', async () => {
    const agentA = request.agent(app);
    const agentB = request.agent(app);

    await agentA.post('/api/auth/register').set(CSRF).send({
      name: 'User A',
      email: 'a@example.com',
      password: 'PasswordA123!',
    });
    await agentB.post('/api/auth/register').set(CSRF).send({
      name: 'User B',
      email: 'b@example.com',
      password: 'PasswordB123!',
    });

    const updateA = await agentA.put('/api/user/dates').set(CSRF).send({
      serviceStartDate: '2026-06-01',
      resumptionDate: '2026-07-01',
      endDate: '2027-05-01',
    });
    expect(updateA.status).toBe(200);
    expect(updateA.body.serviceDates).toEqual({
      serviceStartDate: '2026-06-01',
      resumptionDate: '2026-07-01',
      endDate: '2027-05-01',
    });
    expect(updateA.body.countdown.totalDays).toBe(334);

    // User B still has the original defaults
    const meB = await agentB.get('/api/auth/me');
    expect(meB.status).toBe(200);
    expect(meB.body.serviceDates).toEqual({
      serviceStartDate: '2026-11-04',
      resumptionDate: '2027-01-04',
      endDate: '2027-09-01',
    });

    // User A reload sees persisted custom dates
    const meA = await agentA.get('/api/auth/me');
    expect(meA.body.serviceDates).toEqual({
      serviceStartDate: '2026-06-01',
      resumptionDate: '2026-07-01',
      endDate: '2027-05-01',
    });
  });
});
