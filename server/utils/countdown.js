'use strict';

const { TIMEZONE, lagosMidnight } = require('../config/constants');

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const lagosFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * Format a Date instance (or ISO string) into YYYY-MM-DD in Africa/Lagos.
 */
function formatLagosDate(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error('Invalid date value');
  }
  const parts = lagosFormatter.formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  return `${year}-${month}-${day}`;
}

/**
 * Validate a strict YYYY-MM-DD calendar date (rejects impossible dates like 2027-02-30).
 */
function isValidDateString(dateStr) {
  if (typeof dateStr !== 'string') return false;
  const match = DATE_RE.exec(dateStr);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

/**
 * Convert a validated YYYY-MM-DD string to an integer UTC day index so
 * calendar-day subtraction is immune to DST and clock-time offsets.
 */
function toDayNumber(dateStr) {
  if (!isValidDateString(dateStr)) {
    throw new Error(`Invalid calendar date: ${dateStr}`);
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / MS_PER_DAY);
}

/**
 * Difference in whole calendar days: (b - a).
 */
function diffCalendarDays(startDateStr, endDateStr) {
  return toDayNumber(endDateStr) - toDayNumber(startDateStr);
}

/**
 * Normalise a Date or YYYY-MM-DD string into a Lagos calendar date string.
 */
function normalizeToDateString(value) {
  if (typeof value === 'string' && isValidDateString(value)) {
    return value;
  }
  return formatLagosDate(value);
}

/**
 * Validate Start < Resumption <= End ordering and calendar validity.
 * Returns { valid, fieldErrors }.
 */
function validateServiceDates({ serviceStartDate, resumptionDate, endDate }) {
  const fieldErrors = {};

  if (!isValidDateString(serviceStartDate)) {
    fieldErrors.serviceStartDate = ['Enter a valid start date (YYYY-MM-DD).'];
  }
  if (!isValidDateString(resumptionDate)) {
    fieldErrors.resumptionDate = ['Enter a valid resumption date (YYYY-MM-DD).'];
  }
  if (!isValidDateString(endDate)) {
    fieldErrors.endDate = ['Enter a valid end (POP) date (YYYY-MM-DD).'];
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { valid: false, fieldErrors };
  }

  if (toDayNumber(serviceStartDate) >= toDayNumber(resumptionDate)) {
    fieldErrors.resumptionDate = ['Resumption date must be after the start date.'];
  }
  if (toDayNumber(resumptionDate) > toDayNumber(endDate)) {
    fieldErrors.endDate = ['End (POP) date must be on or after the resumption date.'];
  }

  return {
    valid: Object.keys(fieldErrors).length === 0,
    fieldErrors,
  };
}

/**
 * Compute NYSC service countdown metrics strictly from Africa/Lagos calendar dates.
 * Baseline for progress is serviceStartDate.
 */
function calculateCountdown({
  serviceStartDate,
  resumptionDate,
  endDate,
  now = new Date(),
}) {
  const startStr = normalizeToDateString(serviceStartDate);
  const resumptionStr = normalizeToDateString(resumptionDate);
  const endStr = normalizeToDateString(endDate);
  const todayStr = normalizeToDateString(now);

  const check = validateServiceDates({
    serviceStartDate: startStr,
    resumptionDate: resumptionStr,
    endDate: endStr,
  });
  if (!check.valid) {
    const firstMsg = Object.values(check.fieldErrors)[0]?.[0] || 'Invalid service dates.';
    throw new Error(firstMsg);
  }

  const totalDays = diffCalendarDays(startStr, endStr);
  const rawElapsed = diffCalendarDays(startStr, todayStr);
  const rawRemaining = diffCalendarDays(todayStr, endStr);

  let status = 'active';
  let statusMessage = '';
  let daysCompleted = 0;
  let daysLeft = 0;
  let percentComplete = 0;

  if (rawElapsed < 0) {
    const daysUntilStart = Math.abs(rawElapsed);
    status = 'before';
    statusMessage = `Service begins in ${daysUntilStart} ${daysUntilStart === 1 ? 'day' : 'days'}`;
    daysCompleted = 0;
    daysLeft = totalDays;
    percentComplete = 0;
  } else if (rawRemaining <= 0) {
    status = 'complete';
    statusMessage = 'Service complete';
    daysCompleted = totalDays;
    daysLeft = 0;
    percentComplete = 100;
  } else {
    status = 'active';
    daysCompleted = rawElapsed;
    daysLeft = rawRemaining;
    percentComplete = Math.min(100, Math.max(0, Math.round((daysCompleted / totalDays) * 1000) / 10));
    const daysToResumption = diffCalendarDays(todayStr, resumptionStr);
    if (daysToResumption > 0) {
      statusMessage = `PPA resumption in ${daysToResumption} ${daysToResumption === 1 ? 'day' : 'days'}`;
    } else if (daysToResumption === 0) {
      statusMessage = 'PPA resumption day';
    } else {
      statusMessage = 'Active PPA service';
    }
  }

  const weeksLeft = Math.round((daysLeft / 7) * 10) / 10;
  const weeksCompleted = Math.floor(daysCompleted / 7);

  return {
    timezone: TIMEZONE,
    today: todayStr,
    serviceStartDate: startStr,
    resumptionDate: resumptionStr,
    endDate: endStr,
    totalDays,
    daysLeft,
    weeksLeft,
    daysCompleted,
    weeksCompleted,
    percentComplete,
    status,
    statusMessage,
  };
}

function getServiceDatesPayload(userDoc) {
  return {
    serviceStartDate: formatLagosDate(userDoc.serviceStartDate),
    resumptionDate: formatLagosDate(userDoc.resumptionDate),
    endDate: formatLagosDate(userDoc.endDate),
  };
}

function buildCountdownForUser(userDoc, now = new Date()) {
  return calculateCountdown({
    ...getServiceDatesPayload(userDoc),
    now,
  });
}

module.exports = {
  formatLagosDate,
  isValidDateString,
  diffCalendarDays,
  validateServiceDates,
  calculateCountdown,
  getServiceDatesPayload,
  buildCountdownForUser,
  lagosMidnight,
};
