'use strict';

const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const {
  createLogSchema,
  patchLogSchema,
  listLogsQuerySchema,
  deleteQuerySchema,
  idParamSchema,
  listLogs,
  getStats,
  exportLogsCsv,
  createLog,
  updateLog,
  deleteLog,
  restoreLog,
} = require('../controllers/logsController');

function createLogsRouter() {
  const router = express.Router();

  router.use(requireAuth);

  // Register static sub-paths before /:id
  router.get('/stats', getStats);
  router.get('/export', validate({ query: listLogsQuerySchema }), exportLogsCsv);

  router.get('/', validate({ query: listLogsQuerySchema }), listLogs);
  router.post('/', validate({ body: createLogSchema }), createLog);
  router.patch('/:id', validate({ params: idParamSchema, body: patchLogSchema }), updateLog);
  router.delete('/:id', validate({ params: idParamSchema, query: deleteQuerySchema }), deleteLog);
  router.post('/:id/restore', validate({ params: idParamSchema }), restoreLog);

  return router;
}

module.exports = { createLogsRouter };
