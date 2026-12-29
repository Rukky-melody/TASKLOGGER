'use strict';

const { getEnv, validateEnv } = require('./config/env');
const { connectDB, disconnectDB } = require('./config/db');
const { createApp } = require('./app');

async function start() {
  const env = validateEnv(getEnv());
  await connectDB(env.mongoUri);

  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(`PPA Tracker running on port ${env.port} (${env.nodeEnv})`);
  });

  async function shutdown(signal) {
    console.log(`${signal} received. Shutting down gracefully...`);
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

start().catch((err) => {
  console.error('Failed to start PPA Tracker:', err.message);
  process.exit(1);
});
