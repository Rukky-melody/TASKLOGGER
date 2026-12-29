'use strict';

const mongoose = require('mongoose');
const {
  DEFAULT_SERVICE_DATES,
  DEFAULT_LAB_TESTS,
  DEFAULT_SCAN_TYPES,
  LIMITS,
  lagosMidnight,
} = require('../config/constants');

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
      maxlength: [LIMITS.USER_NAME_MAX, `Name must be at most ${LIMITS.USER_NAME_MAX} characters`],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    ppaName: {
      type: String,
      trim: true,
      maxlength: [LIMITS.PPA_NAME_MAX, `PPA name must be at most ${LIMITS.PPA_NAME_MAX} characters`],
      default: '',
    },
    serviceStartDate: {
      type: Date,
      required: true,
      default: () => lagosMidnight(DEFAULT_SERVICE_DATES.start),
    },
    resumptionDate: {
      type: Date,
      required: true,
      default: () => lagosMidnight(DEFAULT_SERVICE_DATES.resumption),
    },
    endDate: {
      type: Date,
      required: true,
      default: () => lagosMidnight(DEFAULT_SERVICE_DATES.end),
    },
    shiftNotes: {
      type: String,
      maxlength: [LIMITS.SHIFT_NOTES_MAX, `Shift notes must be at most ${LIMITS.SHIFT_NOTES_MAX} characters`],
      default: '',
    },
    shiftNotesUpdatedAt: {
      type: Date,
      default: null,
    },
    customLabTests: {
      type: [String],
      default: () => [...DEFAULT_LAB_TESTS],
    },
    customScanTypes: {
      type: [String],
      default: () => [...DEFAULT_SCAN_TYPES],
    },
    failedLoginCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    lockUntil: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.passwordHash;
        delete ret.__v;
        delete ret.failedLoginCount;
        delete ret.lockUntil;
        return ret;
      },
    },
  }
);

userSchema.methods.isLocked = function isLocked(now = Date.now()) {
  return Boolean(this.lockUntil && this.lockUntil.getTime() > now);
};

userSchema.methods.toPublicJSON = function toPublicJSON() {
  return {
    id: String(this._id),
    name: this.name,
    email: this.email,
    ppaName: this.ppaName || '',
    serviceStartDate: this.serviceStartDate,
    resumptionDate: this.resumptionDate,
    endDate: this.endDate,
    shiftNotesUpdatedAt: this.shiftNotesUpdatedAt,
    createdAt: this.createdAt,
  };
};

const User = mongoose.models.User || mongoose.model('User', userSchema);

module.exports = User;
