const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { csrfProtection, csrfToken } = require('../server/middleware/csrf');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const token = 'a'.repeat(64);

function request(overrides = {}) {
  return { method: 'POST', headers: {}, isAuthenticated: () => true,
    session: { csrfToken: token, save(callback) { callback(); } }, ...overrides };
}
function response() {
  return { code: 200, headers: {}, set(key, value) { this.headers[key] = value; return this; },
    status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
}
function protect(req) {
  const res = response(); let reached = false;
  csrfProtection(req, res, () => { reached = true; });
  return { res, reached };
}

test('authenticated issuance generates stable 256-bit session tokens, unique across sessions, and disables caching', () => {
  const a = request(), b = request(); delete a.session.csrfToken; delete b.session.csrfToken;
  let saved = false; a.session.save = callback => { saved = true; callback(); };
  const first = response(); csrfToken(a, first);
  assert.ok(saved); assert.match(first.body.csrfToken, /^[a-f0-9]{64}$/);
  assert.equal(first.body.csrfToken, a.session.csrfToken); assert.equal(first.headers['Cache-Control'], 'no-store');
  assert.deepEqual(Object.keys(first.body), ['csrfToken']); assert.equal(first.headers['Set-Cookie'], undefined);
  const again = response(); csrfToken(a, again); assert.equal(again.body.csrfToken, first.body.csrfToken);
  const other = response(); csrfToken(b, other); assert.notEqual(other.body.csrfToken, first.body.csrfToken);
});

test('anonymous token request returns 401 without generating or saving a token', () => {
  const req = request({ isAuthenticated: () => false, session: { save() { assert.fail('must not save'); } } });
  const res = response(); csrfToken(req, res);
  assert.equal(res.code, 401); assert.equal(req.session.csrfToken, undefined);
  assert.equal(res.headers['Cache-Control'], 'no-store'); assert.equal(res.body.csrfToken, undefined);
});

test('token issuance failure is generic and returns no token', () => {
  const req = request(); req.session.save = callback => callback(new Error('private store detail'));
  const res = response(); csrfToken(req, res);
  assert.equal(res.code, 500); assert.equal(res.body.csrfToken, undefined);
  assert.ok(!JSON.stringify(res.body).includes('private'));
});

for (const method of ['GET', 'HEAD', 'OPTIONS']) test(`${method} remains unaffected, including public OAuth`, () => {
  assert.equal(protect(request({ method, isAuthenticated: () => false, session: undefined })).reached, true);
});

for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) test(`${method} accepts only a valid authenticated session header`, () => {
  assert.equal(protect(request({ method, headers: { 'x-csrf-token': token } })).reached, true);
  const anonymous = protect(request({ method, headers: { 'x-csrf-token': token }, isAuthenticated: () => false }));
  assert.equal(anonymous.res.code, 401); assert.equal(anonymous.reached, false);
});

for (const value of [undefined, null, '', 42, {}, [token], 'b'.repeat(64), 'a'.repeat(63), 'a'.repeat(65), 'g'.repeat(64), 'a'.repeat(100000)]) {
  test(`malformed or mismatched header is a generic 403 (${typeof value}/${typeof value === 'string' ? value.length : 'nonstring'})`, () => {
    const result = protect(request({ headers: { 'x-csrf-token': value } }));
    assert.equal(result.reached, false); assert.equal(result.res.code, 403);
    assert.deepEqual(result.res.body, { code: 'CSRF_INVALID', error: 'Invalid or missing CSRF token.' });
  });
}

test('tokens in query, body, form, or cookies do not authorize a request', () => {
  const result = protect(request({ query: { csrfToken: token }, body: { csrfToken: token, 'X-CSRF-Token': token }, cookies: { csrfToken: token }, headers: { cookie: `csrfToken=${token}`, 'content-type': 'application/x-www-form-urlencoded' } }));
  assert.equal(result.res.code, 403); assert.equal(result.reached, false);
});

test('missing, rotated, or other-session token rejects without mutation', () => {
  for (const session of [undefined, {}, { csrfToken: 'b'.repeat(64) }, { csrfToken: {} }]) {
    const result = protect(request({ session, headers: { 'x-csrf-token': token } }));
    assert.equal(result.res.code, 403); assert.equal(result.reached, false);
  }
});

test('server installs central protection after Passport and before all API routes, with SameSite lax', () => {
  const source = read('server.js');
  assert.ok(source.indexOf("app.use('/api', csrfProtection)") > source.indexOf('app.use(passport.session())'));
  for (const route of ['auth', 'papers', 'categories']) assert.ok(source.indexOf("app.use('/api', csrfProtection)") < source.indexOf(`app.use('/api/${route}',`));
  assert.match(read('server/config/session.js'), /sameSite: 'lax'/);
  assert.match(read('server/routes/authRoutes.js'), /router.get\('\/csrf-token', csrfToken\)/);
});

const unsafeRoutes = [['POST', '/api/papers'], ['POST', '/api/papers/verify-doi'], ['PUT', '/api/papers/id'],
  ['DELETE', '/api/papers/id'], ['POST', '/api/categories'], ['PUT', '/api/categories/name'],
  ['DELETE', '/api/categories/name'], ['POST', '/api/auth/logout'], ['PATCH', '/api/future']];
for (const [method, url] of unsafeRoutes) test(`central protection blocks controller access: ${method} ${url}`, () => {
  const result = protect(request({ method, url })); assert.equal(result.res.code, 403); assert.equal(result.reached, false);
});

function browser(fetch) {
  const alerts = [];
  let banner = null;
  const document = {
    body: { prepend(el) { banner = el; } },
    getElementById(id) { return id === 'app-status-banner' ? banner : null; },
    createElement() {
      const attrs = {};
      return {
        attrs,
        hidden: true,
        className: '',
        setAttribute(k, v) { attrs[k] = v; },
        set textContent(v) { this._text = v; alerts.push(v); },
        get textContent() { return this._text; }
      };
    }
  };
  const context = vm.createContext({ fetch, Headers, URL, document, window: { location: { href: 'https://example.invalid/dashboard.html', origin: 'https://example.invalid' } } });
  vm.runInContext(read('public/js/utils/api.js'), context);
  return { context, alerts, get banner() { return banner; }, send: (url, options) => context.csrfFetch(url, options) };
}
const json = (status, value) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });

test('frontend sends token only in header and preserves body, content type and abort signal', async () => {
  const calls = []; const controller = new AbortController();
  const f = browser(async (url, options) => { calls.push({ url, options }); return json(200, url.endsWith('csrf-token') ? { csrfToken: token } : { ok: true }); });
  await f.send('/api/papers', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"title":"fixture"}', signal: controller.signal });
  assert.equal(calls.length, 2); assert.equal(calls[0].url, '/api/auth/csrf-token');
  assert.equal(calls[0].options.cache, 'no-store');
  const options = calls[1].options;
  assert.equal(options.headers.get('X-CSRF-Token'), token); assert.equal(options.headers.get('Content-Type'), 'application/json');
  assert.equal(options.body, '{"title":"fixture"}'); assert.equal(options.signal, controller.signal);
  assert.equal(options.redirect, 'error'); assert.equal(options.credentials, 'same-origin');
});

test('concurrent requests share one lookup; later requests obtain current-session token', async () => {
  let issue; const waiting = new Promise(resolve => { issue = resolve; }); let lookups = 0; const headers = [];
  const f = browser(async (url, options) => {
    if (url.endsWith('csrf-token')) { lookups++; return lookups === 1 ? waiting : json(200, { csrfToken: 'b'.repeat(64) }); }
    headers.push(options.headers.get('X-CSRF-Token')); return json(200, {});
  });
  const a = f.send('/api/papers', { method: 'POST' }), b = f.send('/api/categories', { method: 'POST' });
  issue(json(200, { csrfToken: token })); await Promise.all([a,b]);
  assert.equal(lookups, 1); await f.send('/api/papers/id', { method: 'DELETE' });
  assert.equal(lookups, 2); assert.deepEqual(headers, [token, token, 'b'.repeat(64)]);
});

for (const status of [401, 403, 500]) test(`token endpoint ${status} prevents unsafe request`, async () => {
  const calls = []; const f = browser(async url => { calls.push(url); return json(status, { error: 'Unavailable' }); });
  assert.equal((await f.send('/api/papers', { method: 'POST' })).status, status);
  assert.deepEqual(calls, ['/api/auth/csrf-token']);
});

test('network and malformed token failures prevent unsafe requests and allow a later fresh attempt', async () => {
  let calls = 0; const f = browser(async () => { if (++calls === 1) throw new Error('offline'); return json(200, { csrfToken: '<invalid>' }); });
  await assert.rejects(f.send('/api/papers', { method: 'POST' }));
  await assert.rejects(f.send('/api/papers', { method: 'POST' })); assert.equal(calls, 2);
});

test('mutation 403 is not automatically replayed', async () => {
  let calls = 0; const f = browser(async url => { calls++; return url.endsWith('csrf-token') ? json(200, { csrfToken: token }) : json(403, { code: 'CSRF_INVALID' }); });
  assert.equal((await f.send('/api/papers', { method: 'POST' })).status, 403); assert.equal(calls, 2);
});

test('token is never sent to external/non-API URLs; safe requests skip token lookup', async () => {
  const calls = []; const f = browser(async url => { calls.push(url); return json(200, {}); });
  await assert.rejects(f.send('https://other.invalid/api/papers', { method: 'POST' }));
  await assert.rejects(f.send('/other', { method: 'POST' })); assert.equal(calls.length, 0);
  await f.send('/api/papers'); assert.deepEqual(calls, ['/api/papers']);
});

test('failed logout does not report success; successful logout does', async () => {
  const f = browser(async url => url.endsWith('csrf-token') ? json(200, { csrfToken: token }) : json(403, {}));
  assert.equal(await f.context.signOut(), false); assert.equal(f.alerts.length, 1);
  const g = browser(async url => json(200, url.endsWith('csrf-token') ? { csrfToken: token } : {}));
  assert.equal(await g.context.signOut(), true); assert.equal(g.alerts.length, 0);
});

test('all authenticated pages load helper first and all unsafe frontend fetches use it', () => {
  for (const [page, script] of [['dashboard','dashboard'],['library','library'],['category','category'],['manage-categories','manageCategories'],['paper-details','paperDetails']]) {
    const html = read(`public/${page}.html`), source = read(`public/js/pages/${script}.js`);
    assert.ok(html.indexOf('js/utils/api.js') >= 0);
    assert.ok(html.indexOf('js/utils/api.js') < html.indexOf(`js/pages/${script}.js`));
    if (html.includes('js/utils/shared.js')) assert.ok(html.indexOf('js/utils/api.js') < html.indexOf('js/utils/shared.js'));
    assert.ok(source.includes('if (!await signOut()) return;'));
    assert.doesNotMatch(source, /\bfetch\([^;]*method\s*:/);
  }
  assert.match(read('public/js/utils/shared.js'), /csrfFetch\('\/api\/categories'/);
});
