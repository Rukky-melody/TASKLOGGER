'use strict';

const TIMEZONE = 'Africa/Lagos';

const RESULT_TYPES = Object.freeze([
  'Laboratory',
  'Upper GI',
  'Lower GI',
  'Histology',
  'Cytology',
  'Scan',
]);

const SEX_OPTIONS = Object.freeze(['', 'Male', 'Female', 'Other']);

const RESULT_TYPE_FIELDS = Object.freeze({
  'Upper GI': ['serialNumber', 'age', 'sex', 'timeGiven'],
  'Lower GI': ['serialNumber', 'age', 'sex', 'timeGiven'],
  Laboratory: ['age', 'sex', 'testType'],
  Histology: ['histologyNumber'],
  Cytology: ['histologyNumber'],
  Scan: ['ussCode', 'scanType'],
});

const DEFAULT_LAB_TESTS = Object.freeze([
  'FBC',
  'MP',
  'Urine MCS',
  'Stool MCS',
  'LFT',
  'E/U/Cr',
  'Widal',
  'FBS',
  'HbA1c',
]);

const DEFAULT_SCAN_TYPES = Object.freeze([
  'Abdominopelvic scan',
  'Obstetric scan',
  'TVSS',
  'Thyroid mass',
  'Abdominal scan',
  'Pelvic scan',
  'Breast scan',
  'Prostate scan',
]);

const LOG_STATUSES = Object.freeze([
  'Drafted',
  'Reviewed',
  'Signed',
  'Printed',
]);

const DEFAULT_SERVICE_DATES = Object.freeze({
  start: '2026-11-04',
  resumption: '2027-01-04',
  end: '2027-09-01',
});

/**
 * Convert a calendar date string (YYYY-MM-DD) into a Date representing
 * midnight in Africa/Lagos (UTC+01:00, no DST).
 */
function lagosMidnight(dateStr) {
  return new Date(`${dateStr}T00:00:00+01:00`);
}

const AUTH_CONFIG = Object.freeze({
  COOKIE_NAME: 'ppa_token',
  BCRYPT_COST: 12,
  MIN_PASSWORD_LENGTH: 8,
  MAX_PASSWORD_BYTES: 72, // bcrypt silently truncates past 72 UTF-8 bytes
  REMEMBER_ME_MAX_AGE_MS: 30 * 24 * 60 * 60 * 1000, // 30 days
  SESSION_JWT_EXPIRES_IN: '24h',
  REMEMBER_ME_JWT_EXPIRES_IN: '30d',
  MAX_FAILED_LOGINS: 5,
  LOCKOUT_DURATION_MS: 15 * 60 * 1000, // 15 minutes
  RATE_LIMIT_WINDOW_MS: 15 * 60 * 1000, // 15 minutes
  RATE_LIMIT_MAX_ATTEMPTS: 10,
  CSRF_HEADER_NAME: 'x-requested-with',
  CSRF_HEADER_VALUE: 'XMLHttpRequest',
});

const LIMITS = Object.freeze({
  PATIENT_NAME_MAX: 80,
  LOG_NOTES_MAX: 500,
  SHIFT_NOTES_MAX: 20000,
  USER_NAME_MAX: 100,
  PPA_NAME_MAX: 120,
});

module.exports = {
  TIMEZONE,
  RESULT_TYPES,
  SEX_OPTIONS,
  RESULT_TYPE_FIELDS,
  DEFAULT_LAB_TESTS,
  DEFAULT_SCAN_TYPES,
  LOG_STATUSES,
  DEFAULT_SERVICE_DATES,
  lagosMidnight,
  AUTH_CONFIG,
  LIMITS,
};
