'use strict';

const FORMULA_TRIGGER_RE = /^[=+\-@\t\r]/;

/**
 * Neutralise spreadsheet formula injection by prefixing risky leading chars
 * (=, +, -, @, tab, CR) with a single apostrophe.
 */
function sanitizeCsvCell(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (FORMULA_TRIGGER_RE.test(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * Escape a single CSV cell per RFC 4180 after formula-injection neutralisation.
 */
function escapeCsvCell(value) {
  const safe = sanitizeCsvCell(value);
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Serialize a row array to a CRLF-terminated CSV line.
 */
function formatCsvRow(cells) {
  return `${cells.map(escapeCsvCell).join(',')}\r\n`;
}

module.exports = {
  sanitizeCsvCell,
  escapeCsvCell,
  formatCsvRow,
};
