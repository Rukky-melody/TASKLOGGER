'use strict';

const { rateLimit } = require('express-rate-limit');
const { AUTH_CONFIG } = require('../config/constants');

function createAuthLimiter({
  windowMs = AUTH_CONFIG.RATE_LIMIT_WINDOW_MS,
  limit = AUTH_CONFIG.RATE_LIMIT_MAX_ATTEMPTS,
} = {}) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler(req, res) {
      res.status(429).json({
        code: 'RATE_LIMITED',
        message: 'Too many authentication attempts. Please wait 15 minutes and try again.',
        requestId: req.requestId || 'unknown',
      });
    },
  });
}

module.exports = { createAuthLimiter };
