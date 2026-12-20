const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { csrfProtection } = require('../server/middleware/csrf');
const { ensureAuthenticated } = require('../server/middleware/authMiddleware');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));

function fixture({ missing = false, fail = false } = {}) {
  const calls = [], routes = new Map();
  const user = { _id: 'user-a', googleId: 'private-google', name: 'Original', email: 'reader@example.invalid', profileImage: 'https://example.invalid/photo', bio: '' };
  const controllerModule = { exports: {} };
  vm.runInNewContext(read('server/controllers/profileController.js'), {
    module: controllerModule,
    require(name) {
      assert.equal(name, '../models/User');
      return { async findByIdAndUpdate(id, update, options) {
        calls.push(plain({ id, update, options }));
        if (fail) throw new Error('private database/host detail');
        return missing ? null : { ...user, ...update.$set };
      } };
    }
  });
  const router = {};
  for (const method of ['get', 'put', 'post']) router[method] = (url, ...handlers) => routes.set(method + ' ' + url, handlers);
  vm.runInNewContext(read('server/routes/authRoutes.js'), {
    module: { exports: {} }, require(name) {
      return ({ express: { Router: () => router }, passport: { authenticate() {} },
        '../middleware/csrf': {}, '../middleware/authMiddleware': { ensureAuthenticated },
        '../middleware/identityContext': { getIdentityContext() {} },
        '../controllers/profileController': controllerModule.exports })[name];
    }
  });
  async function send(body, options = {}) {
    const req = { method: 'PUT', user, body, query: { userId: 'user-b' }, params: { id: 'user-b' },
      isAuthenticated: () => options.auth !== false, headers: { 'x-csrf-token': options.csrf === false ? '' : 'a'.repeat(64) }, session: { csrfToken: 'a'.repeat(64) } };
    const res = { code: 200, headers: {}, status(code) { this.code = code; return this; }, set(key, value) { this.headers[key] = value; }, json(value) { this.body = plain(value); } };
    let allowed = false;
    csrfProtection(req, res, () => { allowed = true; });
    if (allowed) {
      const [authenticate, update] = routes.get('put /profile');
      let authenticated = false;
      authenticate(req, res, () => { authenticated = true; });
      if (authenticated) await update(req, res);
    }
    return res;
  }
  return { calls, user, send, controller: controllerModule.exports, routes };
}

test('profile saves normalized display name and bio for Passport user only, returning public fields', async () => {
  const f = fixture();
  const res = await f.send({ name: '  Ada Lovelace  ', bio: '  Research & computation  ' });
  assert.equal(res.code, 200);
  assert.deepEqual(f.calls, [{ id: 'user-a', update: { $set: { name: 'Ada Lovelace', bio: 'Research & computation' } }, options: { new: true, runValidators: true } }]);
  assert.deepEqual(res.body, { user: { name: 'Ada Lovelace', email: f.user.email, profileImage: f.user.profileImage, bio: 'Research & computation' } });
  assert.equal(res.headers['Cache-Control'], 'no-store');
  assert.equal(res.body.user._id, undefined);
  assert.equal(res.body.user.googleId, undefined);
});

test('bio is optional data and can be explicitly cleared', async () => {
  const f = fixture();
  assert.equal((await f.send({ name: 'Reader', bio: '  ' })).body.user.bio, '');
});

for (const body of [null, [], {}, { name: '', bio: '' }, { name: '  ', bio: '' }, { name: 4, bio: '' },
  { name: 'x'.repeat(81), bio: '' }, { name: 'Reader', bio: 'x'.repeat(201) }, { name: 'Reader', bio: {} },
  { name: 'Reader', bio: '<b>HTML</b>' }, { name: '<img src=x>', bio: '' }]) {
  test('invalid profile input is rejected before any write: ' + JSON.stringify(body), async () => {
    const f = fixture(); assert.equal((await f.send(body)).code, 400); assert.equal(f.calls.length, 0);
  });
}
for (const key of ['email', 'profileImage', 'googleId', '_id', 'userId', 'role', '$set', '__proto__']) {
  test('profile rejects unexpected/protected field ' + key, async () => {
    const f = fixture();
    const body = JSON.parse('{"name":"Reader","bio":"","' + key + '":"other-user"}');
    assert.equal((await f.send(body)).code, 400); assert.equal(f.calls.length, 0);
  });
}

test('profile authentication and CSRF reject requests before persistence', async () => {
  const f = fixture();
  assert.equal((await f.send({ name: 'Reader', bio: '' }, { auth: false })).code, 401);
  assert.equal((await f.send({ name: 'Reader', bio: '' }, { csrf: false })).code, 403);
  assert.equal(f.calls.length, 0);
  assert.equal(f.routes.get('put /profile')[0], ensureAuthenticated);
});

test('profile errors stay generic and do not expose persistence details', async () => {
  assert.equal((await fixture({ missing: true }).send({ name: 'Reader', bio: '' })).code, 404);
  const res = await fixture({ fail: true }).send({ name: 'Reader', bio: '' });
  assert.equal(res.code, 500); assert.ok(!JSON.stringify(res.body).includes('private'));
});

test('optional bio schema is bounded without adding identity fields or counters', async () => {
  const User = require('../server/models/User');
  const user = new User({ googleId: 'fixture', name: 'Reader', email: 'reader@example.invalid' });
  await user.validate();
  assert.equal(user.bio, undefined);
  user.bio = 'x'.repeat(201);
  await assert.rejects(user.validate(), /bio/);
});
