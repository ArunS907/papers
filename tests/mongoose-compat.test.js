// Offline Mongoose 9 schema, validation, casting, and ObjectId compatibility checks.
// Does NOT connect to a live MongoDB server.
const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const Paper = require('../server/models/Paper');
const UserPaper = require('../server/models/UserPaper');
const Category = require('../server/models/Category');
const Reminder = require('../server/models/Reminder');
const User = require('../server/models/User');

test('Mongoose 9 initializes all models and preserves schema indexes', () => {
  assert.ok(mongoose.version.startsWith('9.'), `Expected Mongoose 9.x, got ${mongoose.version}`);
  assert.equal(Paper.modelName, 'Paper');
  assert.equal(UserPaper.modelName, 'UserPaper');
  assert.equal(Category.modelName, 'Category');
  assert.equal(Reminder.modelName, 'Reminder');
  assert.equal(User.modelName, 'User');

  const upIndexes = UserPaper.schema.indexes();
  assert.ok(upIndexes.some(([keys, opts]) => keys.userId === 1 && keys.paperId === 1 && opts.unique === true));
  const catIndexes = Category.schema.indexes();
  assert.ok(catIndexes.some(([keys, opts]) => keys.userId === 1 && keys.name === 1 && opts.unique === true));
  const remIndexes = Reminder.schema.indexes();
  assert.ok(remIndexes.some(([keys]) => keys.user === 1 && keys.completedAt === 1 && keys.scheduledFor === 1));
});

test('Mongoose 9 validates, trims, casts ObjectIds, and serializes documents identically', async () => {
  const userId = new mongoose.Types.ObjectId();
  const paperId = new mongoose.Types.ObjectId();

  const paper = new Paper({
    title: '  Quantum Entanglement  ',
    authors: ['Alice Smith', 'Bob Jones'],
    doi: '  10.1000/test  ',
    journal: 'Nature Physics',
    citationCount: 0
  });
  await paper.validate();
  assert.equal(paper.title, 'Quantum Entanglement');
  assert.equal(paper.doi, '10.1000/test');
  assert.equal(paper.citationCount, 0);
  assert.equal(paper.source, 'manual');

  const entry = new UserPaper({
    userId: userId.toHexString(),
    paperId: paperId.toHexString(),
    category: '  Physics  ',
    readingStatus: 'in-progress',
    tags: ['quantum']
  });
  await entry.validate();
  assert.ok(entry.userId instanceof mongoose.Types.ObjectId);
  assert.equal(entry.userId.toHexString(), userId.toHexString());
  assert.equal(entry.category, 'Physics');
  assert.equal(JSON.parse(JSON.stringify(entry.toObject())).category, 'Physics');

  const badStatus = new UserPaper({
    userId,
    paperId,
    category: 'Physics',
    readingStatus: 'invalid-status'
  });
  await assert.rejects(() => badStatus.validate(), err => Boolean(err?.errors?.readingStatus));

  const missingCat = new UserPaper({ userId, paperId });
  await assert.rejects(() => missingCat.validate(), err => Boolean(err?.errors?.category));

  const reminder = new Reminder({
    user: userId,
    userPaper: entry._id,
    scheduledFor: new Date('2027-01-01T12:00:00.000Z'),
    note: 'Read section 3'
  });
  await reminder.validate();
  assert.equal(reminder.completedAt, null);

  const badReminder = new Reminder({
    user: userId,
    userPaper: entry._id,
    scheduledFor: new Date('invalid')
  });
  await assert.rejects(() => badReminder.validate(), err => Boolean(err?.errors?.scheduledFor));

  const category = new Category({ userId, name: '  Biology  ' });
  await category.validate();
  assert.equal(category.name, 'Biology');
  assert.equal(category.icon, 'bookmark');
});
