// Real connect-mongo, fake MongoClient/collection: no network or environment load.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const sessionOptions = require('../server/config/session');
const { MongoStore } = require('connect-mongo');
const env = { SESSION_SECRET: 'offline-fixture-secret', NODE_ENV: 'development' };
const week = 7 * 24 * 60 * 60 * 1000;
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
function database(index = async () => {}) {
  const documents = new Map(), calls = [];
  const collection = {
    async createIndex(keys, options) { calls.push(['index', keys, options]); await index(); },
    async updateOne(query, update, options) {
      const existing = documents.get(query._id);
      if (existing || options.upsert) documents.set(query._id, { ...existing, ...update.$set });
      return { upsertedCount: existing ? 0 : 1, matchedCount: existing ? 1 : 0 };
    },
    async findOne(query) {
      const doc = documents.get(query._id);
      assert.ok(query.$or, 'expired sessions must be filtered even before TTL cleanup');
      return doc && doc.expires > new Date() ? doc : null;
    },
    async deleteOne(query) { documents.delete(query._id); },
    async deleteMany(filter) {
      if (!filter || Object.keys(filter).length === 0) {
        const count = documents.size;
        documents.clear();
        return { deletedCount: count };
      }
      let deletedCount = 0;
      for (const [id, doc] of documents) {
        if (filter._id === undefined || doc._id === filter._id) {
          documents.delete(id);
          deletedCount += 1;
        }
      }
      return { deletedCount };
    }
  };
  const client = { db(name) { calls.push(['db', name]); return {
    collection(name) { calls.push(['collection', name]); return collection; }
  }; } };
  return { connection: { name: 'fixture-database', getClient: () => client }, documents, calls };
}
const call = (store, method, ...args) => new Promise((resolve, reject) => {
  store[method](...args, (err, value) => err ? reject(err) : resolve(value));
});

test('configuration reuses the connected client/database and preserves cookie policy with native TTL', async () => {
  const db = database(); const options = await sessionOptions(db.connection, env);
  assert.ok(options.store instanceof MongoStore);
  assert.equal(options.secret, env.SESSION_SECRET);
  assert.equal(options.resave, false); assert.equal(options.saveUninitialized, false);
  assert.deepEqual(options.cookie, { httpOnly: true, sameSite: 'lax', secure: false, maxAge: week });
  assert.deepEqual(db.calls, [['db', 'fixture-database'], ['collection', 'sessions'],
    ['index', { expires: 1 }, { background: true, expireAfterSeconds: 0 }]]);
  const production = await sessionOptions(db.connection, { ...env, NODE_ENV: 'production' });
  assert.equal(production.cookie.secure, true); assert.equal(production.cookie.maxAge, week);
});

test('new store instance restores Passport identity, OAuth state and CSRF token; touch and logout persist', async () => {
  const db = database(); const first = (await sessionOptions(db.connection, env)).store;
  const expires = new Date(Date.now() + week);
  const data = { cookie: { expires, originalMaxAge: week }, passport: { user: 'fixture-user' },
    csrfToken: 'a'.repeat(64), 'oauth2:accounts.google.com': { state: 'fixture-state' } };
  await call(first, 'set', 'fixture-sid', data);
  assert.equal(db.documents.get('fixture-sid').expires.getTime(), expires.getTime());
  const second = (await sessionOptions(db.connection, env)).store;
  const restored = await call(second, 'get', 'fixture-sid');
  assert.deepEqual(restored, JSON.parse(JSON.stringify(data)));
  const refreshed = new Date(expires.getTime() + 1000);
  await call(second, 'touch', 'fixture-sid', { cookie: { expires: refreshed } });
  assert.equal(db.documents.get('fixture-sid').expires.getTime(), refreshed.getTime());
  await call(second, 'destroy', 'fixture-sid');
  assert.equal(await call(first, 'get', 'fixture-sid'), null);
  await call(first, 'set', 'expired', { cookie: { expires: new Date(0) }, passport: data.passport });
  assert.equal(await call(second, 'get', 'expired'), null);

  // connect-mongo v6 store.clear() calls deleteMany({}) instead of dropping the collection (preserving TTL index)
  await call(first, 'set', 'to-clear-1', data);
  await call(first, 'set', 'to-clear-2', data);
  await call(first, 'clear');
  assert.equal(db.documents.size, 0);
  assert.equal(db.calls.filter(c => c[0] === 'index').length, 2);
});

test('fallback store lifetime is seven days when a session lacks cookie expiry', async () => {
  const db = database(); const store = (await sessionOptions(db.connection, env)).store;
  const before = Date.now(); await call(store, 'set', 'fixture', { passport: { user: 'fixture' } });
  const expires = db.documents.get('fixture').expires.getTime();
  assert.ok(expires >= before + week && expires <= Date.now() + week);
});

test('initialization waits for TTL readiness and rejects failures rather than using MemoryStore', async () => {
  let ready; const pendingIndex = new Promise(resolve => { ready = resolve; });
  const db = database(() => pendingIndex); let done = false;
  const pending = sessionOptions(db.connection, env).then(options => { done = true; return options; });
  await new Promise(resolve => setImmediate(resolve)); assert.equal(done, false);
  ready(); await pending; assert.equal(done, true);
  await assert.rejects(sessionOptions(database(async () => { throw new Error('fixture failure'); }).connection, env));
  await assert.rejects(sessionOptions(db.connection, {}), /Session secret is required/);
});

test('server does not listen before database and session initialization, and exits on failure', async () => {
  for (const fail of [false, true]) {
    let ready, listened = false, exited = false;
    const gate = new Promise((resolve, reject) => { ready = fail ? () => reject(new Error('private fixture')) : resolve; });
    const app = { set() {}, use() {}, get() {}, listen() { listened = true; } };
    const express = Object.assign(() => app, { json() {}, urlencoded() {}, static() {} });
    const dependencies = { dotenv: { config() {} }, express, path, helmet: () => {}, 'express-session': () => {},
      './server/config/environment': { validateEnvironment: () => ({ port: 3000, trustProxy: false }), ConfigurationError: class extends Error {} },
      './server/config/db': async () => ({}), './server/config/session': () => gate,
      './server/config/passport': { initialize() {}, session() {} }, './server/middleware/csrf': {},
      './server/middleware/identityContext': { createIdentityResolver() { return () => {}; } } };
    vm.runInNewContext(read('server.js'), { __dirname: path.join(__dirname, '..'),
      require(name) { if (name.startsWith('./server/routes/')) return {}; assert.ok(name in dependencies); return dependencies[name]; },
      process: { env: {}, exit(code) { assert.equal(code, 1); exited = true; } }, console: { log() {}, error(message) { assert.ok(!message.includes('private')); } }
    });
    await new Promise(resolve => setImmediate(resolve)); assert.equal(listened, false);
    ready(); await new Promise(resolve => setImmediate(resolve));
    assert.equal(listened, !fail); assert.equal(exited, fail);
  }
});

test('logout persistence failure does not report successful destruction or clear the cookie', () => {
  const routes = new Map();
  const router = { get() {}, put() {}, post(route, ...handlers) { routes.set(route, handlers); } };
  vm.runInNewContext(read('server/routes/authRoutes.js'), { module: { exports: {} }, require(name) {
    if (name === 'express') return { Router: () => router };
    if (name === 'passport') return { authenticate() {} };
    if (name === '../middleware/csrf') return {};
    if (name === '../middleware/authMiddleware') return { ensureAuthenticated() {} };
    if (name === '../middleware/identityContext') return { getIdentityContext() {} };
    if (name === '../controllers/profileController') return {};
    assert.fail(name);
  } });
  const failure = new Error('fixture store failure'); let forwarded;
  routes.get('/logout')[1]({ logout(callback) { callback(); }, session: { destroy(callback) { callback(failure); } } },
    { clearCookie() { assert.fail('must not claim success'); }, json() { assert.fail('must not claim success'); } },
    err => { forwarded = err; });
  assert.equal(forwarded, failure);
});
