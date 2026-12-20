const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { Types } = require('mongoose');
const { validateEnvironment, ConfigurationError } = require('../server/config/environment');
const { createIdentityResolver, getIdentityContext, requireResearchIdentity } = require('../server/middleware/identityContext');
const { ensureAuthenticated, ensureResearchAuthenticated } = require('../server/middleware/authMiddleware');
const { csrfToken, csrfProtection } = require('../server/middleware/csrf');
const { createRateLimiter } = require('../server/middleware/externalRateLimit');

const subject = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const common = { MONGODB_URI: 'mongodb://example.invalid/papers-development', SESSION_SECRET: 'offline-secret' };
const development = { ...common, IDENTITY_PROVIDER: 'development', DEVELOPMENT_IDENTITY_USER_ID: subject, NODE_ENV: 'development' };
const passport = { ...common, IDENTITY_PROVIDER: 'passport', GOOGLE_CLIENT_ID: 'offline-client', GOOGLE_CLIENT_SECRET: 'offline-client-secret' };

function response() {
  return { code: 200, headers: {}, status(code) { this.code = code; return this; },
    set(key, value) { this.headers[key] = value; return this; },
    json(body) { this.body = body; return this; } };
}

function developmentRequest(overrides = {}) {
  const config = validateEnvironment(development);
  const req = { session: { save(callback) { callback(); } }, headers: {}, method: 'GET', ...overrides };
  createIdentityResolver(config)(req, {}, () => {});
  return req;
}

test('configuration explicitly selects passport or development without fallback', () => {
  assert.equal(validateEnvironment(passport).identityProvider, 'passport');
  for (const value of [undefined, '', 'google', 'Development', ' development ']) {
    const env = { ...common, IDENTITY_PROVIDER: value };
    assert.throws(() => validateEnvironment(env), ConfigurationError);
  }
});

test('development provider accepts only explicit development or test mode', () => {
  for (const NODE_ENV of ['development', 'test']) {
    const result = validateEnvironment({ ...development, NODE_ENV });
    assert.equal(result.identityProvider, 'development');
    assert.equal(result.developmentIdentityUserId, subject);
  }
  for (const NODE_ENV of [undefined, '', 'production', 'staging', 'preview']) {
    assert.throws(() => validateEnvironment({ ...development, NODE_ENV }), /NODE_ENV/);
  }
});

test('development identity requires one valid configured ObjectId and no Google credentials', () => {
  const result = validateEnvironment(development);
  assert.equal(result.developmentIdentityUserId, subject);
  for (const DEVELOPMENT_IDENTITY_USER_ID of [undefined, '', 'not-an-id', 'a'.repeat(23), 'g'.repeat(24)]) {
    assert.throws(() => validateEnvironment({ ...development, DEVELOPMENT_IDENTITY_USER_ID }), /DEVELOPMENT_IDENTITY_USER_ID/);
  }
  assert.throws(() => validateEnvironment({ ...passport, GOOGLE_CLIENT_ID: undefined }), /GOOGLE_CLIENT_ID/);
  assert.throws(() => validateEnvironment({ ...passport, GOOGLE_CLIENT_SECRET: undefined }), /GOOGLE_CLIENT_SECRET/);
  assert.throws(() => validateEnvironment({ ...development, GOOGLE_CLIENT_ID: 'contradictory' }), /Google OAuth credentials/);
  assert.throws(() => validateEnvironment({ ...passport, DEVELOPMENT_IDENTITY_USER_ID: subject }), /DEVELOPMENT_IDENTITY_USER_ID/);
});

test('every enforced hosted marker disables development identity even when blank or misleading', () => {
  const markers = ['RENDER', 'VERCEL', 'VERCEL_ENV', 'NETLIFY', 'DEPLOY_PRIME_URL',
    'AWS_LAMBDA_FUNCTION_NAME', 'AWS_EXECUTION_ENV', 'K_SERVICE', 'DYNO',
    'RAILWAY_ENVIRONMENT', 'FLY_APP_NAME', 'WEBSITE_INSTANCE_ID'];
  for (const marker of markers) {
    assert.throws(() => validateEnvironment({ ...development, [marker]: '' }), error => {
      assert.match(error.message, /hosted environment markers/);
      assert.ok(error.message.includes(marker));
      assert.ok(!error.message.includes(subject));
      return true;
    });
  }
});

test('development resolver constructs one immutable ObjectId identity across requests', () => {
  const resolver = createIdentityResolver(validateEnvironment(development));
  const requests = [{}, {}];
  for (const req of requests) resolver(req, {}, () => {});
  const first = getIdentityContext(requests[0]), second = getIdentityContext(requests[1]);
  assert.equal(first.provider, 'development');
  assert.ok(first.subjectId instanceof Types.ObjectId);
  assert.equal(first.subjectId.toHexString(), subject);
  assert.equal(first.subjectId, second.subjectId);
  assert.equal(Object.isFrozen(first), true);
});

test('client data cannot select provider or override configured development identity', () => {
  const other = 'bbbbbbbbbbbbbbbbbbbbbbbb';
  const req = developmentRequest({ body: { ownerId: other, IDENTITY_PROVIDER: 'passport' },
    query: { userId: other }, headers: { 'x-user-id': other, 'x-identity-provider': 'passport' },
    cookies: { ownerId: other } });
  assert.equal(getIdentityContext(req).provider, 'development');
  assert.equal(getIdentityContext(req).subjectId.toHexString(), subject);
});

test('development identity accesses research middleware without Passport but account authentication stays closed', () => {
  const req = developmentRequest(); const research = response(); let reached = 0;
  ensureResearchAuthenticated(req, research, () => requireResearchIdentity(req, research, () => { reached++; }));
  assert.equal(reached, 1);
  const account = response(); ensureAuthenticated(req, account, () => assert.fail('not a Passport account'));
  assert.equal(account.code, 401);
});

test('missing identity cannot access research routes and no default is generated', () => {
  assert.throws(() => createIdentityResolver({ identityProvider: 'development' }), /configuration/);
  const req = {}; const res = response(); let reached = false;
  ensureResearchAuthenticated(req, res, () => { reached = true; });
  assert.equal(reached, false); assert.equal(res.code, 401);
});

test('development research mutations retain session-bound CSRF protection', () => {
  const req = developmentRequest({ method: 'POST', session: { save(callback) { callback(); } } });
  const issued = response(); csrfToken(req, issued);
  assert.match(issued.body.csrfToken, /^[a-f0-9]{64}$/);
  const denied = response(); let reached = false;
  csrfProtection(req, denied, () => { reached = true; });
  assert.equal(reached, false); assert.equal(denied.code, 403);
  req.headers['x-csrf-token'] = issued.body.csrfToken;
  csrfProtection(req, response(), () => { reached = true; });
  assert.equal(reached, true);
});

test('development subject owns an independent external-provider rate-limit bucket', () => {
  const limiter = createRateLimiter({ limit: 1 });
  const req = developmentRequest();
  const first = response(); let calls = 0;
  limiter(req, first, () => { calls++; });
  assert.equal(calls, 1);
  const second = response(); limiter(req, second, () => { calls++; });
  assert.equal(second.code, 429); assert.equal(calls, 1);
});

test('development /me supports frontend guards without authenticating account endpoints', () => {
  const source = fs.readFileSync(path.join(__dirname, '../server/routes/authRoutes.js'), 'utf8');
  const routes = new Map();
  const router = { get(url, ...handlers) { routes.set(`get ${url}`, handlers); },
    put(url, ...handlers) { routes.set(`put ${url}`, handlers); },
    post(url, ...handlers) { routes.set(`post ${url}`, handlers); } };
  vm.runInNewContext(source, { module: { exports: {} }, process: { env: { IDENTITY_PROVIDER: 'development' } },
    require(name) {
      const deps = { express: { Router: () => router }, '../middleware/csrf': { csrfToken() {} },
        '../middleware/authMiddleware': { ensureAuthenticated },
        '../middleware/identityContext': { getIdentityContext: () => ({ provider: 'development', subjectId: new Types.ObjectId(subject) }) },
        '../controllers/profileController': { publicUser() {}, updateProfile() {} } };
      assert.ok(Object.hasOwn(deps, name), `unexpected dependency ${name}`); return deps[name];
    }
  });
  const res = response(); routes.get('get /me')[0]({ isAuthenticated: () => false }, res);
  assert.equal(res.body.isAuthenticated, true);
  assert.equal(res.body.accountAuthenticated, false);
  assert.equal(res.body.identityProvider, 'development');
  assert.equal(JSON.stringify(res.body).includes(subject), false);
  assert.equal(routes.get('put /profile')[0], ensureAuthenticated);
  assert.equal(routes.get('post /logout')[0], ensureAuthenticated);
});
