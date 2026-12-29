'use strict';

const { AppError } = require('../utils/errors');

function errorHandler(err, req, res, _next) {
  const requestId = req.requestId || 'unknown';

  // Operational errors we intentionally threw
  if (err instanceof AppError) {
    const payload = {
      code: err.code,
      message: err.message,
      requestId,
    };
    if (err.fieldErrors) {
      payload.fieldErrors = err.fieldErrors;
    }
    return res.status(err.statusCode).json(payload);
  }

  // Mongoose duplicate key error
  if (err && err.code === 11000) {
    const key = Object.keys(err.keyPattern || {})[0];
    if (key === 'email') {
      return res.status(409).json({
        code: 'EMAIL_EXISTS',
        message: 'An account with this email is already registered.',
        fieldErrors: { email: ['This email is already registered.'] },
        requestId,
      });
    }
    return res.status(409).json({
      code: 'CONFLICT',
      message: 'A record with these details already exists.',
      requestId,
    });
  }

  // Mongoose validation error
  if (err && err.name === 'ValidationError') {
    const fieldErrors = {};
    for (const [field, detail] of Object.entries(err.errors || {})) {
      fieldErrors[field] = [detail.message];
    }
    return res.status(422).json({
      code: 'VALIDATION_ERROR',
      message: 'Please check the highlighted fields and try again.',
      fieldErrors,
      requestId,
    });
  }

  // Malformed MongoDB ObjectId
  if (err && err.name === 'CastError' && err.kind === 'ObjectId') {
    return res.status(404).json({
      code: 'NOT_FOUND',
      message: 'The requested item was not found.',
      requestId,
    });
  }

  // Invalid JSON body from express.json()
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({
      code: 'INVALID_JSON',
      message: 'Request body must be valid JSON.',
      requestId,
    });
  }

  // Payload too large from express.json()
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({
      code: 'PAYLOAD_TOO_LARGE',
      message: 'Request payload is too large.',
      requestId,
    });
  }

  // Never log req.body, patient fields, notes, passwords, or query strings.
  const safePath = (req.originalUrl || req.url || '').split('?')[0];
  console.error(
    `[ERROR] requestId=${requestId} method=${req.method} path=${safePath} name=${err?.name || 'Error'}`,
    process.env.NODE_ENV === 'production' ? '' : err?.message || ''
  );

  return res.status(500).json({
    code: 'INTERNAL_ERROR',
    message: 'Something went wrong on our side. Please try again.',
    requestId,
  });
}

function notFoundApiHandler(req, res) {
  return res.status(404).json({
    code: 'NOT_FOUND',
    message: 'API endpoint not found.',
    requestId: req.requestId || 'unknown',
  });
}

module.exports = { errorHandler, notFoundApiHandler };
