// In-memory Express requests only: no listening socket, app startup, or database.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const { Readable } = require('node:stream');
const { ServerResponse } = require('node:http');
const express = require('express');
const session = require('express-session');
const { Passport } = require('passport');
const expressRequire = createRequire(require.resolve('express'));
const bodyRequire = createRequire(expressRequire.resolve('body-parser'));
const qs = expressRequire('qs');

function send({ url = '/', type, body = '', method = 'POST' } = {}) {
  const app = express();
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use(session({ secret: 'offline-fixture-secret-only', resave: false, saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax' } }));
  const passport = new Passport();
  app.use(passport.initialize());
  app.use(passport.session());
  app.all('/', (req, res) => res.json({ query: req.query, body: req.body,
    sessionReady: !!req.session, authenticated: req.isAuthenticated() }));
  app.use((err, req, res, next) => res.status(err.status || 500).json({ error: err.type || 'invalid' }));
  return new Promise((resolve, reject) => {
    const req = Readable.from(body ? [Buffer.from(body)] : []);
    req.method = method; req.url = url;
    req.headers = { host: 'example.invalid', 'content-length': String(Buffer.byteLength(body)) };
    if (type) req.headers['content-type'] = type;
    req.socket = { encrypted: false, remoteAddress: '127.0.0.1' };
    const res = new ServerResponse(req);
    // Intercept the final response in memory, before any socket could be used.
    res.end = data => { try { resolve({ status: res.statusCode, body: JSON.parse(String(data)) }); } catch (err) { reject(err); } };
    app.handle(req, res, reject);
  });
}

function isVersionGreaterThan(version, target) {
  const parse = (v) => {
    const match = /^(\d+)\.(\d+)\.(\d+)(?:-|$)/.exec(v);
    assert.ok(match, `Expected semver version, got: ${v}`);
    return match.slice(1, 4).map(Number);
  };
  const [aMaj, aMin, aPat] = parse(version);
  const [bMaj, bMin, bPat] = parse(target);
  if (aMaj !== bMaj) return aMaj > bMaj;
  if (aMin !== bMin) return aMin > bMin;
  return aPat > bPat;
}

test('Express stays on 4.x and both actual runtime qs paths resolve to patched >6.16.0', () => {
  assert.match(require('express/package.json').version, /^4\./);
  for (const loader of [expressRequire, bodyRequire]) {
    const resolvedQsVersion = loader('qs/package.json').version;
    assert.ok(
      isVersionGreaterThan(resolvedQsVersion, '6.16.0'),
      `Expected resolved qs version > 6.16.0, got ${resolvedQsVersion}`,
    );
  }
});

test('GHSA-x5fp-wj9c-mxmx: bracket-key comma input respects configured array bound', () => {
  assert.throws(() => qs.parse('items[]=a,b,c', { comma: true, arrayLimit: 2, throwOnLimitExceeded: true }), RangeError);
});

test('GHSA-4mjr-xmp4-gh2g: nonfunction isBuffer does not crash serialization', () => {
  const input = JSON.parse('{"item":{"constructor":{"isBuffer":"fixture"}}}');
  assert.doesNotThrow(() => qs.stringify(input));
  assert.match(qs.stringify(input), /fixture/);
});

test('normal and repeated query parameters preserve Express behavior', async () => {
  const res = await send({ method: 'GET', url: '/?q=paper%20title&tag=one&tag=two' });
  assert.equal(res.status, 200); assert.deepEqual(res.body.query, { q: 'paper title', tag: ['one','two'] });
  assert.equal(res.body.sessionReady, true); assert.equal(res.body.authenticated, false);
});

test('URL-encoded normal and nested forms remain compatible', async () => {
  const res = await send({ type: 'application/x-www-form-urlencoded', body: 'title=Paper&meta[year]=2024&tags[]=one&tags[]=two' });
  assert.equal(res.status, 200); assert.deepEqual(res.body.body, { title: 'Paper', meta: { year: '2024' }, tags: ['one','two'] });
});

test('JSON bodies remain compatible', async () => {
  const body = { title: 'Paper', tags: ['one'], metadata: { year: 2024 } };
  const res = await send({ type: 'application/json', body: JSON.stringify(body) });
  assert.equal(res.status, 200); assert.deepEqual(res.body.body, body);
});

test('default 100KB body limit remains enforced', async () => {
  for (const type of ['application/json', 'application/x-www-form-urlencoded']) {
    const body = type === 'application/json' ? JSON.stringify({ value: 'x'.repeat(103000) }) : 'value=' + 'x'.repeat(103000);
    const res = await send({ type, body }); assert.equal(res.status, 413);
  }
});

test('default form parameter limit remains enforced', async () => {
  const res = await send({ type: 'application/x-www-form-urlencoded', body: Array.from({ length: 1001 }, (_, i) => `p${i}=x`).join('&') });
  assert.equal(res.status, 413);
});

test('excess form nesting fails cleanly and later requests still work', async () => {
  const res = await send({ type: 'application/x-www-form-urlencoded', body: 'a' + '[b]'.repeat(34) + '=x' });
  assert.equal(res.status, 400); assert.equal((await send({ method: 'GET' })).status, 200);
});

test('malformed JSON is a controlled 400, not a process crash', async () => {
  assert.equal((await send({ type: 'application/json', body: '{bad' })).status, 400);
  assert.equal((await send({ method: 'GET' })).status, 200);
});
