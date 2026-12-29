'use strict';

const express = require('express');
const { createAuthRouter } = require('./authRoutes');
const { createUserRouter } = require('./userRoutes');
const { createLogsRouter } = require('./logsRoutes');

function createApiRouter(options = {}) {
  const router = express.Router();

  router.use('/auth', createAuthRouter({ authLimiterOptions: options.authLimiterOptions }));
  router.use('/user', createUserRouter());
  router.use('/logs', createLogsRouter());

  return router;
}

module.exports = { createApiRouter };
