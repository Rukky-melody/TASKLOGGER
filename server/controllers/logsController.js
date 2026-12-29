'use strict';

const mongoose = require('mongoose');
const { z } = require('zod');
const ResultLog = require('../models/ResultLog');
const {
  RESULT_TYPES,
  SEX_OPTIONS,
  RESULT_TYPE_FIELDS,
  LOG_STATUSES,
  LIMITS,
  lagosMidnight,
} = require('../config/constants');
const { AppError } = require('../utils/errors');
const { formatLagosDate, isValidDateString, diffCalendarDays } = require('../utils/countdown');
const { formatCsvRow } = require('../utils/csv');

const NEXT_STATUS = Object.freeze({
  Drafted: 'Reviewed',
  Reviewed: 'Signed',
  Signed: 'Printed',
  Printed: 'Drafted',
});

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function addDaysToDateStr(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d) + days * MS_PER_DAY);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function isNotFutureLagosDate(dateStr, now = new Date()) {
  if (!isValidDateString(dateStr)) return false;
  const todayStr = formatLagosDate(now);
  return diffCalendarDays(dateStr, todayStr) >= 0;
}

function pickAllowedDetails(resultType, rawDetails = {}) {
  const allowed = RESULT_TYPE_FIELDS[resultType] || [];
  const clean = {
    serialNumber: '',
    age: '',
    sex: '',
    timeGiven: '',
    testType: '',
    histologyNumber: '',
    ussCode: '',
    scanType: '',
  };
  for (const key of allowed) {
    if (rawDetails && typeof rawDetails[key] === 'string') {
      clean[key] = rawDetails[key].trim();
    }
  }
  return clean;
}

function toLogDTO(doc) {
  const d = doc.details || {};
  return {
    id: String(doc._id),
    patientName: doc.patientName,
    resultType: doc.resultType,
    status: doc.status,
    date: formatLagosDate(doc.date),
    details: {
      serialNumber: d.serialNumber || '',
      age: d.age || '',
      sex: d.sex || '',
      timeGiven: d.timeGiven || '',
      testType: d.testType || '',
      histologyNumber: d.histologyNumber || '',
      ussCode: d.ussCode || '',
      scanType: d.scanType || '',
    },
    notes: doc.notes || '',
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function isValidObjectId(id) {
  return typeof id === 'string' && mongoose.Types.ObjectId.isValid(id) && String(new mongoose.Types.ObjectId(id)) === id;
}

// ---------- Validation schemas ----------

const logDateSchema = z
  .string({ error: 'Date is required' })
  .trim()
  .refine(isValidDateString, 'Enter a valid date (YYYY-MM-DD)')
  .refine((val) => isNotFutureLagosDate(val), 'Date cannot be in the future');

const detailsSchema = z
  .object({
    serialNumber: z.string().trim().max(40, 'S/N must be at most 40 characters').optional().default(''),
    age: z.string().trim().max(20, 'Age must be at most 20 characters').optional().default(''),
    sex: z.enum(SEX_OPTIONS, { error: 'Select a valid sex option' }).optional().default(''),
    timeGiven: z.string().trim().max(20, 'Time must be at most 20 characters').optional().default(''),
    testType: z.string().trim().max(100, 'Type of test must be at most 100 characters').optional().default(''),
    histologyNumber: z.string().trim().max(60, 'Histology number must be at most 60 characters').optional().default(''),
    ussCode: z.string().trim().max(60, 'USS code must be at most 60 characters').optional().default(''),
    scanType: z.string().trim().max(100, 'Type of scan must be at most 100 characters').optional().default(''),
  })
  .optional()
  .default({});

const createLogSchema = z.object({
  patientName: z
    .string({ error: 'Patient initials or case ID is required' })
    .trim()
    .min(1, 'Patient initials or case ID is required')
    .max(
      LIMITS.PATIENT_NAME_MAX,
      `Patient initials or case ID must be at most ${LIMITS.PATIENT_NAME_MAX} characters`
    ),
  resultType: z.enum(RESULT_TYPES, { error: 'Please select a valid result type' }),
  date: logDateSchema.optional().default(() => formatLagosDate(new Date())),
  status: z.enum(LOG_STATUSES, { error: 'Please select a valid status' }).optional().default('Drafted'),
  details: detailsSchema,
  notes: z
    .string()
    .trim()
    .max(LIMITS.LOG_NOTES_MAX, `Notes must be at most ${LIMITS.LOG_NOTES_MAX} characters`)
    .optional()
    .default(''),
});

const patchLogSchema = z
  .object({
    patientName: z
      .string()
      .trim()
      .min(1, 'Patient initials or case ID cannot be empty')
      .max(
        LIMITS.PATIENT_NAME_MAX,
        `Patient initials or case ID must be at most ${LIMITS.PATIENT_NAME_MAX} characters`
      )
      .optional(),
    resultType: z.enum(RESULT_TYPES, { error: 'Please select a valid result type' }).optional(),
    date: logDateSchema.optional(),
    status: z.enum(LOG_STATUSES, { error: 'Please select a valid status' }).optional(),
    details: detailsSchema.optional(),
    notes: z
      .string()
      .trim()
      .max(LIMITS.LOG_NOTES_MAX, `Notes must be at most ${LIMITS.LOG_NOTES_MAX} characters`)
      .optional(),
    cycleStatus: z.boolean().optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'Provide at least one field to update.',
  });

const listLogsQuerySchema = z.object({
  q: z.string().trim().max(100).optional().default(''),
  type: z.enum(RESULT_TYPES, { error: 'Invalid result type filter' }).optional(),
  status: z
    .enum([...LOG_STATUSES, 'pending', 'completed'], { error: 'Invalid status filter' })
    .optional(),
  date: z
    .string()
    .trim()
    .optional()
    .default('all')
    .refine(
      (val) => val === 'all' || val === 'today' || val === 'week' || isValidDateString(val),
      'Date filter must be today, week, all, or YYYY-MM-DD'
    ),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(25),
  sort: z
    .enum(['date_desc', 'date_asc', 'created_desc'], { error: 'Invalid sort option' })
    .optional()
    .default('date_desc'),
});

const deleteQuerySchema = z.object({
  permanent: z.enum(['true', 'false']).optional().default('false'),
});

const idParamSchema = z.object({
  id: z.string().trim().min(1),
});

// ---------- Query helpers ----------

function buildLogFilter(userId, query, now = new Date()) {
  const filter = {
    userId,
    deletedAt: null,
  };

  if (query.type) {
    filter.resultType = query.type;
  }

  if (query.status) {
    if (query.status === 'pending') {
      filter.status = { $in: ['Drafted', 'Reviewed'] };
    } else if (query.status === 'completed') {
      filter.status = { $in: ['Signed', 'Printed'] };
    } else {
      filter.status = query.status;
    }
  }

  if (query.date && query.date !== 'all') {
    const todayStr = formatLagosDate(now);
    if (query.date === 'today') {
      const start = lagosMidnight(todayStr);
      const end = lagosMidnight(addDaysToDateStr(todayStr, 1));
      filter.date = { $gte: start, $lt: end };
    } else if (query.date === 'week') {
      // Rolling 7 calendar days ending today in Africa/Lagos
      const start = lagosMidnight(addDaysToDateStr(todayStr, -6));
      const end = lagosMidnight(addDaysToDateStr(todayStr, 1));
      filter.date = { $gte: start, $lt: end };
    } else if (isValidDateString(query.date)) {
      const start = lagosMidnight(query.date);
      const end = lagosMidnight(addDaysToDateStr(query.date, 1));
      filter.date = { $gte: start, $lt: end };
    }
  }

  if (query.q) {
    const regex = new RegExp(escapeRegex(query.q), 'i');
    filter.$or = [
      { patientName: regex },
      { notes: regex },
      { 'details.serialNumber': regex },
      { 'details.testType': regex },
      { 'details.histologyNumber': regex },
      { 'details.ussCode': regex },
      { 'details.scanType': regex },
    ];
  }

  return filter;
}

function buildSort(sortKey) {
  switch (sortKey) {
    case 'date_asc':
      return { date: 1, createdAt: 1 };
    case 'created_desc':
      return { createdAt: -1 };
    case 'date_desc':
    default:
      return { date: -1, createdAt: -1 };
  }
}

// ---------- Handlers ----------

async function listLogs(req, res) {
  const query = req.validated.query;
  const filter = buildLogFilter(req.userDoc._id, query);
  const sort = buildSort(query.sort);
  const skip = (query.page - 1) * query.limit;

  const [docs, total] = await Promise.all([
    ResultLog.find(filter).sort(sort).skip(skip).limit(query.limit).lean(),
    ResultLog.countDocuments(filter),
  ]);

  return res.status(200).json({
    items: docs.map(toLogDTO),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  });
}

async function getStats(req, res) {
  const todayStr = formatLagosDate(new Date());
  const todayStart = lagosMidnight(todayStr);
  const tomorrowStart = lagosMidnight(addDaysToDateStr(todayStr, 1));

  const [summary] = await ResultLog.aggregate([
    {
      $match: {
        userId: req.userDoc._id,
        deletedAt: null,
      },
    },
    {
      $facet: {
        totals: [
          {
            $group: {
              _id: null,
              totalLogged: { $sum: 1 },
              loggedToday: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        { $gte: ['$date', todayStart] },
                        { $lt: ['$date', tomorrowStart] },
                      ],
                    },
                    1,
                    0,
                  ],
                },
              },
              pendingDrafted: {
                $sum: {
                  $cond: [{ $in: ['$status', ['Drafted', 'Reviewed']] }, 1, 0],
                },
              },
              signedPrinted: {
                $sum: {
                  $cond: [{ $in: ['$status', ['Signed', 'Printed']] }, 1, 0],
                },
              },
            },
          },
        ],
        byType: [
          {
            $group: {
              _id: '$resultType',
              count: { $sum: 1 },
            },
          },
        ],
      },
    },
  ]);

  const totals = summary?.totals?.[0] || {
    totalLogged: 0,
    loggedToday: 0,
    pendingDrafted: 0,
    signedPrinted: 0,
  };

  const byType = {};
  for (const t of RESULT_TYPES) {
    byType[t] = 0;
  }
  for (const row of summary?.byType || []) {
    if (Object.prototype.hasOwnProperty.call(byType, row._id)) {
      byType[row._id] = row.count;
    }
  }

  return res.status(200).json({
    loggedToday: totals.loggedToday,
    totalLogged: totals.totalLogged,
    pendingDrafted: totals.pendingDrafted,
    signedPrinted: totals.signedPrinted,
    byType,
  });
}

async function exportLogsCsv(req, res) {
  const query = req.validated.query;
  const filter = buildLogFilter(req.userDoc._id, query);
  const sort = buildSort(query.sort);
  const todayStr = formatLagosDate(new Date());
  const filename = `ppa-logs-${todayStr}.csv`;

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');

  res.write(
    formatCsvRow([
      'Date',
      'Patient initials or case ID',
      'Result Type',
      'Status',
      'S/N',
      'Age',
      'Sex',
      'Time Given',
      'Type of Test',
      'Histology Number',
      'USS Code',
      'Type of Scan',
      'Notes',
      'Created At',
      'Updated At',
    ])
  );

  const cursor = ResultLog.find(filter).sort(sort).lean().cursor();
  try {
    for await (const doc of cursor) {
      const d = doc.details || {};
      res.write(
        formatCsvRow([
          formatLagosDate(doc.date),
          doc.patientName,
          doc.resultType,
          doc.status,
          d.serialNumber || '',
          d.age || '',
          d.sex || '',
          d.timeGiven || '',
          d.testType || '',
          d.histologyNumber || '',
          d.ussCode || '',
          d.scanType || '',
          doc.notes || '',
          doc.createdAt ? new Date(doc.createdAt).toISOString() : '',
          doc.updatedAt ? new Date(doc.updatedAt).toISOString() : '',
        ])
      );
    }
  } finally {
    await cursor.close().catch(() => {});
  }

  res.end();
}

async function createLog(req, res) {
  const { patientName, resultType, date, status, details, notes } = req.validated.body;

  const doc = await ResultLog.create({
    userId: req.userDoc._id,
    patientName,
    resultType,
    status,
    date: lagosMidnight(date),
    details: pickAllowedDetails(resultType, details),
    notes,
  });

  return res.status(201).json({
    log: toLogDTO(doc),
  });
}

async function updateLog(req, res) {
  const { id } = req.validated.params;
  if (!isValidObjectId(id)) {
    throw new AppError(404, 'NOT_FOUND', 'Log entry not found.');
  }

  const doc = await ResultLog.findOne({
    _id: id,
    userId: req.userDoc._id,
    deletedAt: null,
  });

  if (!doc) {
    throw new AppError(404, 'NOT_FOUND', 'Log entry not found.');
  }

  const updates = req.validated.body;
  if (updates.patientName !== undefined) doc.patientName = updates.patientName;
  if (updates.resultType !== undefined) doc.resultType = updates.resultType;
  if (updates.date !== undefined) doc.date = lagosMidnight(updates.date);
  if (updates.notes !== undefined) doc.notes = updates.notes;

  if (updates.details !== undefined) {
    doc.details = pickAllowedDetails(doc.resultType, updates.details);
  } else if (updates.resultType !== undefined) {
    doc.details = pickAllowedDetails(doc.resultType, doc.details);
  }

  if (updates.status !== undefined) {
    doc.status = updates.status;
  } else if (updates.cycleStatus) {
    doc.status = NEXT_STATUS[doc.status] || 'Drafted';
  }

  await doc.save();

  return res.status(200).json({
    log: toLogDTO(doc),
  });
}

async function deleteLog(req, res) {
  const { id } = req.validated.params;
  const { permanent } = req.validated.query;

  if (!isValidObjectId(id)) {
    throw new AppError(404, 'NOT_FOUND', 'Log entry not found.');
  }

  if (permanent === 'true') {
    const result = await ResultLog.deleteOne({
      _id: id,
      userId: req.userDoc._id,
    });
    if (result.deletedCount === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Log entry not found.');
    }
    return res.status(200).json({ id, permanent: true });
  }

  const doc = await ResultLog.findOneAndUpdate(
    { _id: id, userId: req.userDoc._id, deletedAt: null },
    { $set: { deletedAt: new Date() } },
    { returnDocument: 'after' }
  );

  if (!doc) {
    throw new AppError(404, 'NOT_FOUND', 'Log entry not found.');
  }

  return res.status(200).json({
    id: String(doc._id),
    deletedAt: doc.deletedAt,
    undoWindowSeconds: 8,
  });
}

async function restoreLog(req, res) {
  const { id } = req.validated.params;
  if (!isValidObjectId(id)) {
    throw new AppError(404, 'NOT_FOUND', 'Log entry not found.');
  }

  const doc = await ResultLog.findOneAndUpdate(
    { _id: id, userId: req.userDoc._id, deletedAt: { $ne: null } },
    { $set: { deletedAt: null } },
    { returnDocument: 'after' }
  );

  if (!doc) {
    throw new AppError(404, 'NOT_FOUND', 'Log entry cannot be restored or was not found.');
  }

  return res.status(200).json({
    log: toLogDTO(doc),
  });
}

module.exports = {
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
};
