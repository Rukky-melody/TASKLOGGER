'use strict';

const { z } = require('zod');
const { AppError } = require('../utils/errors');

/**
 * Validates req.body, req.query, and/or req.params using Zod v4 schemas.
 * Stores sanitized/parsed values on req.validated (Express 5 makes req.query read-only).
 */
function validate({ body, query, params } = {}) {
  return (req, _res, next) => {
    const fieldErrors = {};
    const validated = {};

    const targets = [
      ['body', body, req.body ?? {}],
      ['query', query, req.query ?? {}],
      ['params', params, req.params ?? {}],
    ];

    for (const [key, schema, rawValue] of targets) {
      if (!schema) continue;
      const result = schema.safeParse(rawValue);
      if (!result.success) {
        const flattened = z.flattenError(result.error);
        for (const [field, messages] of Object.entries(flattened.fieldErrors || {})) {
          if (messages && messages.length > 0) {
            fieldErrors[field] = messages;
          }
        }
        if (flattened.formErrors && flattened.formErrors.length > 0) {
          fieldErrors[key] = flattened.formErrors;
        }
      } else {
        validated[key] = result.data;
      }
    }

    if (Object.keys(fieldErrors).length > 0) {
      return next(
        new AppError(
          422,
          'VALIDATION_ERROR',
          'Please check the highlighted fields and try again.',
          fieldErrors
        )
      );
    }

    req.validated = validated;
    return next();
  };
}

module.exports = { validate };
