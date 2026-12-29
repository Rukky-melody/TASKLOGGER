'use strict';

class AppError extends Error {
  constructor(statusCode, code, message, fieldErrors = undefined) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = true;
    if (fieldErrors && Object.keys(fieldErrors).length > 0) {
      this.fieldErrors = fieldErrors;
    }
    Error.captureStackTrace(this, this.constructor);
  }
}

module.exports = { AppError };
