'use strict';

const dotenv = require('dotenv');

// Load .env only when not running tests with pre-injected env vars
if (process.env.NODE_ENV !== 'test') {
  dotenv.config();
}

function parseTrustProxy(raw) {
  if (raw === undefined || raw === '') return false;
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  const num = Number(raw);
  if (Number.isInteger(num) && num >= 0) return num;
  return raw;
}

function parseBoolean(raw, defaultValue) {
  if (raw === undefined || raw === '') return defaultValue;
  return raw === 'true' || raw === '1';
}

function getEnv() {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const isProduction = nodeEnv === 'production';
  const isTest = nodeEnv === 'test';

  const port = Number(process.env.PORT) || 3000;
  const mongoUri = process.env.MONGODB_URI || '';
  const jwtSecret = process.env.JWT_SECRET || '';
  const cookieDomain = process.env.COOKIE_DOMAIN ? process.env.COOKIE_DOMAIN.trim() : undefined;

  // In production cookies are ALWAYS Secure. In dev/test default to false so
  // http://localhost and Supertest work unless COOKIE_SECURE=true is explicitly set.
  const cookieSecure = isProduction ? true : parseBoolean(process.env.COOKIE_SECURE, false);

  const trustProxy = parseTrustProxy(
    process.env.TRUST_PROXY !== undefined ? process.env.TRUST_PROXY : isProduction ? '1' : ''
  );

  const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  return {
    nodeEnv,
    isProduction,
    isTest,
    port,
    mongoUri,
    jwtSecret,
    cookieDomain,
    cookieSecure,
    trustProxy,
    allowedOrigins,
  };
}

function validateEnv(env = getEnv()) {
  const missing = [];
  if (!env.mongoUri) missing.push('MONGODB_URI');
  if (!env.jwtSecret) {
    missing.push('JWT_SECRET');
  } else if (env.isProduction && env.jwtSecret.length < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters in production.');
  }

  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }

  return env;
}

module.exports = { getEnv, validateEnv };
