'use strict';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-key-with-more-than-32-characters-123456';

const request = require('supertest');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const { startTestDB, clearTestDB, stopTestDB } = require('./setup');
const { createApp } = require('../server/app');
const User = require('../server/models/User');
const { AUTH_CONFIG } = require('../server/config/constants');

const CSRF = { 'X-Requested-With': 'XMLHttpRequest' };

function getAuthCookie(res) {
  const setCookie = res.headers['set-cookie'] || [];
  return setCookie.find((c) => c.startsWith(`${AUTH_CONFIG.COOKIE_NAME}=`));
}

describe('Auth system, CSRF, rate limiting, lockout & page redirects', () => {
  let app;

  beforeAll(async () => {
    await startTestDB();
  });

  beforeEach(() => {
    // Fresh app instance per test gives a clean rate-limiter store
    app = createApp();
  });

  afterEach(async () => {
    await clearTestDB();
  });

  afterAll(async () => {
    await stopTestDB();
  });

  test('GET /api/health returns 200', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
    expect(res.headers['x-request-id']).toBeDefined();
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  test('POST /api/auth/register creates user with cost-12 bcrypt hash, normalises email, sets HttpOnly SameSite=Lax cookie', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .set(CSRF)
      .send({
        name: 'Chidi Nwosu',
        email: '  CHIDI@Example.COM ',
        password: 'StrongPassword123!',
        ppaName: 'General Hospital Lab',
      });

    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe('chidi@example.com');
    expect(res.body.user.name).toBe('Chidi Nwosu');
    expect(res.body.user.ppaName).toBe('General Hospital Lab');
    expect(res.body.user.passwordHash).toBeUndefined();

    const cookie = getAuthCookie(res);
    expect(cookie).toBeDefined();
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    // Unchecked rememberMe => session cookie (no Max-Age or Expires)
    expect(cookie).not.toMatch(/Max-Age=/i);
    expect(cookie).not.toMatch(/Expires=/i);

    const stored = await User.findOne({ email: 'chidi@example.com' }).select('+passwordHash');
    expect(stored).not.toBeNull();
    expect(stored.passwordHash).toMatch(/^\$2[ab]\$12\$/);
    expect(await bcrypt.compare('StrongPassword123!', stored.passwordHash)).toBe(true);
  });

  test('POST /api/auth/register rejects duplicate email (case-insensitive) with clear message', async () => {
    await request(app)
      .post('/api/auth/register')
      .set(CSRF)
      .send({
        name: 'User One',
        email: 'dup@example.com',
        password: 'Password123!',
      });

    const res = await request(app)
      .post('/api/auth/register')
      .set(CSRF)
      .send({
        name: 'User Two',
        email: 'DUP@EXAMPLE.COM',
        password: 'Password456!',
      });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('EMAIL_EXISTS');
    expect(res.body.message).toMatch(/already registered/i);
    expect(res.body.fieldErrors.email).toBeDefined();
    expect(res.body.requestId).toBeDefined();
  });

  test('POST /api/auth/register validates weak/short password and invalid email with 422 fieldErrors', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .set(CSRF)
      .send({
        name: '',
        email: 'not-an-email',
        password: 'short',
      });

    expect(res.status).toBe(422);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(res.body.fieldErrors.name).toBeDefined();
    expect(res.body.fieldErrors.email).toBeDefined();
    expect(res.body.fieldErrors.password).toBeDefined();
    expect(res.body.requestId).toBeDefined();
  });

  test('POST /api/auth/login with rememberMe=true sets 30-day cookie and returns user', async () => {
    await request(app)
      .post('/api/auth/register')
      .set(CSRF)
      .send({
        name: 'Remember User',
        email: 'remember@example.com',
        password: 'Password123!',
      });

    const res = await request(app)
      .post('/api/auth/login')
      .set(CSRF)
      .send({
        email: 'REMEMBER@example.com',
        password: 'Password123!',
        rememberMe: true,
      });

    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe('remember@example.com');

    const cookie = getAuthCookie(res);
    expect(cookie).toMatch(/Max-Age=2592000/i);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
  });

  test('POST /api/auth/login returns identical generic error for unknown email and wrong password', async () => {
    await request(app)
      .post('/api/auth/register')
      .set(CSRF)
      .send({
        name: 'Real User',
        email: 'real@example.com',
        password: 'CorrectPassword1!',
      });

    const unknownRes = await request(app)
      .post('/api/auth/login')
      .set(CSRF)
      .send({ email: 'nobody@example.com', password: 'WrongPassword1!' });

    const wrongPwRes = await request(app)
      .post('/api/auth/login')
      .set(CSRF)
      .send({ email: 'real@example.com', password: 'WrongPassword1!' });

    expect(unknownRes.status).toBe(401);
    expect(wrongPwRes.status).toBe(401);
    expect(unknownRes.body.code).toBe('INVALID_CREDENTIALS');
    expect(wrongPwRes.body.code).toBe('INVALID_CREDENTIALS');
    expect(unknownRes.body.message).toBe('Incorrect email or password');
    expect(wrongPwRes.body.message).toBe('Incorrect email or password');
  });

  test('Account locks after 5 consecutive failed logins and resets after lock expires or valid login', async () => {
    await request(app)
      .post('/api/auth/register')
      .set(CSRF)
      .send({
        name: 'Lock Test',
        email: 'lock@example.com',
        password: 'CorrectPassword1!',
      });

    for (let i = 0; i < AUTH_CONFIG.MAX_FAILED_LOGINS; i += 1) {
      const failRes = await request(app)
        .post('/api/auth/login')
        .set(CSRF)
        .send({ email: 'lock@example.com', password: 'WrongPassword1!' });
      expect(failRes.status).toBe(401);
    }

    const lockedRes = await request(app)
      .post('/api/auth/login')
      .set(CSRF)
      .send({ email: 'lock@example.com', password: 'CorrectPassword1!' });

    expect(lockedRes.status).toBe(429);
    expect(lockedRes.body.code).toBe('ACCOUNT_LOCKED');
    expect(lockedRes.headers['retry-after']).toBeDefined();

    // Simulate lock expiration
    await User.updateOne(
      { email: 'lock@example.com' },
      { $set: { lockUntil: new Date(Date.now() - 1000) } }
    );

    const unlockedRes = await request(app)
      .post('/api/auth/login')
      .set(CSRF)
      .send({ email: 'lock@example.com', password: 'CorrectPassword1!' });

    expect(unlockedRes.status).toBe(200);
    const refreshed = await User.findOne({ email: 'lock@example.com' });
    expect(refreshed.failedLoginCount).toBe(0);
    expect(refreshed.lockUntil).toBeNull();
  });

  test('Rate limiter blocks auth routes after configured attempts per IP', async () => {
    const limitedApp = createApp({ authLimiterOptions: { limit: 3, windowMs: 60_000 } });

    for (let i = 0; i < 3; i += 1) {
      const res = await request(limitedApp)
        .post('/api/auth/login')
        .set(CSRF)
        .send({ email: 'missing@example.com', password: 'password123' });
      expect(res.status).toBe(401);
    }

    const blocked = await request(limitedApp)
      .post('/api/auth/login')
      .set(CSRF)
      .send({ email: 'missing@example.com', password: 'password123' });

    expect(blocked.status).toBe(429);
    expect(blocked.body.code).toBe('RATE_LIMITED');
    expect(blocked.body.requestId).toBeDefined();
  });

  test('GET /api/auth/me requires valid auth cookie and isolates users', async () => {
    const unauth = await request(app).get('/api/auth/me');
    expect(unauth.status).toBe(401);
    expect(unauth.body.code).toBe('UNAUTHORIZED');

    // Forged JWT rejected
    const forgedToken = jwt.sign({ sub: '507f1f77bcf86cd799439011' }, 'wrong-secret');
    const forgedRes = await request(app)
      .get('/api/auth/me')
      .set('Cookie', `${AUTH_CONFIG.COOKIE_NAME}=${forgedToken}`);
    expect(forgedRes.status).toBe(401);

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

    const meA = await agentA.get('/api/auth/me');
    const meB = await agentB.get('/api/auth/me');

    expect(meA.status).toBe(200);
    expect(meB.status).toBe(200);
    expect(meA.body.user.email).toBe('a@example.com');
    expect(meB.body.user.email).toBe('b@example.com');
    expect(meA.body.user.id).not.toBe(meB.body.user.id);

    // Logout clears cookie
    const logoutRes = await agentA.post('/api/auth/logout').set(CSRF);
    expect(logoutRes.status).toBe(200);
    const afterLogout = await agentA.get('/api/auth/me');
    expect(afterLogout.status).toBe(401);
  });

  test('CSRF protection rejects missing custom header and cross-origin requests', async () => {
    const noHeader = await request(app)
      .post('/api/auth/login')
      .send({ email: 'test@example.com', password: 'Password123!' });
    expect(noHeader.status).toBe(403);
    expect(noHeader.body.code).toBe('CSRF_ERROR');

    const crossOrigin = await request(app)
      .post('/api/auth/login')
      .set(CSRF)
      .set('Origin', 'https://evil.example.com')
      .send({ email: 'test@example.com', password: 'Password123!' });
    expect(crossOrigin.status).toBe(403);
    expect(crossOrigin.body.code).toBe('CSRF_ERROR');
  });

  test('Page routes redirect unauthenticated users to login and authenticated users away from login', async () => {
    const unauthHome = await request(app).get('/');
    expect(unauthHome.status).toBe(302);
    expect(unauthHome.headers.location).toBe('/login.html');

    const unauthIndex = await request(app).get('/index.html');
    expect(unauthIndex.status).toBe(302);
    expect(unauthIndex.headers.location).toBe('/login.html');

    const unauthLogin = await request(app).get('/login.html');
    expect(unauthLogin.status).toBe(200);

    const agent = request.agent(app);
    await agent.post('/api/auth/register').set(CSRF).send({
      name: 'Redirect User',
      email: 'redir@example.com',
      password: 'Password123!',
    });

    const authHome = await agent.get('/');
    expect(authHome.status).toBe(200);

    const authLogin = await agent.get('/login.html');
    expect(authLogin.status).toBe(302);
    expect(authLogin.headers.location).toBe('/');
  });

  test('Unknown API routes return consistent 404 shape without stack trace', async () => {
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      code: 'NOT_FOUND',
      message: 'API endpoint not found.',
      requestId: expect.any(String),
    });
    expect(res.body.stack).toBeUndefined();
  });
});
