'use strict';

const User = require('../models/User');
const { AUTH_CONFIG } = require('../config/constants');
const { verifyAuthToken, clearAuthCookie } = require('../utils/authCookie');
const { AppError } = require('../utils/errors');

async function loadUserFromCookie(req) {
  const token = req.cookies?.[AUTH_CONFIG.COOKIE_NAME];
  if (!token || typeof token !== 'string') {
    return { user: null, hadToken: false };
  }

  try {
    const payload = verifyAuthToken(token);
    if (!payload || !payload.sub) {
      return { user: null, hadToken: true };
    }
    const user = await User.findById(payload.sub);
    if (!user) {
      return { user: null, hadToken: true };
    }
    return { user, hadToken: true };
  } catch {
    return { user: null, hadToken: true };
  }
}

async function requireAuth(req, res, next) {
  const { user, hadToken } = await loadUserFromCookie(req);
  if (!user) {
    if (hadToken) {
      clearAuthCookie(res);
    }
    return next(new AppError(401, 'UNAUTHORIZED', 'Please log in to continue.'));
  }

  req.userDoc = user;
  req.user = {
    id: String(user._id),
    email: user.email,
    name: user.name,
  };
  return next();
}

async function requirePageAuth(req, res, next) {
  const { user, hadToken } = await loadUserFromCookie(req);
  if (!user) {
    if (hadToken) {
      clearAuthCookie(res);
    }
    return res.redirect(302, '/login.html');
  }
  req.userDoc = user;
  return next();
}

async function redirectIfAuth(req, res, next) {
  const { user } = await loadUserFromCookie(req);
  if (user) {
    return res.redirect(302, '/');
  }
  return next();
}

module.exports = {
  loadUserFromCookie,
  requireAuth,
  requirePageAuth,
  redirectIfAuth,
};
