'use strict';

/**
 * Demo data seed script — strictly gated behind ALLOW_SEED=true and
 * refused in production. Creates obviously fake data for local testing only.
 */
if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to run seed script in production.');
  process.exit(1);
}

const dotenv = require('dotenv');
dotenv.config();

if (process.env.ALLOW_SEED !== 'true') {
  console.error('Set ALLOW_SEED=true in your environment to run this demo seed script.');
  process.exit(1);
}

const bcrypt = require('bcryptjs');
const { connectDB, disconnectDB } = require('./config/db');
const { getEnv } = require('./config/env');
const User = require('./models/User');
const ResultLog = require('./models/ResultLog');
const { AUTH_CONFIG, lagosMidnight } = require('./config/constants');
const { formatLagosDate } = require('./utils/countdown');

function addDays(dateStr, delta) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d) + delta * 86400000);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

async function seed() {
  const env = getEnv();
  if (!env.mongoUri) {
    throw new Error('MONGODB_URI is required to run the seed script.');
  }

  await connectDB(env.mongoUri);

  const demoEmail = 'demo@ppatracker.test';
  let user = await User.findOne({ email: demoEmail });
  if (!user) {
    const passwordHash = await bcrypt.hash('DemoPass123!', AUTH_CONFIG.BCRYPT_COST);
    user = await User.create({
      name: 'Ada Okafor (Demo)',
      email: demoEmail,
      passwordHash,
      ppaName: 'Central Diagnostics Lab (Demo)',
    });
  }

  const today = formatLagosDate(new Date());
  const sampleLogs = [
    {
      patientName: 'A.O.',
      resultType: 'Laboratory',
      status: 'Drafted',
      date: lagosMidnight(today),
      details: { age: '29', sex: 'Female', testType: 'FBC' },
      notes: 'Demo entry — pending supervisor check',
    },
    {
      patientName: 'C.N.',
      resultType: 'Upper GI',
      status: 'Reviewed',
      date: lagosMidnight(today),
      details: { serialNumber: '014', age: '42', sex: 'Male', timeGiven: '10:30' },
      notes: 'Demo entry — mild antral gastritis',
    },
    {
      patientName: 'B.I.',
      resultType: 'Lower GI',
      status: 'Signed',
      date: lagosMidnight(addDays(today, -1)),
      details: { serialNumber: '008', age: '51', sex: 'Female', timeGiven: '13:15' },
      notes: 'Demo entry',
    },
    {
      patientName: 'M.K.',
      resultType: 'Histology',
      status: 'Printed',
      date: lagosMidnight(addDays(today, -2)),
      details: { histologyNumber: 'H-2026-052' },
      notes: 'Demo entry',
    },
    {
      patientName: 'T.E.',
      resultType: 'Cytology',
      status: 'Reviewed',
      date: lagosMidnight(addDays(today, -2)),
      details: { histologyNumber: 'C-2026-019' },
      notes: 'Demo entry',
    },
    {
      patientName: 'S.A.',
      resultType: 'Scan',
      status: 'Drafted',
      date: lagosMidnight(addDays(today, -3)),
      details: { ussCode: 'USS-031', scanType: 'Abdominopelvic scan' },
      notes: 'Demo entry',
    },
  ];

  await ResultLog.insertMany(sampleLogs.map((row) => ({ ...row, userId: user._id })));
  console.log(`Seeded ${sampleLogs.length} fake demo logs for ${demoEmail} / DemoPass123!`);
}

seed()
  .catch((err) => {
    console.error('Seed failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => disconnectDB());
