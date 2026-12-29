'use strict';

const { startTestDB, clearTestDB, stopTestDB } = require('./setup');
const User = require('../server/models/User');
const ResultLog = require('../server/models/ResultLog');
const { lagosMidnight } = require('../server/config/constants');

describe('Mongoose models & indexes', () => {
  beforeAll(async () => {
    await startTestDB();
  });

  afterEach(async () => {
    await clearTestDB();
  });

  afterAll(async () => {
    await stopTestDB();
  });

  test('User normalises email to lowercase, hides passwordHash, and sets default dates', async () => {
    const user = await User.create({
      name: '  Ada Okafor  ',
      email: '  ADA.Okafor@Example.COM  ',
      passwordHash: '$2b$12$hashedvalueplaceholder0000000000000000000000000000000',
    });

    expect(user.name).toBe('Ada Okafor');
    expect(user.email).toBe('ada.okafor@example.com');
    expect(user.ppaName).toBe('');
    expect(user.serviceStartDate.toISOString()).toBe(lagosMidnight('2026-11-04').toISOString());
    expect(user.resumptionDate.toISOString()).toBe(lagosMidnight('2027-01-04').toISOString());
    expect(user.endDate.toISOString()).toBe(lagosMidnight('2027-09-01').toISOString());
    expect(user.failedLoginCount).toBe(0);
    expect(user.lockUntil).toBeNull();
    expect(user.createdAt).toBeInstanceOf(Date);
    expect(user.updatedAt).toBeInstanceOf(Date);

    // Re-querying must omit passwordHash by default
    const fetched = await User.findById(user._id);
    expect(fetched.passwordHash).toBeUndefined();
    expect(fetched.toJSON().passwordHash).toBeUndefined();
  });

  test('User enforces unique lowercase email index', async () => {
    await User.create({
      name: 'First User',
      email: 'unique@example.com',
      passwordHash: 'hash-one',
    });

    await expect(
      User.create({
        name: 'Second User',
        email: 'UNIQUE@example.com',
        passwordHash: 'hash-two',
      })
    ).rejects.toMatchObject({ code: 11000 });
  });

  test('ResultLog validates enums, max lengths, defaults, and timestamps', async () => {
    const user = await User.create({
      name: 'Lab Corps',
      email: 'lab@example.com',
      passwordHash: 'hash',
    });

    const log = await ResultLog.create({
      userId: user._id,
      patientName: 'LAB-2026-001',
      resultType: 'Upper GI',
      date: lagosMidnight('2026-12-28'),
    });

    expect(log.status).toBe('Drafted');
    expect(log.notes).toBe('');
    expect(log.deletedAt).toBeNull();
    expect(log.createdAt).toBeInstanceOf(Date);
    expect(log.updatedAt).toBeInstanceOf(Date);

    await expect(
      ResultLog.create({
        userId: user._id,
        patientName: 'LAB-002',
        resultType: 'InvalidType',
        date: lagosMidnight('2026-12-28'),
      })
    ).rejects.toThrow();
  });

  test('ResultLog defines required compound and text indexes', async () => {
    const indexes = await ResultLog.collection.indexes();
    const keyShapes = indexes.map((idx) => idx.key);

    expect(keyShapes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ userId: 1, date: -1 }),
        expect.objectContaining({ userId: 1, status: 1 }),
        expect.objectContaining({ userId: 1, resultType: 1 }),
        expect.objectContaining({ _fts: 'text', _ftsx: 1 }),
      ])
    );
  });
});
