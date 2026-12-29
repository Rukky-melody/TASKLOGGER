'use strict';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-key-with-more-than-32-characters-123456';

const request = require('supertest');
const { startTestDB, clearTestDB, stopTestDB } = require('./setup');
const { createApp } = require('../server/app');
const User = require('../server/models/User');
const ResultLog = require('../server/models/ResultLog');

const CSRF = { 'X-Requested-With': 'XMLHttpRequest' };

describe('Shift notes API (PUT /api/user/notes) & Account deletion (DELETE /api/user)', () => {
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

  test('PUT /api/user/notes enforces auth, CSRF, max length, and user isolation', async () => {
    expect((await request(app).put('/api/user/notes').send({ shiftNotes: 'hi' })).status).toBe(403);
    expect((await request(app).put('/api/user/notes').set(CSRF).send({ shiftNotes: 'hi' })).status).toBe(401);

    const agentA = request.agent(app);
    const agentB = request.agent(app);

    await agentA.post('/api/auth/register').set(CSRF).send({
      name: 'Notes A',
      email: 'notes-a@example.com',
      password: 'Password123!',
    });
    await agentB.post('/api/auth/register').set(CSRF).send({
      name: 'Notes B',
      email: 'notes-b@example.com',
      password: 'Password123!',
    });

    const tooLong = await agentA.put('/api/user/notes').set(CSRF).send({
      shiftNotes: 'x'.repeat(20001),
    });
    expect(tooLong.status).toBe(422);
    expect(tooLong.body.code).toBe('VALIDATION_ERROR');

    const saved = await agentA.put('/api/user/notes').set(CSRF).send({
      shiftNotes: 'Morning handover: 2 samples awaiting supervisor signature.',
    });
    expect(saved.status).toBe(200);
    expect(saved.body.shiftNotes).toBe('Morning handover: 2 samples awaiting supervisor signature.');
    expect(saved.body.shiftNotesUpdatedAt).toBeTruthy();

    const meA = await agentA.get('/api/auth/me');
    expect(meA.body.shiftNotes).toBe('Morning handover: 2 samples awaiting supervisor signature.');
    expect(meA.body.shiftNotesUpdatedAt).toBeTruthy();

    const meB = await agentB.get('/api/auth/me');
    expect(meB.body.shiftNotes).toBe('');
  });

  test('DELETE /api/user requires confirmation, deletes user + all logs, clears cookie, and isolates other users', async () => {
    expect((await request(app).delete('/api/user').send({ confirm: 'DELETE' })).status).toBe(403);
    expect((await request(app).delete('/api/user').set(CSRF).send({ confirm: 'DELETE' })).status).toBe(401);

    const agentA = request.agent(app);
    const agentB = request.agent(app);

    const regA = await agentA.post('/api/auth/register').set(CSRF).send({
      name: 'Delete A',
      email: 'del-a@example.com',
      password: 'Password123!',
    });
    const regB = await agentB.post('/api/auth/register').set(CSRF).send({
      name: 'Keep B',
      email: 'keep-b@example.com',
      password: 'Password123!',
    });

    const idA = regA.body.user.id;
    const idB = regB.body.user.id;

    await agentA.post('/api/logs').set(CSRF).send({
      patientName: 'A-LOG',
      resultType: 'Laboratory',
    });
    await agentB.post('/api/logs').set(CSRF).send({
      patientName: 'B-LOG',
      resultType: 'Scan',
    });

    // Wrong confirmation refused
    const badConfirm = await agentA.delete('/api/user').set(CSRF).send({ confirm: 'nope' });
    expect(badConfirm.status).toBe(422);

    // Confirm deletion
    const deleted = await agentA.delete('/api/user').set(CSRF).send({ confirm: 'DELETE' });
    expect(deleted.status).toBe(200);
    expect(deleted.body).toEqual({ ok: true, deleted: true });

    // User A and their logs are completely gone
    expect(await User.findById(idA)).toBeNull();
    expect(await ResultLog.countDocuments({ userId: idA })).toBe(0);
    expect((await agentA.get('/api/auth/me')).status).toBe(401);

    // User B and their logs remain untouched
    expect(await User.findById(idB)).not.toBeNull();
    expect(await ResultLog.countDocuments({ userId: idB })).toBe(1);
    expect((await agentB.get('/api/auth/me')).status).toBe(200);
  });
});
