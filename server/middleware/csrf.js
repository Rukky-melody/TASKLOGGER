'use strict';

const { AUTH_CONFIG } = require('../config/constants');
const { getEnv } = require('../config/env');
const { AppError } = require('../utils/errors');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function getOriginFromUrl(value) {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

function isAllowedOrigin(originHeader, req, allowedOrigins) {
  if (!originHeader) return true;
  if (allowedOrigins.includes(originHeader)) return true;

  const host = req.get('host');
  if (!host) return false;
  const expectedOrigin = `${req.protocol}://${host}`;
  return originHeader === expectedOrigin;
}

/**
 * Defense-in-depth CSRF guard complementing SameSite=Lax cookies:
 * 1. Requires the custom header X-Requested-With: XMLHttpRequest on state-changing requests.
 * 2. Validates Origin (or Referer fallback) matches same-origin or ALLOWED_ORIGINS when present.
 */
function csrfProtection(req, _res, next) {
  if (SAFE_METHODS.has(req.method)) {
    return next();
  }

  const env = getEnv();
  const requestedWith = req.get(AUTH_CONFIG.CSRF_HEADER_NAME);
  if (requestedWith !== AUTH_CONFIG.CSRF_HEADER_VALUE) {
    return next(
      new AppError(
        403,
        'CSRF_ERROR',
        'Request blocked for security reasons. Please refresh and try again.'
      )
    );
  }

  const originHeader = req.get('origin');
  if (originHeader) {
    if (!isAllowedOrigin(originHeader, req, env.allowedOrigins)) {
      return next(
        new AppError(
          403,
          'CSRF_ERROR',
          'Cross-origin request blocked for security reasons.'
        )
      );
    }
    return next();
  }

  const refererHeader = req.get('referer');
  if (refererHeader) {
    const refererOrigin = getOriginFromUrl(refererHeader);
    if (!refererOrigin || !isAllowedOrigin(refererOrigin, req, env.allowedOrigins)) {
      return next(
        new AppError(
          403,
          'CSRF_ERROR',
          'Cross-origin request blocked for security reasons.'
        )
      );
    }
  }

  return next();
}

module.exports = { csrfProtection, isAllowedOrigin };
