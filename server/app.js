'use strict';

const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const morgan = require('morgan');

const { getEnv } = require('./config/env');
const requestId = require('./middleware/requestId');
const { csrfProtection, isAllowedOrigin } = require('./middleware/csrf');
const { requirePageAuth, redirectIfAuth } = require('./middleware/auth');
const { errorHandler, notFoundApiHandler } = require('./middleware/errorHandler');
const { createApiRouter } = require('./routes');

function createApp(options = {}) {
  const env = getEnv();
  const app = express();
  const publicDir = path.join(__dirname, '..', 'public');

  app.disable('x-powered-by');
  if (env.trustProxy !== false) {
    app.set('trust proxy', env.trustProxy);
  }

  app.use(requestId);

  // Privacy-safe request logging: never log bodies, query strings, patient fields, notes, or passwords.
  morgan.token('safe-path', (req) => (req.originalUrl || req.url || '').split('?')[0]);
  morgan.token('req-id', (req) => req.requestId || '-');
  if (!env.isTest) {
    app.use(morgan(':method :safe-path :status :res[content-length] - :response-time ms [:req-id]'));
  }

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          manifestSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          upgradeInsecureRequests: env.isProduction ? [] : null,
        },
      },
      // Avoid breaking local HTTP development with upgrade-insecure-requests
      strictTransportSecurity: env.isProduction
        ? { maxAge: 31536000, includeSubDomains: true }
        : false,
    })
  );

  // Same-origin only CORS configuration
  app.use(
    cors((req, callback) => {
      const origin = req.get('origin');
      if (!origin || isAllowedOrigin(origin, req, env.allowedOrigins)) {
        return callback(null, { origin: Boolean(origin), credentials: true });
      }
      return callback(null, { origin: false });
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '64kb' }));

  // Lightweight health check (no sensitive data)
  app.get('/api/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  // CSRF check applies to state-changing /api requests
  app.use('/api', csrfProtection, createApiRouter(options));
  app.use('/api', notFoundApiHandler);

  // Protected & redirected HTML entry points (mounted before express.static)
  app.get('/', requirePageAuth, (_req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'));
  });
  app.get('/index.html', requirePageAuth, (_req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'));
  });
  app.get('/login', redirectIfAuth, (_req, res) => {
    res.sendFile(path.join(publicDir, 'login.html'));
  });
  app.get('/login.html', redirectIfAuth, (_req, res) => {
    res.sendFile(path.join(publicDir, 'login.html'));
  });

  // Static assets (index disabled so '/' is always auth-guarded)
  app.use(
    express.static(publicDir, {
      index: false,
      dotfiles: 'ignore',
    })
  );

  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
