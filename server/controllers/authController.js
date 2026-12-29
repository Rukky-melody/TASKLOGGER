'use strict';

const bcrypt = require('bcryptjs');
const { z } = require('zod');
const User = require('../models/User');
const { AUTH_CONFIG, LIMITS } = require('../config/constants');
const { AppError } = require('../utils/errors');
const { signAuthToken, setAuthCookie, clearAuthCookie } = require('../utils/authCookie');
const { getServiceDatesPayload, buildCountdownForUser } = require('../utils/countdown');
const { getCustomOptionsPayload } = require('./userController');

// Pre-computed bcrypt cost-12 hash used when an email is not found so login
// response timing does not reveal whether an account exists.
const DUMMY_PASSWORD_HASH = bcrypt.hashSync(
  'ppa-tracker-dummy-password-for-timing-parity',
  AUTH_CONFIG.BCRYPT_COST
);

const registerSchema = z.object({
  name: z
    .string({ error: 'Full name is required' })
    .trim()
    .min(1, 'Full name is required')
    .max(LIMITS.USER_NAME_MAX, `Full name must be at most ${LIMITS.USER_NAME_MAX} characters`),
  email: z
    .string({ error: 'Email is required' })
    .trim()
    .toLowerCase()
    .pipe(z.email({ error: 'Please enter a valid email address' })),
  password: z
    .string({ error: 'Password is required' })
    .min(
      AUTH_CONFIG.MIN_PASSWORD_LENGTH,
      `Password must be at least ${AUTH_CONFIG.MIN_PASSWORD_LENGTH} characters`
    )
    .refine(
      (val) => Buffer.byteLength(val, 'utf8') <= AUTH_CONFIG.MAX_PASSWORD_BYTES,
      `Password must be at most ${AUTH_CONFIG.MAX_PASSWORD_BYTES} bytes`
    ),
  ppaName: z
    .string()
    .trim()
    .max(LIMITS.PPA_NAME_MAX, `PPA name must be at most ${LIMITS.PPA_NAME_MAX} characters`)
    .optional()
    .default(''),
  rememberMe: z.boolean().optional().default(false),
});

const loginSchema = z.object({
  email: z
    .string({ error: 'Email is required' })
    .trim()
    .toLowerCase()
    .pipe(z.email({ error: 'Please enter a valid email address' })),
  password: z
    .string({ error: 'Password is required' })
    .min(1, 'Password is required'),
  rememberMe: z.boolean().optional().default(false),
});

async function register(req, res) {
  const { name, email, password, ppaName, rememberMe } = req.validated.body;

  const existing = await User.exists({ email });
  if (existing) {
    throw new AppError(
      409,
      'EMAIL_EXISTS',
      'An account with this email is already registered.',
      { email: ['This email is already registered.'] }
    );
  }

  const passwordHash = await bcrypt.hash(password, AUTH_CONFIG.BCRYPT_COST);

  const user = await User.create({
    name,
    email,
    passwordHash,
    ppaName: ppaName || '',
  });

  const token = signAuthToken(user._id, { rememberMe });
  setAuthCookie(res, token, { rememberMe });

  return res.status(201).json({
    user: user.toPublicJSON(),
  });
}

async function login(req, res) {
  const { email, password, rememberMe } = req.validated.body;
  const now = Date.now();

  const user = await User.findOne({ email }).select('+passwordHash');

  if (!user) {
    await bcrypt.compare(password, DUMMY_PASSWORD_HASH);
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password');
  }

  if (user.isLocked(now)) {
    const retryAfterSeconds = Math.max(1, Math.ceil((user.lockUntil.getTime() - now) / 1000));
    res.setHeader('Retry-After', String(retryAfterSeconds));
    throw new AppError(
      429,
      'ACCOUNT_LOCKED',
      'Too many failed login attempts. Please wait a few minutes and try again.'
    );
  }

  const passwordValid = await bcrypt.compare(password, user.passwordHash);

  if (!passwordValid) {
    const lockExpired = Boolean(user.lockUntil && user.lockUntil.getTime() <= now);
    const nextCount = lockExpired ? 1 : (user.failedLoginCount || 0) + 1;

    user.failedLoginCount = nextCount;
    if (nextCount >= AUTH_CONFIG.MAX_FAILED_LOGINS) {
      user.lockUntil = new Date(now + AUTH_CONFIG.LOCKOUT_DURATION_MS);
    } else if (lockExpired) {
      user.lockUntil = null;
    }

    await user.save();
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password');
  }

  // Successful login resets lockout state
  if (user.failedLoginCount > 0 || user.lockUntil) {
    user.failedLoginCount = 0;
    user.lockUntil = null;
    await user.save();
  }

  const token = signAuthToken(user._id, { rememberMe });
  setAuthCookie(res, token, { rememberMe });

  return res.status(200).json({
    user: user.toPublicJSON(),
  });
}

function logout(_req, res) {
  clearAuthCookie(res);
  return res.status(200).json({ ok: true });
}

function me(req, res) {
  return res.status(200).json({
    user: req.userDoc.toPublicJSON(),
    serviceDates: getServiceDatesPayload(req.userDoc),
    countdown: buildCountdownForUser(req.userDoc),
    shiftNotes: req.userDoc.shiftNotes || '',
    shiftNotesUpdatedAt: req.userDoc.shiftNotesUpdatedAt || null,
    customOptions: getCustomOptionsPayload(req.userDoc),
  });
}

module.exports = {
  registerSchema,
  loginSchema,
  register,
  login,
  logout,
  me,
};
