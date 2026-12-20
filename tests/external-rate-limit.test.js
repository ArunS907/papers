const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { Types } = require('mongoose');
const { createRateLimiter, searchRateLimit, doiRateLimit } = require('../server/middleware/externalRateLimit');
const { ensureAuthenticated, ensureResearchAuthenticated } = require('../server/middleware/authMiddleware');
const { csrfProtection } = require('../server/middleware/csrf');
const { resolvePassportIdentity, requireResearchIdentity } = require('../server/middleware/identityContext');
const userA = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const userB = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const contract = { code: 'RATE_LIMITED', error: 'Too many requests. Please try again later.' };
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
function request(overrides = {}) {
  const req = { user: { _id: userA }, session: {}, isAuthenticated: () => true, ...overrides };
  resolvePassportIdentity(req, {}, () => {});
  return req;
}
function invoke(limiter, req = request(), downstream = () => {}) {
  const res = { statusCode: 200, headers: {},
    status(code) { this.statusCode = code; return this; },
    set(key, value) { this.headers[key] = value; return this; },
    json(body) { this.body = body; return this; } };
  let calls = 0;
  limiter(req, res, () => { calls++; downstream(req, res); });
  return { res, calls };
}

test('quota, exact rejection, rounded Retry-After, privacy, and exact window expiry', () => {
  let time = 0;
  const limiter = createRateLimiter({ limit: 2, now: () => time });
  assert.equal(invoke(limiter).calls, 1);
  assert.equal(invoke(limiter).calls, 1);
  time = 1201;
  const blocked = invoke(limiter, request(), () => assert.fail('no controller/provider/database call'));
  assert.equal(blocked.calls, 0);
  assert.equal(blocked.res.statusCode, 429);
  assert.deepEqual(blocked.res.body, contract);
  assert.deepEqual(blocked.res.headers, { 'Retry-After': '59' });
  assert.ok(!JSON.stringify(blocked.res).includes(userA));
  time = 59999;
  assert.equal(invoke(limiter).res.headers['Retry-After'], '1');
  time = 60000;
  assert.equal(invoke(limiter).calls, 1);
});

test('users are independent; client input and identity representation cannot reset quota', () => {
  const limiter = createRateLimiter({ limit: 1 });
  assert.equal(invoke(limiter).calls, 1);
  assert.equal(invoke(limiter, request({ user: { _id: userB } })).calls, 1);
  for (const id of [userA.toUpperCase(), new Types.ObjectId(userA)]) {
    assert.equal(invoke(limiter, request({ user: { _id: id }, query: { userId: userB },
      body: { userId: userB }, headers: { 'x-forwarded-for': 'other', 'x-user-id': userB } })).res.statusCode, 429);
  }
});

test('production search and DOI quotas are separate and enforce 30 and 10 respectively', () => {
  for (let i = 0; i < 30; i++) assert.equal(invoke(searchRateLimit).calls, 1);
  assert.equal(invoke(searchRateLimit).res.statusCode, 429);
  for (let i = 0; i < 10; i++) assert.equal(invoke(doiRateLimit).calls, 1);
  assert.equal(invoke(doiRateLimit).res.statusCode, 429);
});

test('unauthenticated and malformed identities never allocate or consume quota', () => {
  const limiter = createRateLimiter({ limit: 1, maxEntries: 1 });
  const invalid = [
    { isAuthenticated: () => false }, { isAuthenticated: undefined },
    { user: undefined }, { user: {} }, { session: undefined }, { session: [] }, { session: 'bad' },
    ...[null, '', 42, {}, [], 'undefined', 'x'.repeat(10000)].map(_id => ({ user: { _id } }))
  ];
  for (const overrides of invalid) {
    const result = invoke(limiter, request(overrides));
    assert.equal(result.calls, 0);
    assert.equal(result.res.statusCode, 401);
    assert.deepEqual(result.res.body, { error: 'You must be logged in to do that.' });
  }
  assert.equal(invoke(limiter).calls, 1);
});

test('identity is not read until authentication succeeds', () => {
  const req = request({ isAuthenticated: () => false });
  Object.defineProperty(req, 'user', { get() { assert.fail('identity read before authentication'); } });
  assert.equal(invoke(createRateLimiter({ limit: 1 }), req).res.statusCode, 401);
});

test('bounded state rejects new identities without evicting active quotas; expired entries are reclaimed', () => {
  let time = 0;
  const limiter = createRateLimiter({ limit: 1, maxEntries: 1, windowMs: 2000, now: () => time });
  assert.equal(invoke(limiter).calls, 1);
  const other = request({ user: { _id: userB } });
  assert.equal(invoke(limiter, other).res.headers['Retry-After'], '2');
  assert.equal(invoke(limiter).res.statusCode, 429);
  time = 2000;
  assert.equal(invoke(limiter, other).calls, 1);
  time = 4000;
  assert.equal(invoke(limiter).calls, 1);
});

test('successful and upstream-error responses pass through unchanged below quota', () => {
  const limiter = createRateLimiter({ limit: 3 });
  for (const [status, body] of [[200, [{ title: 'Paper' }]],
    [502, { error: "Couldn't reach the academic database. Please try again." }],
    [503, { success: false, status: 'unavailable', error: 'Try later' }]]) {
    const result = invoke(limiter, request(), (req, res) => res.status(status).json(body));
    assert.equal(result.res.statusCode, status);
    assert.deepEqual(result.res.body, body);
    assert.deepEqual(result.res.headers, {});
  }
});

test('actual route registrations enforce authentication then route-specific limiter then controller', () => {
  const registrations = [];
  const router = {};
  for (const method of ['use', 'get', 'post', 'put', 'patch', 'delete']) {
    router[method] = (...args) => registrations.push({ method, args });
  }
  let downstream = 0;
  const controller = new Proxy({}, { get: () => () => { downstream++; } });
  const search = createRateLimiter({ limit: 1 });
  const doi = createRateLimiter({ limit: 1 });
  const dependencies = {
    express: { Router: () => router },
    '../middleware/authMiddleware': { ensureResearchAuthenticated },
    '../middleware/identityContext': { requireResearchIdentity },
    '../middleware/externalRateLimit': { searchRateLimit: search, doiRateLimit: doi },
    '../controllers/paperController': controller,
    '../controllers/paperVerificationController': { verifyDoi: controller.verifyDoi }
  };
  vm.runInNewContext(read('server/routes/paperRoutes.js'), {
    module: { exports: {} }, require(name) {
      assert.ok(Object.hasOwn(dependencies, name)); return dependencies[name];
    }
  });
  assert.deepEqual(registrations[0].args, [ensureResearchAuthenticated, requireResearchIdentity]);
  for (const [method, route, limiter] of [['get', '/search', search], ['post', '/verify-doi', doi]]) {
    const handlers = registrations.find(entry => entry.method === method && entry.args[0] === route).args.slice(1);
    assert.equal(handlers.length, 2);
    assert.equal(handlers[0], limiter);
    const chain = (req, res) => ensureResearchAuthenticated(req, res, () => requireResearchIdentity(req, res, () => handlers[0](req, res, () => handlers[1](req, res))));
    assert.equal(invoke(chain, request({ isAuthenticated: () => false })).res.statusCode, 401);
    const before = downstream;
    invoke(chain);
    assert.equal(downstream, before + 1);
    assert.equal(invoke(chain).res.statusCode, 429);
    assert.equal(downstream, before + 1);
  }
  for (const entry of registrations.filter(entry => entry.method !== 'use' && !['/search', '/verify-doi'].includes(entry.args[0]))) {
    assert.equal(entry.args.length, 2, 'other routes have only their controller');
  }
});

test('existing global CSRF order rejects invalid POST before limiter consumes allowance', () => {
  const source = read('server.js');
  assert.ok(source.indexOf("app.use('/api', csrfProtection)") < source.indexOf("app.use('/api/papers',"));
  assert.ok(source.indexOf('app.use(passport.session())') < source.indexOf("app.use('/api', csrfProtection)"));
  const limiter = createRateLimiter({ limit: 1 });
  const chain = (req, res, next) => csrfProtection(req, res, () => ensureAuthenticated(req, res, () => limiter(req, res, next)));
  const req = request({ method: 'POST', headers: {}, session: { csrfToken: 'a'.repeat(64) } });
  assert.equal(invoke(chain, req).res.statusCode, 403);
  req.headers['x-csrf-token'] = 'a'.repeat(64);
  assert.equal(invoke(chain, req).calls, 1);
  assert.equal(invoke(chain, req).res.statusCode, 429);
});

test('real search and verification controllers preserve success/errors; blocked calls never reach providers or models', async () => {
  let providerCalls = 0;
  let failing = false;
  const metadata = { title: 'Offline fixture', doi: '10.1234/fixture' };
  class CrossrefError extends Error {
    constructor() { super('Temporary failure'); this.httpStatus = 503; this.status = 'unavailable'; }
  }
  const noDatabase = new Proxy({}, { get() { assert.fail('database operation'); } });
  const dependencies = {
    '../middleware/externalRateLimit': { newDoiRateLimit() { assert.fail('not used by search'); } },
    '../middleware/identityContext': { getResearchSubjectId: req => req.user._id },
    '../models/Paper': noDatabase, '../models/UserPaper': noDatabase,
    '../services/academic/paperIdentity': {},
    '../services/academic/doi': { InvalidDoiError: class extends Error {} },
    '../services/academic/metadataComparison': { InvalidManualMetadataError: class extends Error {} },
    '../services/academic/academicSearchService': { async searchAcademicPapers() {
      providerCalls++; if (failing) throw new Error('fixture'); return [metadata];
    } },
    '../services/academic/crossrefService': { CrossrefError, async lookupCrossrefDoi() {
      providerCalls++; if (failing) throw new CrossrefError(); return metadata;
    } }
  };
  function load(file) {
    const module = { exports: {} };
    vm.runInNewContext(read(file), { module, exports: module.exports, console: { error() {} },
      require(name) { assert.ok(Object.hasOwn(dependencies, name)); return dependencies[name]; } });
    return module.exports;
  }
  const search = load('server/controllers/paperController.js').searchPapers;
  const verify = load('server/controllers/paperVerificationController.js').verifyDoi;
  for (const [controller, expectedSuccess, status, expectedError] of [
    [search, [metadata], 502, { error: "Couldn't reach the academic database. Please try again." }],
    [verify, { success: true, status: 'resolved', metadata }, 503,
      { success: false, status: 'unavailable', error: 'Temporary failure' }]
  ]) {
    const limiter = createRateLimiter({ limit: 2 });
    const req = request({ query: { q: 'fixture' }, body: { doi: metadata.doi }, is: () => true });
    const send = async () => {
      let pending;
      const result = invoke(limiter, req, (req, res) => { pending = controller(req, res); });
      await pending;
      return result.res;
    };
    failing = false;
    const success = await send();
    assert.equal(success.statusCode, 200);
    assert.deepEqual(JSON.parse(JSON.stringify(success.body)), expectedSuccess);
    failing = true;
    const error = await send();
    assert.equal(error.statusCode, status);
    assert.deepEqual(JSON.parse(JSON.stringify(error.body)), expectedError);
    const before = providerCalls;
    assert.deepEqual((await send()).body, contract);
    assert.equal(providerCalls, before);
  }
  assert.equal(providerCalls, 4);
});

test('production first-claim limiter permits ten requests and is independent of verification/search', () => {
  const { newDoiRateLimit } = require('../server/middleware/externalRateLimit');
  for (let i = 0; i < 10; i++) assert.equal(invoke(newDoiRateLimit).calls, 1);
  assert.equal(invoke(newDoiRateLimit).res.statusCode, 429);
  assert.equal(invoke(newDoiRateLimit, request({ user: { _id: userB } })).calls, 1);
});
