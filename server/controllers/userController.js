'use strict';

const { z } = require('zod');
const ResultLog = require('../models/ResultLog');
const User = require('../models/User');
const {
  DEFAULT_LAB_TESTS,
  DEFAULT_SCAN_TYPES,
  LIMITS,
  lagosMidnight,
} = require('../config/constants');
const { AppError } = require('../utils/errors');
const { clearAuthCookie } = require('../utils/authCookie');
const {
  isValidDateString,
  validateServiceDates,
  getServiceDatesPayload,
  buildCountdownForUser,
} = require('../utils/countdown');

const dateStringSchema = z
  .string({ error: 'Date is required' })
  .trim()
  .refine(isValidDateString, 'Enter a valid date (YYYY-MM-DD)');

const updateDatesSchema = z
  .object({
    serviceStartDate: dateStringSchema,
    resumptionDate: dateStringSchema,
    endDate: dateStringSchema,
  })
  .superRefine((data, ctx) => {
    const { valid, fieldErrors } = validateServiceDates(data);
    if (!valid) {
      for (const [field, messages] of Object.entries(fieldErrors)) {
        for (const message of messages) {
          ctx.addIssue({
            code: 'custom',
            path: [field],
            message,
          });
        }
      }
    }
  });

const updateNotesSchema = z.object({
  shiftNotes: z
    .string({ error: 'Shift notes must be text' })
    .max(LIMITS.SHIFT_NOTES_MAX, `Shift notes must be at most ${LIMITS.SHIFT_NOTES_MAX} characters`),
});

const deleteAccountSchema = z.object({
  confirm: z
    .string({ error: 'Please type DELETE to confirm account deletion' })
    .trim()
    .refine((val) => val === 'DELETE', 'Please type DELETE to confirm account deletion'),
});

async function updateDates(req, res) {
  const { serviceStartDate, resumptionDate, endDate } = req.validated.body;

  // Double-check invariant before persisting
  const check = validateServiceDates({ serviceStartDate, resumptionDate, endDate });
  if (!check.valid) {
    throw new AppError(
      422,
      'VALIDATION_ERROR',
      'Please check the highlighted dates and try again.',
      check.fieldErrors
    );
  }

  req.userDoc.serviceStartDate = lagosMidnight(serviceStartDate);
  req.userDoc.resumptionDate = lagosMidnight(resumptionDate);
  req.userDoc.endDate = lagosMidnight(endDate);
  await req.userDoc.save();

  return res.status(200).json({
    user: req.userDoc.toPublicJSON(),
    serviceDates: getServiceDatesPayload(req.userDoc),
    countdown: buildCountdownForUser(req.userDoc),
  });
}

async function updateNotes(req, res) {
  const { shiftNotes } = req.validated.body;

  req.userDoc.shiftNotes = shiftNotes;
  req.userDoc.shiftNotesUpdatedAt = new Date();
  await req.userDoc.save();

  // Never log shiftNotes content
  return res.status(200).json({
    shiftNotes: req.userDoc.shiftNotes,
    shiftNotesUpdatedAt: req.userDoc.shiftNotesUpdatedAt,
  });
}

const optionItemSchema = z
  .string({ error: 'Option must be text' })
  .trim()
  .min(1, 'Option cannot be empty')
  .max(80, 'Each option must be at most 80 characters');

const updateOptionsSchema = z.object({
  labTests: z
    .array(optionItemSchema, { error: 'Laboratory test list must be an array' })
    .max(60, 'You can save up to 60 laboratory test options')
    .optional(),
  scanTypes: z
    .array(optionItemSchema, { error: 'Scan type list must be an array' })
    .max(60, 'You can save up to 60 scan type options')
    .optional(),
});

function dedupeOptions(list) {
  const seen = new Set();
  const result = [];
  for (const raw of list) {
    const item = raw.trim();
    const key = item.toLowerCase();
    if (item && !seen.has(key)) {
      seen.add(key);
      result.push(item);
    }
  }
  return result;
}

function getCustomOptionsPayload(userDoc) {
  const labTests =
    Array.isArray(userDoc.customLabTests) && userDoc.customLabTests.length > 0
      ? userDoc.customLabTests
      : [...DEFAULT_LAB_TESTS];
  const scanTypes =
    Array.isArray(userDoc.customScanTypes) && userDoc.customScanTypes.length > 0
      ? userDoc.customScanTypes
      : [...DEFAULT_SCAN_TYPES];
  return { labTests, scanTypes };
}

async function updateOptions(req, res) {
  const { labTests, scanTypes } = req.validated.body;

  if (labTests !== undefined) {
    req.userDoc.customLabTests = dedupeOptions(labTests);
  }
  if (scanTypes !== undefined) {
    req.userDoc.customScanTypes = dedupeOptions(scanTypes);
  }
  await req.userDoc.save();

  return res.status(200).json({
    customOptions: {
      labTests: req.userDoc.customLabTests,
      scanTypes: req.userDoc.customScanTypes,
    },
  });
}

async function deleteAccount(req, res) {
  const userId = req.userDoc._id;

  // Remove all clinical logs belonging to this user, then remove the user record
  await ResultLog.deleteMany({ userId });
  await User.deleteOne({ _id: userId });

  clearAuthCookie(res);

  return res.status(200).json({
    ok: true,
    deleted: true,
  });
}

module.exports = {
  updateDatesSchema,
  updateNotesSchema,
  updateOptionsSchema,
  deleteAccountSchema,
  updateDates,
  updateNotes,
  updateOptions,
  getCustomOptionsPayload,
  deleteAccount,
};
