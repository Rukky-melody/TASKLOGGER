'use strict';

const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const TEST_DB_NAME = 'ppa-tracker-test';
const DEFAULT_MONGOMS_VERSION = '7.0.14';
const TEST_SERVER_SELECTION_TIMEOUT_MS = 5000;

let mongoServer = null;

/**
 * Starts an isolated in-memory MongoDB instance (never touches dev/prod DBs),
 * connects Mongoose with a fast serverSelectionTimeoutMS, and ensures indexes exist.
 */
async function startTestDB() {
  if (mongoServer) {
    await stopTestDB();
  }

  // Pin MongoDB 7.0.x by default for Windows 10 / Atlas compatibility
  // (MongoDB 8.3 binaries exit with 0xC0000139 on Windows 10 build 19045).
  const version = process.env.MONGOMS_VERSION || DEFAULT_MONGOMS_VERSION;
  mongoServer = await MongoMemoryServer.create({
    instance: { dbName: TEST_DB_NAME },
    binary: { version },
  });

  try {
    const uri = mongoServer.getUri(TEST_DB_NAME);
    mongoose.set('strictQuery', true);
    await mongoose.connect(uri, {
      dbName: TEST_DB_NAME,
      serverSelectionTimeoutMS: TEST_SERVER_SELECTION_TIMEOUT_MS,
    });

    // Ensure unique & text indexes exist before running assertions
    await Promise.all(
      Object.values(mongoose.models).map((model) => model.createIndexes())
    );

    return uri;
  } catch (err) {
    await stopTestDB();
    throw err;
  }
}

/**
 * Clears all collections in the active test database so every test runs cleanly.
 */
async function clearTestDB() {
  if (mongoose.connection.readyState !== 1) {
    return;
  }
  const collections = mongoose.connection.collections;
  await Promise.all(
    Object.values(collections).map((collection) => collection.deleteMany({}))
  );
}

/**
 * Always disconnects Mongoose and stops the in-memory MongoDB instance.
 */
async function stopTestDB() {
  try {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  } finally {
    if (mongoServer) {
      const serverToStop = mongoServer;
      mongoServer = null;
      await serverToStop.stop();
    }
  }
}

module.exports = {
  TEST_DB_NAME,
  startTestDB,
  clearTestDB,
  stopTestDB,
};
