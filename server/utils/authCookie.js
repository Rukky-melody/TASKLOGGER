'use strict';

const jwt = require('jsonwebtoken');
const { AUTH_CONFIG } = require('../config/constants');
const { getEnv } = require('../config/env');

function signAuthToken(userId, { rememberMe = false } = {}) {
  const env = getEnv();
  if (!env.jwtSecret) {
    throw new Error('JWT_SECRET is not configured.');
  }

  const expiresIn = rememberMe
    ? AUTH_CONFIG.REMEMBER_ME_JWT_EXPIRES_IN
    : AUTH_CONFIG.SESSION_JWT_EXPIRES_IN;

  return jwt.sign({ sub: String(userId) }, env.jwtSecret, {
    expiresIn,
    algorithm: 'HS256',
  });
}

function verifyAuthToken(token) {
  const env = getEnv();
  if (!env.jwtSecret) {
    throw new Error('JWT_SECRET is not configured.');
  }

  return jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
}

function getBaseCookieOptions() {
  const env = getEnv();
  const options = {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: 'lax',
    path: '/',
  };

  if (env.cookieDomain) {
    options.domain = env.cookieDomain;
  }

  return options;
}

function setAuthCookie(res, token, { rememberMe = false } = {}) {
  const options = getBaseCookieOptions();
  if (rememberMe) {
    options.maxAge = AUTH_CONFIG.REMEMBER_ME_MAX_AGE_MS;
  }
  // When rememberMe is false, omitting maxAge/expires makes it a session cookie.
  res.cookie(AUTH_CONFIG.COOKIE_NAME, token, options);
}

function clearAuthCookie(res) {
  res.clearCookie(AUTH_CONFIG.COOKIE_NAME, getBaseCookieOptions());
}

module.exports = {
  signAuthToken,
  verifyAuthToken,
  getBaseCookieOptions,
  setAuthCookie,
  clearAuthCookie,
};
