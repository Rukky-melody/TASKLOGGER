'use strict';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-key-with-more-than-32-characters-123456';

const request = require('supertest');
const { startTestDB, clearTestDB, stopTestDB } = require('./setup');
const { createApp } = require('../server/app');
const { DEFAULT_LAB_TESTS, DEFAULT_SCAN_TYPES } = require('../server/config/constants');

const CSRF = { 'X-Requested-With': 'XMLHttpRequest' };

describe('Custom options API (PUT /api/user/options)', () => {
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

  test('Requires auth and CSRF header', async () => {
    expect((await request(app).put('/api/user/options').send({ labTests: ['FBC'] })).status).toBe(403);
    expect((await request(app).put('/api/user/options').set(CSRF).send({ labTests: ['FBC'] })).status).toBe(401);
  });

  test('Returns default lab & scan options on /api/auth/me and persists deduped custom lists per user', async () => {
    const agentA = request.agent(app);
    const agentB = request.agent(app);

    await agentA.post('/api/auth/register').set(CSRF).send({
      name: 'User A',
      email: 'opt-a@example.com',
      password: 'Password123!',
    });
    await agentB.post('/api/auth/register').set(CSRF).send({
      name: 'User B',
      email: 'opt-b@example.com',
      password: 'Password123!',
    });

    const meA0 = await agentA.get('/api/auth/me');
    expect(meA0.status).toBe(200);
    expect(meA0.body.customOptions.labTests).toEqual([...DEFAULT_LAB_TESTS]);
    expect(meA0.body.customOptions.scanTypes).toEqual([...DEFAULT_SCAN_TYPES]);

    const updated = await agentA.put('/api/user/options').set(CSRF).send({
      labTests: ['FBC', '  fbc ', 'HVS MCS', 'Lipid Profile'],
      scanTypes: ['Doppler Scan', 'KUB Ultrasound'],
    });
    expect(updated.status).toBe(200);
    expect(updated.body.customOptions.labTests).toEqual(['FBC', 'HVS MCS', 'Lipid Profile']);
    expect(updated.body.customOptions.scanTypes).toEqual(['Doppler Scan', 'KUB Ultrasound']);

    // Persists on reload for User A
    const meA1 = await agentA.get('/api/auth/me');
    expect(meA1.body.customOptions.labTests).toEqual(['FBC', 'HVS MCS', 'Lipid Profile']);

    // User B stays on defaults (strict isolation)
    const meB = await agentB.get('/api/auth/me');
    expect(meB.body.customOptions.labTests).toEqual([...DEFAULT_LAB_TESTS]);
    expect(meB.body.customOptions.scanTypes).toEqual([...DEFAULT_SCAN_TYPES]);
  });

  test('Validates option item length and empty strings', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/register').set(CSRF).send({
      name: 'Val User',
      email: 'opt-val@example.com',
      password: 'Password123!',
    });

    const bad = await agent.put('/api/user/options').set(CSRF).send({
      labTests: ['   '],
    });
    expect(bad.status).toBe(422);
    expect(bad.body.code).toBe('VALIDATION_ERROR');
  });
});
