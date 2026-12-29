'use strict';

const mongoose = require('mongoose');
const { RESULT_TYPES, SEX_OPTIONS, LOG_STATUSES, LIMITS } = require('../config/constants');

const detailsSchema = new mongoose.Schema(
  {
    serialNumber: { type: String, trim: true, maxlength: 40, default: '' },
    age: { type: String, trim: true, maxlength: 20, default: '' },
    sex: { type: String, enum: SEX_OPTIONS, default: '' },
    timeGiven: { type: String, trim: true, maxlength: 20, default: '' },
    testType: { type: String, trim: true, maxlength: 100, default: '' },
    histologyNumber: { type: String, trim: true, maxlength: 60, default: '' },
    ussCode: { type: String, trim: true, maxlength: 60, default: '' },
    scanType: { type: String, trim: true, maxlength: 100, default: '' },
  },
  { _id: false }
);

const resultLogSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    patientName: {
      type: String,
      required: [true, 'Patient initials or case ID is required'],
      trim: true,
      maxlength: [
        LIMITS.PATIENT_NAME_MAX,
        `Patient initials or case ID must be at most ${LIMITS.PATIENT_NAME_MAX} characters`,
      ],
    },
    resultType: {
      type: String,
      required: [true, 'Result type is required'],
      enum: {
        values: RESULT_TYPES,
        message: 'Invalid result type',
      },
    },
    status: {
      type: String,
      required: true,
      enum: {
        values: LOG_STATUSES,
        message: 'Invalid status',
      },
      default: 'Drafted',
    },
    date: {
      type: Date,
      required: [true, 'Date is required'],
    },
    details: {
      type: detailsSchema,
      default: () => ({}),
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [LIMITS.LOG_NOTES_MAX, `Notes must be at most ${LIMITS.LOG_NOTES_MAX} characters`],
      default: '',
    },
    deletedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

resultLogSchema.index({ userId: 1, date: -1 });
resultLogSchema.index({ userId: 1, status: 1 });
resultLogSchema.index({ userId: 1, resultType: 1 });
resultLogSchema.index({ patientName: 'text', notes: 'text' });

const ResultLog = mongoose.models.ResultLog || mongoose.model('ResultLog', resultLogSchema);

module.exports = ResultLog;
