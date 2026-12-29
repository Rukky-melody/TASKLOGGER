'use strict';

const express = require('express');
const { validate } = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');
const { createAuthLimiter } = require('../middleware/rateLimiter');
const {
  registerSchema,
  loginSchema,
  register,
  login,
  logout,
  me,
} = require('../controllers/authController');

function createAuthRouter({ authLimiterOptions } = {}) {
  const router = express.Router();
  const authLimiter = createAuthLimiter(authLimiterOptions);

  router.post('/register', authLimiter, validate({ body: registerSchema }), register);
  router.post('/login', authLimiter, validate({ body: loginSchema }), login);
  router.post('/logout', requireAuth, logout);
  router.get('/me', requireAuth, me);

  return router;
}

module.exports = { createAuthRouter };
