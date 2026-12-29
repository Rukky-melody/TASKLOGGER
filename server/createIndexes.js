'use strict';

/**
 * One-off script to create MongoDB indexes in production
 * (where Mongoose runs with autoIndex: false).
 * Safe and idempotent to run multiple times.
 */
const { getEnv } = require('./config/env');
const { connectDB, disconnectDB } = require('./config/db');
const User = require('./models/User');
const ResultLog = require('./models/ResultLog');

async function main() {
  const env = getEnv();
  if (!env.mongoUri) {
    throw new Error('MONGODB_URI is required to create indexes.');
  }

  await connectDB(env.mongoUri);
  await Promise.all([User.createIndexes(), ResultLog.createIndexes()]);
  console.log('MongoDB indexes created/verified for User and ResultLog.');
}

main()
  .catch((err) => {
    console.error('Failed to create indexes:', err.message);
    process.exitCode = 1;
  })
  .finally(() => disconnectDB());
