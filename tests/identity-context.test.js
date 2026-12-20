const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Types } = require('mongoose');
const {
  resolvePassportIdentity,
  requireResearchIdentity,
  getIdentityContext,
  getResearchSubjectId
} = require('../server/middleware/identityContext');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

function resolve(overrides = {}) {
  const subjectId = new Types.ObjectId('aaaaaaaaaaaaaaaaaaaaaaaa');
  const req = { user: { _id: subjectId }, isAuthenticated: () => true, ...overrides };
  let nextCalls = 0;
  resolvePassportIdentity(req, {}, () => { nextCalls++; });
  return { req, subjectId, nextCalls };
}

function response() {
  return { code: 200, status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; } };
}

test('authenticated Passport user produces a frozen normalized identity with the same ObjectId', () => {
  const { req, subjectId, nextCalls } = resolve();
  const identity = getIdentityContext(req);
  assert.equal(nextCalls, 1);
  assert.deepEqual(identity, { provider: 'passport', subjectId });
  assert.equal(identity.subjectId, subjectId);
  assert.equal(Object.isFrozen(identity), true);
  assert.equal(getResearchSubjectId(req), subjectId);
});

test('anonymous and invalid Passport subjects produce no identity and protected access fails closed', () => {
  for (const overrides of [
    { isAuthenticated: () => false }, { user: undefined }, { user: {} },
    { user: { _id: 'not-an-object-id' } }, { isAuthenticated: undefined }
  ]) {
    const { req } = resolve(overrides);
    assert.equal(getIdentityContext(req), undefined);
    assert.throws(() => getResearchSubjectId(req), /identity context/);
    const res = response(); let reached = false;
    requireResearchIdentity(req, res, () => { reached = true; });
    assert.equal(reached, false); assert.equal(res.code, 401);
    assert.deepEqual(res.body, { error: 'You must be logged in to do that.' });
  }
});

test('client identity fields cannot select or override the server-created subject', () => {
  const other = 'bbbbbbbbbbbbbbbbbbbbbbbb';
  const { req, subjectId } = resolve({
    body: { userId: other, ownerId: other, identity: { subjectId: other } },
    query: { userId: other, ownerId: other },
    headers: { 'x-user-id': other, 'x-owner-id': other, 'x-identity-provider': 'development' },
    identityContext: { provider: 'development', subjectId: other }
  });
  assert.equal(getIdentityContext(req).subjectId, subjectId);
  assert.equal(getIdentityContext(req).provider, 'passport');
});

test('research identity resolves after Passport and before CSRF and API routes', () => {
  const source = read('server.js');
  const passport = source.indexOf('app.use(passport.session())');
  const identity = source.indexOf('app.use(createIdentityResolver(configuration))');
  const csrf = source.indexOf("app.use('/api', csrfProtection)");
  assert.ok(passport < identity && identity < csrf);
  for (const route of ['papers', 'reminders', 'categories']) {
    assert.ok(identity < source.indexOf(`app.use('/api/${route}',`));
  }
});

test('research routes require normalized identity after authentication', () => {
  for (const file of ['paperRoutes.js', 'categoryRoutes.js', 'reminderRoutes.js']) {
    const source = read(`server/routes/${file}`);
    assert.match(source, /router\.use\(ensureResearchAuthenticated, requireResearchIdentity\)/);
  }
});

test('owner-scoped controllers use the identity boundary and retain no req.user ownership reads', () => {
  for (const file of ['paperController.js', 'categoryController.js', 'reminderController.js']) {
    const source = read(`server/controllers/${file}`);
    assert.match(source, /getResearchSubjectId\(req\)/);
    assert.doesNotMatch(source, /req\.user\._id/);
  }
});
