'use strict';

const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const {
  updateDatesSchema,
  updateNotesSchema,
  updateOptionsSchema,
  deleteAccountSchema,
  updateDates,
  updateNotes,
  updateOptions,
  deleteAccount,
} = require('../controllers/userController');

function createUserRouter() {
  const router = express.Router();

  router.use(requireAuth);
  router.put('/dates', validate({ body: updateDatesSchema }), updateDates);
  router.put('/notes', validate({ body: updateNotesSchema }), updateNotes);
  router.put('/options', validate({ body: updateOptionsSchema }), updateOptions);
  router.delete('/', validate({ body: deleteAccountSchema }), deleteAccount);

  return router;
}

module.exports = { createUserRouter };
