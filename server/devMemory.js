'use strict';

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to start devMemory server in production.');
  process.exit(1);
}

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.NODE_ENV = 'development';
process.env.COOKIE_SECURE = 'false';
if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = crypto.randomBytes(48).toString('hex');
}

const User = require('./models/User');
const ResultLog = require('./models/ResultLog');
const { lagosMidnight } = require('./config/constants');
const { formatLagosDate } = require('./utils/countdown');
const { createApp } = require('./app');

function addDays(dateStr, delta) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d) + delta * 86400000);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

async function startDevMemory() {
  const port = Number(process.env.PORT) || 3000;
  const dbName = 'ppa-tracker-local-dev';
  const version = process.env.MONGOMS_VERSION || '7.0.14';

  const mongod = await MongoMemoryServer.create({
    instance: { dbName },
    binary: { version },
  });

  await mongoose.connect(mongod.getUri(dbName), { dbName });
  await Promise.all([User.createIndexes(), ResultLog.createIndexes()]);

  // Seed one clearly fake demo account so you can log in right away
  const passwordHash = await bcrypt.hash('DemoPass123!', 12);
  const demoUser = await User.create({
    name: 'Ada Okafor',
    email: 'demo@ppatracker.test',
    passwordHash,
    ppaName: 'Central Diagnostics Lab',
  });

  const today = formatLagosDate(new Date());
  const sampleLogs = [
    {
      patientName: 'A.O.',
      resultType: 'Laboratory',
      status: 'Drafted',
      date: lagosMidnight(today),
      details: { age: '29', sex: 'Female', testType: 'FBC' },
      notes: 'Pending supervisor check',
    },
    {
      patientName: 'C.N.',
      resultType: 'Upper GI',
      status: 'Reviewed',
      date: lagosMidnight(today),
      details: { serialNumber: '014', age: '42', sex: 'Male', timeGiven: '10:30' },
      notes: 'Mild antral gastritis; CLO test negative',
    },
    {
      patientName: 'B.I.',
      resultType: 'Lower GI',
      status: 'Signed',
      date: lagosMidnight(addDays(today, -1)),
      details: { serialNumber: '008', age: '51', sex: 'Female', timeGiven: '13:15' },
      notes: 'Normal terminal ileum and colon mucosa',
    },
    {
      patientName: 'M.K.',
      resultType: 'Histology',
      status: 'Printed',
      date: lagosMidnight(addDays(today, -2)),
      details: { histologyNumber: 'H-2026-052' },
      notes: 'Gastric biopsy: benign chronic inflammation',
    },
    {
      patientName: 'T.E.',
      resultType: 'Cytology',
      status: 'Reviewed',
      date: lagosMidnight(addDays(today, -2)),
      details: { histologyNumber: 'C-2026-019' },
      notes: 'FNAC slide ready for review',
    },
    {
      patientName: 'S.A.',
      resultType: 'Scan',
      status: 'Drafted',
      date: lagosMidnight(addDays(today, -3)),
      details: { ussCode: 'USS-031', scanType: 'Abdominopelvic scan' },
      notes: 'Gallbladder clear',
    },
  ];
  await ResultLog.insertMany(sampleLogs.map((row) => ({ ...row, userId: demoUser._id })));

  const app = createApp();
  const server = app.listen(port, '127.0.0.1', () => {
    console.log('');
    console.log(`PPA Tracker (local in-memory dev) running at http://127.0.0.1:${port}`);
    console.log('Demo login: demo@ppatracker.test / DemoPass123!');
    console.log('Note: Data resets when this server stops. Use npm run dev with Atlas MONGODB_URI for persistence.');
    console.log('');
  });

  async function shutdown(signal) {
    console.log(`${signal} received. Stopping local dev server...`);
    server.close(async () => {
      await mongoose.disconnect();
      await mongod.stop();
      process.exit(0);
    });
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startDevMemory().catch((err) => {
  console.error('Failed to start local in-memory dev server:', err.message);
  process.exit(1);
});
