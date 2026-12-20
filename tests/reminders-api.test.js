const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const owner = '111111111111111111111111';
const other = '222222222222222222222222';
const entryId = '333333333333333333333333';
const paperId = '444444444444444444444444';
const reminderId = '555555555555555555555555';
const future = () => new Date(Date.now() + 86400000).toISOString();

function load(file, deps) {
  const module = { exports: {} };
  vm.runInNewContext(read(file), { module, exports: module.exports, require(name) {
    assert.ok(Object.hasOwn(deps, name), `Unexpected dependency: ${name}`);
    return deps[name];
  }, Date, Intl, Map, console }, { filename: file });
  return module.exports;
}

function fixture() {
  const records = [];
  const calls = [];
  let nextId = 5;
  const entry = { _id: entryId, userId: owner, paperId: { _id: paperId, title: '<b>Literal title</b>' } };
  const owned = (query, row) => String(query._id) === String(row._id) && String(query.user) === String(row.user);
  const Reminder = {
    find(query) { calls.push(['list', query]); return { sort(order) { assert.equal(order.scheduledFor, 1); return { async lean() {
      return records.filter(row => String(row.user) === String(query.user) && !row.completedAt)
        .sort((a, b) => new Date(a.scheduledFor) - new Date(b.scheduledFor));
    } }; } }; },
    async create(data) {
      calls.push(['create', data]);
      const row = { ...data, _id: String(nextId++).repeat(24), completedAt: null, async save() { calls.push(['save', this.user]); } };
      records.push(row); return row;
    },
    async findOne(query) { calls.push(['findOne', query]); return records.find(row => owned(query, row) && !row.completedAt) || null; },
    async findOneAndUpdate(query, update) {
      calls.push(['complete', query]);
      const row = records.find(value => owned(query, value) && !value.completedAt);
      if (row) row.completedAt = update.$set.completedAt;
      return row || null;
    },
    async findOneAndDelete(query) {
      calls.push(['delete', query]);
      const index = records.findIndex(row => owned(query, row));
      return index < 0 ? null : records.splice(index, 1)[0];
    }
  };
  const UserPaper = {
    findOne(query) { calls.push(['entry', query]); return { async populate() {
      return String(query._id) === entryId && String(query.userId) === owner ? entry : null;
    } }; },
    find(query) { calls.push(['entries', query]); return { async populate() {
      return String(query.userId) === owner && query._id.$in.some(id => String(id) === entryId) ? [entry] : [];
    } }; }
  };
  const controller = load('server/controllers/reminderController.js', { '../models/Reminder': Reminder, '../models/UserPaper': UserPaper,
    '../middleware/identityContext': { getResearchSubjectId: req => req.user._id } });
  async function call(method, user = owner, body = {}, id = reminderId) {
    const res = { code: 200, headers: {}, status(code) { this.code = code; return this; }, set(name, value) { this.headers[name] = value; return this; }, json(value) { this.body = value; return this; } };
    await controller[method]({ user: { _id: user }, body, params: { id } }, res);
    return res;
  }
  return { call, calls, records };
}

test('Reminder model validates required identity/date, note limit, and owns a single list index', async () => {
  const Reminder = require('../server/models/Reminder');
  const valid = new Reminder({ user: owner, userPaper: entryId, scheduledFor: new Date(future()), note: ' note ' });
  assert.equal(await valid.validate(), undefined);
  assert.equal(valid.note, 'note');
  await assert.rejects(new Reminder({ user: owner, userPaper: entryId, scheduledFor: new Date('invalid') }).validate());
  await assert.rejects(new Reminder({ user: owner, userPaper: entryId, scheduledFor: new Date(future()), note: 'a'.repeat(241) }).validate());
  assert.deepEqual(Reminder.schema.indexes().map(([keys]) => keys), [{ user: 1, completedAt: 1, scheduledFor: 1 }]);
});

test('route order requires authentication and global CSRF covers reminder mutations', () => {
  const calls = [];
  const router = Object.fromEntries(['use', 'get', 'post', 'put', 'patch', 'delete'].map(name => [name, (...args) => calls.push([name, ...args])]));
  const auth = require('../server/middleware/authMiddleware');
  const controller = Object.fromEntries(['list', 'create', 'update', 'complete', 'reopen', 'remove'].map(name => [name, () => {}]));
  const identity = { requireResearchIdentity() {} };
  load('server/routes/reminderRoutes.js', { express: { Router: () => router }, '../middleware/authMiddleware': auth,
    '../middleware/identityContext': identity, '../controllers/reminderController': controller });
  assert.deepEqual(calls.map(call => `${call[0]} ${call[1] === auth.ensureResearchAuthenticated ? 'auth' : call[1]}`),
    ['use auth', 'get /', 'post /', 'put /:id', 'patch /:id/complete', 'patch /:id/reopen', 'delete /:id']);
  assert.equal(calls[0][2], identity.requireResearchIdentity);
  assert.match(read('server.js'), /app\.use\('\/api', csrfProtection\);[\s\S]*app\.use\('\/api\/reminders',/);
  const res = { status(code) { this.code = code; return this; }, json(body) { this.body = body; } };
  let reached = false;
  auth.ensureAuthenticated({ isAuthenticated: () => false }, res, () => { reached = true; });
  assert.equal(res.code, 401); assert.equal(reached, false);
  const { csrfProtection } = require('../server/middleware/csrf');
  csrfProtection({ method: 'POST', isAuthenticated: () => true, headers: {}, session: {} }, res, () => { reached = true; });
  assert.equal(res.code, 403); assert.equal(reached, false);
});

test('create accepts only owned library entries, future instants and bounded fields', async () => {
  const f = fixture();
  const res = await f.call('create', owner, { libraryEntryId: entryId, scheduledFor: future(), timeZone: 'Asia/Kolkata', note: '  <b>literal</b>  ' });
  assert.equal(res.code, 201);
  assert.equal(res.body.reminder.note, '<b>literal</b>');
  assert.equal(res.body.reminder.paperTitle, '<b>Literal title</b>');
  assert.equal(res.body.reminder.paperId, paperId);
  assert.deepEqual(Object.keys(res.body.reminder), ['id', 'libraryEntryId', 'paperId', 'paperTitle', 'scheduledFor', 'timeZone', 'note', 'completedAt']);
  for (const body of [
    { libraryEntryId: entryId, scheduledFor: new Date(Date.now() - 1000).toISOString() },
    { libraryEntryId: entryId, scheduledFor: '2026-02-30T12:00:00.000Z' },
    { libraryEntryId: entryId, scheduledFor: 'invalid' },
    { libraryEntryId: entryId, scheduledFor: future(), note: 'x'.repeat(241) },
    { libraryEntryId: entryId, scheduledFor: future(), timeZone: 'Invalid/Zone' },
    { libraryEntryId: entryId, scheduledFor: future(), user: other }
  ]) assert.equal((await f.call('create', owner, body)).code, 400);
  assert.equal((await f.call('create', other, { libraryEntryId: entryId, scheduledFor: future() })).code, 404);
  assert.equal(f.records.length, 1);
});

test('list returns sorted active owned reminders with safe titles and excludes orphaned links', async () => {
  const f = fixture();
  const later = new Date(Date.now() + 172800000).toISOString();
  const sooner = future();
  const first = await f.call('create', owner, { libraryEntryId: entryId, scheduledFor: later });
  assert.equal(first.code, 201);
  await f.call('create', owner, { libraryEntryId: entryId, scheduledFor: sooner });
  f.records.push({ _id: '666666666666666666666666', user: other, userPaper: entryId, scheduledFor: new Date(future()), completedAt: null });
  f.records.push({ _id: '777777777777777777777777', user: owner, userPaper: '888888888888888888888888', scheduledFor: new Date(future()), completedAt: null });
  const res = await f.call('list');
  assert.equal(res.headers['Cache-Control'], 'no-store');
  assert.equal(res.body.reminders.length, 2);
  assert.deepEqual(res.body.reminders.map(row => row.scheduledFor), [sooner, later]);
  assert.equal(res.body.reminders[0].paperTitle, '<b>Literal title</b>');
  assert.equal((await f.call('list', other)).body.reminders.length, 0);
});

test('only the owner can edit, complete, or delete; the paper association is immutable', async () => {
  const f = fixture();
  await f.call('create', owner, { libraryEntryId: entryId, scheduledFor: future() });
  const edit = { scheduledFor: future(), note: ' changed ' };
  assert.equal((await f.call('update', other, edit)).code, 404);
  assert.equal((await f.call('update', owner, { ...edit, libraryEntryId: '999999999999999999999999' })).code, 400);
  assert.equal((await f.call('update', owner, { ...edit, scheduledFor: 'bad' })).code, 400);
  assert.equal((await f.call('update', owner, edit)).body.reminder.note, 'changed');
  assert.equal((await f.call('complete', other)).code, 404);
  assert.equal((await f.call('complete', owner, { user: other })).code, 400);
  const done = await f.call('complete');
  assert.equal(done.code, 200); assert.ok(done.body.completedAt);
  assert.equal((await f.call('list')).body.reminders.length, 0);
  assert.equal((await f.call('remove', other)).code, 404);
  assert.equal((await f.call('remove')).code, 200);
  assert.equal(f.records.length, 0);
});

test('paper removal transaction deletes only the owner’s reminders and aborts on cleanup failure', async () => {
  const calls = [];
  const stored = [{ user: owner, userPaper: entryId }, { user: other, userPaper: entryId }];
  let fail = false, committed = false, ended = false;
  const session = { async withTransaction(callback) { await callback(); committed = true; }, async endSession() { ended = true; } };
  const UserPaper = { db: { async startSession() { return session; } }, findOneAndDelete(query) {
    calls.push(['entry', query]); return { async session() { return { _id: entryId }; } };
  } };
  const Reminder = { deleteMany(query) { calls.push(['reminders', query]); return { async session() {
    if (fail) throw new Error('cleanup');
    for (let i = stored.length - 1; i >= 0; i--) if (stored[i].user === query.user && stored[i].userPaper === query.userPaper) stored.splice(i, 1);
  } }; } };
  const { removeLibraryPaper } = load('server/services/reminderCleanup.js', { '../models/UserPaper': UserPaper, '../models/Reminder': Reminder });
  assert.equal(await removeLibraryPaper(owner, entryId), true);
  assert.equal(committed, true); assert.equal(ended, true);
  assert.equal(calls[0][1].userId, owner);
  assert.equal(calls[1][1].user, owner);
  assert.equal(calls[1][1].userPaper, entryId);
  assert.deepEqual(stored, [{ user: other, userPaper: entryId }]);
  fail = true; committed = false; ended = false;
  await assert.rejects(removeLibraryPaper(owner, entryId));
  assert.equal(committed, false); assert.equal(ended, true);
});
