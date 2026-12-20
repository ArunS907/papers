// Real installed Passport strategy/session manager; mocked provider and models.
// No app startup, environment loading, database, or network access.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { Passport } = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const SessionStore = require('passport-oauth2/lib/state/session');

function fixture(options = {}) {
  const passport = new Passport(), routes = new Map();
  const calls = { token: 0, profile: 0, lookup: 0, create: 0, rotate: 0, save: 0, destroy: 0 };
  const user = { _id: 'fixture-user', name: 'Fixture', email: 'fixture@example.invalid' };
  function load(file, dependencies) {
    const module = { exports: {} };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), {
      module, exports: module.exports,
      process: { env: { GOOGLE_CLIENT_ID: 'fixture-client', GOOGLE_CLIENT_SECRET: 'fixture-secret' } },
      require(name) { assert.ok(Object.hasOwn(dependencies, name)); return dependencies[name]; }
    }, { filename: file });
    return module.exports;
  }
  load('server/config/passport.js', {
    passport, 'passport-google-oauth20': { Strategy: GoogleStrategy },
    '../models/User': {
      async findOne() { calls.lookup++; if (options.persistenceError) throw new Error('private database detail'); return options.newUser ? null : user; },
      async create() { calls.create++; return user; },
      async findById() { return user; }
    }
  });
  const strategy = passport._strategy('google');
  strategy._oauth2.getOAuthAccessToken = (code, params, callback) => {
    calls.token++;
    if (options.tokenError) return callback(new Error('private token error'));
    callback(null, 'fixture-access', 'fixture-refresh', {});
  };
  strategy.userProfile = (token, callback) => {
    calls.profile++;
    if (options.profileError) return callback(new Error('private profile error'));
    callback(null, { id: 'fixture-google', displayName: 'Fixture', emails: [], photos: [] });
  };
  const router = {};
  for (const method of ['get', 'post', 'put']) router[method] = (url, ...handlers) => routes.set(`${method} ${url}`, handlers);
  load('server/routes/authRoutes.js', { passport, express: { Router: () => router },
    '../middleware/csrf': require('../server/middleware/csrf'),
    '../middleware/authMiddleware': require('../server/middleware/authMiddleware'),
    '../middleware/identityContext': { getIdentityContext() {} },
    '../controllers/profileController': { publicUser: user => ({ name: user.name, email: user.email }), updateProfile() {} } });
  function request(session = {}, query = {}, currentUser) {
    const req = { session, query, body: {}, user: currentUser,
      headers: { host: 'example.invalid' }, connection: { encrypted: true }, url: '/api/auth/google/callback' };
    function attach(target) {
      Object.defineProperties(target, {
        regenerate: { configurable: true, value(callback) { calls.rotate++; req.session = {}; attach(req.session); callback(); } },
        save: { configurable: true, value(callback) { calls.save++; callback(); } },
        destroy: { configurable: true, value(callback) { calls.destroy++; delete req.session; callback(); } }
      });
    }
    if (session) attach(session);
    return req;
  }
  function run(route, req) {
    return new Promise((resolve, reject) => {
      const res = { statusCode: 200, headers: {}, setHeader(key, value) { this.headers[key] = value; },
        redirect(location) { this.statusCode = 302; this.headers.Location = location; resolve(this); },
        end() { resolve(this); }, clearCookie(name) { this.clearedCookie = name; },
        json(body) { this.body = body; resolve(this); } };
      const handlers = routes.get(route); let index = 0;
      function next(error) {
        while (index < handlers.length) {
          const handler = handlers[index++];
          if (!!error !== (handler.length === 4)) continue;
          try { return error ? handler(error, req, res, next) : handler(req, res, next); }
          catch (err) { return next(err); }
        }
        reject(error || new Error('Route did not respond'));
      }
      passport.initialize()(req, res, next);
    });
  }
  async function start(session = {}, query = {}) {
    const req = request(session, query); const res = await run('get /google', req);
    return { req, res, state: new URL(res.headers.Location).searchParams.get('state') };
  }
  return { calls, strategy, request, run, start, user };
}

test('initiation uses built-in SessionStore, generates state, stores it in session, and preserves scope/callback', async () => {
  const f = fixture(); const a = await f.start({}, { state: 'caller-value' }), b = await f.start();
  assert.ok(f.strategy._stateStore instanceof SessionStore);
  assert.equal(typeof a.state, 'string'); assert.ok(a.state.length > 0);
  assert.notEqual(a.state, 'caller-value'); assert.notEqual(a.state, b.state);
  assert.equal(a.req.session[f.strategy._key].state, a.state);
  const url = new URL(a.res.headers.Location);
  assert.deepEqual(url.searchParams.get('scope').split(' '), ['profile', 'email']);
  assert.equal(url.searchParams.get('redirect_uri'), 'https://example.invalid/api/auth/google/callback');
  assert.equal(f.calls.token, 0);
});

test('valid state succeeds, is consumed, serializes user, rotates session, and redirects to dashboard', async () => {
  const f = fixture({ newUser: true }); const a = await f.start();
  const oldSession = a.req.session;
  oldSession.csrfToken = 'a'.repeat(64);
  const req = f.request(oldSession, { code: 'fixture-code', state: a.state });
  const res = await f.run('get /google/callback', req);
  assert.equal(res.headers.Location, '/dashboard.html'); assert.equal(req.user, f.user);
  assert.equal(oldSession[f.strategy._key], undefined);
  assert.notEqual(req.session, oldSession); assert.equal(req.session.passport.user, f.user._id);
  assert.equal(req.session.csrfToken, undefined);
  assert.deepEqual(f.calls, { token: 1, profile: 1, lookup: 1, create: 1, rotate: 1, save: 1, destroy: 0 });
});

for (const [name, value] of [['missing', undefined], ['incorrect', 'wrong'], ['empty', ''],
  ['array', ['wrong']], ['object', { state: 'wrong' }], ['number', 123], ['null', null]]) {
  test(`${name} state rejects before exchange/profile/persistence and preserves existing user`, async () => {
    const f = fixture(); const a = await f.start(); const current = { _id: 'existing-user' };
    const req = f.request(a.req.session, { code: 'fixture-code', state: value }, current);
    const res = await f.run('get /google/callback', req);
    assert.equal(res.headers.Location, '/?error=auth_failed'); assert.equal(res.statusCode, 302);
    assert.equal(req.user, current);
    for (const count of Object.values(f.calls)) assert.equal(count, 0);
    assert.equal(a.req.session[f.strategy._key], undefined);
  });
}

test('state from a different session is rejected before exchange', async () => {
  const f = fixture(); const a = await f.start(), b = await f.start();
  const req = f.request(b.req.session, { code: 'fixture-code', state: a.state });
  assert.equal((await f.run('get /google/callback', req)).headers.Location, '/?error=auth_failed');
  assert.equal(req.isAuthenticated(), false); assert.equal(f.calls.token, 0); assert.equal(f.calls.lookup, 0);
});

test('replayed state is rejected after successful login without replacing authenticated user', async () => {
  const f = fixture(); const a = await f.start();
  const req = f.request(a.req.session, { code: 'fixture-code', state: a.state });
  await f.run('get /google/callback', req);
  const before = { ...f.calls };
  assert.equal((await f.run('get /google/callback', req)).headers.Location, '/?error=auth_failed');
  assert.deepEqual(f.calls, before); assert.equal(req.user, f.user);
});

test('callback without session uses generic route-scoped error handling', async () => {
  const f = fixture(); const req = f.request(undefined, { code: 'fixture-code', state: 'fixture-state' });
  delete req.session;
  assert.equal((await f.run('get /google/callback', req)).headers.Location, '/?error=auth_failed');
  assert.equal(req.isAuthenticated(), false); assert.equal(f.calls.token, 0);
});

for (const query of [{}, { state: 'fixture-state' }, { code: ['fixture-code'] },
  { error: 'access_denied', error_description: 'private provider detail' },
  { code: 'fixture-code', error: 'server_error', error_description: 'private provider detail' }]) {
  test(`invalid/provider-error callback returns only generic redirect (${JSON.stringify(Object.keys(query))})`, async () => {
    const f = fixture(); const req = f.request({}, query);
    const res = await f.run('get /google/callback', req);
    assert.equal(res.headers.Location, '/?error=auth_failed'); assert.equal(req.isAuthenticated(), false);
    assert.equal(f.calls.token, 0); assert.equal(f.calls.profile, 0); assert.equal(f.calls.lookup, 0);
  });
}

for (const error of ['tokenError', 'profileError', 'persistenceError']) {
  test(`${error} never exposes internal detail or authenticates`, async () => {
    const f = fixture({ [error]: true }); const a = await f.start();
    const req = f.request(a.req.session, { code: 'fixture-code', state: a.state });
    const res = await f.run('get /google/callback', req);
    assert.equal(res.headers.Location, '/?error=auth_failed'); assert.equal(req.isAuthenticated(), false);
    assert.equal(f.calls.rotate, 0); assert.equal(f.calls.create, 0);
  });
}

test('logout still clears user, destroys session, clears cookie and returns existing message', async () => {
  const f = fixture(); const a = await f.start(); const req = f.request(a.req.session, { code: 'fixture-code', state: a.state });
  await f.run('get /google/callback', req);
  const res = await f.run('post /logout', req);
  assert.equal(req.isAuthenticated(), false); assert.equal(req.session, undefined);
  assert.equal(f.calls.destroy, 1); assert.equal(res.clearedCookie, 'connect.sid');
  assert.equal(res.body.message, 'Logged out successfully');
});


test('subsequent Google login preserves an edited display name and bio', async () => {
  const f = fixture();
  f.user.name = 'My chosen research name';
  f.user.bio = 'My saved bio';
  const a = await f.start();
  const req = f.request(a.req.session, { code: 'fixture-code', state: a.state });
  assert.equal((await f.run('get /google/callback', req)).headers.Location, '/dashboard.html');
  assert.equal(req.user.name, 'My chosen research name');
  assert.equal(req.user.bio, 'My saved bio');
  assert.equal(f.calls.create, 0);
});
