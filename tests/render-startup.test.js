const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { Readable } = require('node:stream');
const { ServerResponse } = require('node:http');
const express = require('express');
const session = require('express-session');
const { originalURL } = require('passport-oauth2/lib/utils');
const { validateEnvironment, ConfigurationError } = require('../server/config/environment');
const fixture = { MONGODB_URI: 'mongodb://example.invalid/fixture', SESSION_SECRET: 'offline-fixture-secret',
  IDENTITY_PROVIDER: 'passport', GOOGLE_CLIENT_ID: 'offline-client', GOOGLE_CLIENT_SECRET: 'offline-client-secret' };
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

for (const key of Object.keys(fixture)) test(`missing/blank ${key} fails without echoing any values`, () => {
  for (const value of [undefined, '', '   ']) {
    assert.throws(() => validateEnvironment({ ...fixture, [key]: value }), err => {
      assert.ok(err instanceof ConfigurationError); assert.ok(err.message.includes(key));
      for (const secret of Object.values(fixture)) assert.ok(!err.message.includes(secret));
      return true;
    });
  }
});
test('validates port, MongoDB scheme and Render production mode', () => {
  assert.deepEqual(validateEnvironment(fixture), { port: 3000, trustProxy: false, identityProvider: 'passport', developmentIdentityUserId: undefined });
  assert.deepEqual(validateEnvironment({ ...fixture, NODE_ENV: 'production', RENDER: 'true', PORT: '10000' }),
    { port: 10000, trustProxy: 1, identityProvider: 'passport', developmentIdentityUserId: undefined });
  for (const PORT of ['', '0', '65536', '1.5', 'pipe', '-1']) assert.throws(() => validateEnvironment({ ...fixture, PORT }), ConfigurationError);
  assert.throws(() => validateEnvironment({ ...fixture, MONGODB_URI: 'https://private.invalid' }), { message: 'Invalid MONGODB_URI configuration' });
  assert.throws(() => validateEnvironment({ ...fixture, RENDER: 'true' }), /NODE_ENV/);
});

async function probe(env, forwarded) {
  const module = { exports: {} };
  // Use the real cookie configuration with an explicit offline store substitute.
  vm.runInNewContext(read('server/config/session.js'), { module, process: { env }, require(name) {
    assert.equal(name, 'connect-mongo'); return { MongoStore: { create() { const store = new session.MemoryStore(); store.collectionP = Promise.resolve(); return store; } } };
  } });
  const options = await module.exports({ getClient() {}, name: 'fixture' }, env);
  const app = express(); app.set('trust proxy', validateEnvironment(env).trustProxy);
  app.use(session(options));
  app.get('/probe', (req, res) => {
    req.session.fixture = true;
    res.json({ secure: req.secure, callback: new URL('/api/auth/google/callback', originalURL(req)).href });
  });
  return new Promise((resolve, reject) => {
    const req = Readable.from([]); req.method = 'GET'; req.url = '/probe';
    req.headers = { host: 'fixture.example', ...(forwarded ? { 'x-forwarded-proto': forwarded } : {}) };
    req.socket = { encrypted: false, remoteAddress: '127.0.0.1' }; req.connection = req.socket;
    const res = new ServerResponse(req);
    const chunks = [];
    res.write = data => { if (!res.headersSent) res._implicitHeader(); chunks.push(Buffer.from(data)); return true; };
    res.end = data => {
      if (!res.headersSent) res._implicitHeader();
      if (data) chunks.push(Buffer.from(data));
      resolve({ body: JSON.parse(Buffer.concat(chunks).toString()), cookies: res.getHeader('set-cookie') || [] });
    };
    app.handle(req, res, reject);
  });
}
test('Render forwarded HTTPS issues Secure seven-day cookies and builds HTTPS Google callback', async () => {
  const result = await probe({ ...fixture, NODE_ENV: 'production', RENDER: 'true' }, 'https');
  assert.equal(result.body.secure, true);
  assert.equal(result.body.callback, 'https://fixture.example/api/auth/google/callback');
  assert.equal(result.cookies.length, 1);
  for (const attribute of ['Secure', 'HttpOnly', 'SameSite=Lax', 'Expires=']) assert.ok(result.cookies[0].includes(attribute));
  const expiry = /Expires=([^;]+)/.exec(result.cookies[0])[1];
  assert.ok(Math.abs(new Date(expiry) - Date.now() - 7 * 86400000) < 5000);
});
test('local HTTP sign-in keeps non-Secure cookie and ignores forwarded HTTPS', async () => {
  const result = await probe(fixture, 'https');
  assert.equal(result.body.secure, false);
  assert.equal(result.body.callback, 'http://fixture.example/api/auth/google/callback');
  assert.equal(result.cookies.length, 1); assert.ok(!result.cookies[0].includes('Secure'));
});
test('Vercel requires production and forwarded HTTPS preserves cookies and OAuth callback', async () => {
  assert.throws(() => validateEnvironment({ ...fixture, VERCEL: '1' }), /NODE_ENV/);
  assert.equal(validateEnvironment({ ...fixture, NODE_ENV: 'production', VERCEL: 'true' }).trustProxy, false);
  const env = { ...fixture, NODE_ENV: 'production', VERCEL: '1' };
  const result = await probe(env, 'https');
  assert.equal(result.body.secure, true);
  assert.equal(result.body.callback, 'https://fixture.example/api/auth/google/callback');
  assert.equal(result.cookies.length, 1);
  for (const attribute of ['Secure', 'HttpOnly', 'SameSite=Lax', 'Expires=']) assert.ok(result.cookies[0].includes(attribute));
  const plain = await probe(env, 'http');
  assert.equal(plain.body.secure, false);
  assert.equal(plain.cookies.length, 0);
});
test('production outside Render does not trust forwarded HTTPS implicitly', async () => {
  const result = await probe({ ...fixture, NODE_ENV: 'production' }, 'https');
  assert.equal(result.body.secure, false); assert.equal(result.cookies.length, 0);
});
test('invalid startup environment exits before Passport, database, or listener initialization', async () => {
  let exited = false; const messages = [];
  const dependencies = { dotenv: { config() {} }, express: () => ({}), path, helmet: () => {}, 'express-session': {},
    './server/config/environment': { validateEnvironment: () => validateEnvironment({}), ConfigurationError },
    './server/config/session': () => assert.fail('session init'), './server/config/db': () => assert.fail('database'),
    './server/middleware/csrf': {}, './server/middleware/identityContext': {} };
  vm.runInNewContext(read('server.js'), { require(name) { assert.ok(name in dependencies, 'unexpected initialization'); return dependencies[name]; },
    process: { exit(code) { assert.equal(code, 1); exited = true; } }, console: { error(message) { messages.push(message); } } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(exited, true); assert.match(messages[0], /Missing required environment variables/);
});
