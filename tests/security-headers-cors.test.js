// In-memory Express verification for Step 3 (Helmet + CORS removal + OAuth/session/CSRF compatibility).
// No listening socket, live database, or live Google network calls.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { Readable } = require('node:stream');
const { ServerResponse } = require('node:http');
const express = require('express');
const session = require('express-session');

const serverSource = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');

async function loadServerApp({ identityProvider = 'passport' } = {}) {
  const env = {
    MONGODB_URI: 'mongodb://example.invalid/papers-test',
    SESSION_SECRET: 'offline-test-session-secret',
    IDENTITY_PROVIDER: identityProvider,
    ...(identityProvider === 'passport'
      ? { GOOGLE_CLIENT_ID: 'offline-client', GOOGLE_CLIENT_SECRET: 'offline-secret' }
      : { DEVELOPMENT_IDENTITY_USER_ID: 'aaaaaaaaaaaaaaaaaaaaaaaa', NODE_ENV: 'test' }),
  };

  let capturedApp = null;
  const origListen = express.application.listen;
  express.application.listen = function mockListen(_port, _host, cb) {
    capturedApp = this;
    if (typeof cb === 'function') cb();
    return { close() {} };
  };

  const passportStub = {
    initialize: () => (req, _res, next) => {
      req.isAuthenticated = () => Boolean(req.session && req.session.userId);
      req.user = req.session && req.session.userId ? { _id: req.session.userId } : undefined;
      req.logout = (cb) => {
        if (req.session) delete req.session.userId;
        req.user = undefined;
        cb();
      };
      next();
    },
    session: () => (_req, _res, next) => next(),
    authenticate: () => (_req, res) => res.redirect('https://accounts.google.com/o/oauth2/v2/auth?mock=1'),
  };

  const savedEnv = { ...process.env };
  Object.assign(process.env, env);
  try {
    const mod = { exports: {} };
    const localProcess = {
      ...process,
      env: process.env,
      exit(code) { throw new Error(`process.exit(${code})`); },
    };
    const requireFromRoot = (id) => {
      if (id === 'dotenv') return { config() {} };
      if (id === 'passport') return passportStub;
      if (id === './server/config/passport') return passportStub;
      if (id === './server/config/db') return async () => ({ name: 'papers-test', getClient() {} });
      if (id === './server/config/session') {
        return async () => ({
          store: new session.MemoryStore(),
          secret: env.SESSION_SECRET,
          resave: false,
          saveUninitialized: false,
          cookie: { httpOnly: true, sameSite: 'lax', secure: false },
        });
      }
      if (id.startsWith('./')) {
        return require(path.join(__dirname, '..', id));
      }
      return require(id);
    };

    const origLoad = require('node:module')._load;
    require('node:module')._load = function patchedLoad(request, parent, isMain) {
      if (request === 'passport') return passportStub;
      return origLoad.call(this, request, parent, isMain);
    };
    try {
      vm.runInNewContext(serverSource, {
        module: mod,
        exports: mod.exports,
        require: requireFromRoot,
        __dirname: path.join(__dirname, '..'),
        __filename: path.join(__dirname, '..', 'server.js'),
        process: localProcess,
        console: { log() {}, error(msg) { throw new Error(`server.js error: ${msg}`); } },
      });
      await new Promise((resolve) => setImmediate(resolve));
    } finally {
      require('node:module')._load = origLoad;
    }
  } finally {
    express.application.listen = origListen;
    for (const key of Object.keys(process.env)) {
      if (!(key in savedEnv)) delete process.env[key];
    }
    Object.assign(process.env, savedEnv);
  }

  assert.ok(capturedApp, 'Expected server.js start() to configure Express app');
  return capturedApp;
}

function sendRequest(app, { method = 'GET', url = '/', headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = Readable.from([]);
    req.method = method;
    req.url = url;
    req.headers = { host: 'papers.example', ...headers };
    req.socket = { encrypted: false, remoteAddress: '127.0.0.1' };
    req.connection = req.socket;
    const res = new ServerResponse(req);
    const chunks = [];
    res.write = (chunk) => {
      if (!res.headersSent) res._implicitHeader();
      chunks.push(Buffer.from(chunk));
      return true;
    };
    res.end = (chunk) => {
      if (!res.headersSent) res._implicitHeader();
      if (chunk) chunks.push(Buffer.from(chunk));
      resolve({
        status: res.statusCode,
        headers: res.getHeaders(),
        body: Buffer.concat(chunks).toString('utf8'),
      });
    };
    app.handle(req, res, reject);
  });
}

test('mounts Helmet security headers without CSP and removes permissive CORS', async () => {
  const app = await loadServerApp();
  const res = await sendRequest(app, {
    method: 'GET',
    url: '/api/health',
    headers: { origin: 'https://untrusted.example' },
  });

  assert.equal(res.status, 200);
  // Helmet defaults active
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
  assert.equal(res.headers['x-frame-options'], 'SAMEORIGIN');
  assert.equal(res.headers['referrer-policy'], 'no-referrer');
  assert.equal(res.headers['cross-origin-opener-policy'], 'same-origin');
  assert.equal(res.headers['x-powered-by'], undefined);

  // CSP Stage 2: report-only header present, enforced CSP absent
  assert.equal(res.headers['content-security-policy'], undefined);
  const reportOnlyCsp = res.headers['content-security-policy-report-only'];
  assert.ok(typeof reportOnlyCsp === 'string' && reportOnlyCsp.length > 0);
  assert.match(reportOnlyCsp, /script-src 'self'/);
  assert.match(reportOnlyCsp, /https:\/\/fonts\.googleapis\.com/);
  assert.match(reportOnlyCsp, /https:\/\/fonts\.gstatic\.com/);
  assert.match(reportOnlyCsp, /https:\/\/cdn\.jsdelivr\.net/);
  assert.match(reportOnlyCsp, /img-src 'self' data: https:\/\/\*\.googleusercontent\.com/);
  assert.match(reportOnlyCsp, /object-src 'none'/);
  assert.match(reportOnlyCsp, /connect-src 'self'/);

  // Permissive CORS removed for same-origin architecture
  assert.equal(res.headers['access-control-allow-origin'], undefined);
  assert.equal(res.headers['access-control-allow-credentials'], undefined);
});

test('Google OAuth top-level redirects and CSRF/session protections remain functional with Helmet', async () => {
  const app = await loadServerApp({ identityProvider: 'passport' });

  // OAuth initiation redirect
  const oauthStart = await sendRequest(app, { method: 'GET', url: '/api/auth/google' });
  assert.equal(oauthStart.status, 302);
  assert.match(oauthStart.headers.location, /^https:\/\/accounts\.google\.com\//);
  assert.equal(oauthStart.headers['cross-origin-opener-policy'], 'same-origin');

  // OAuth callback without code redirects safely
  const oauthMissingCode = await sendRequest(app, { method: 'GET', url: '/api/auth/google/callback' });
  assert.equal(oauthMissingCode.status, 302);
  assert.equal(oauthMissingCode.headers.location, '/?error=auth_failed');

  // CSRF token requires authentication (401 when unauthenticated)
  const csrfUnauth = await sendRequest(app, { method: 'GET', url: '/api/auth/csrf-token' });
  assert.equal(csrfUnauth.status, 401);

  // Unsafe logout without session/CSRF fails closed (401/403)
  const logoutUnauth = await sendRequest(app, { method: 'POST', url: '/api/auth/logout' });
  assert.ok([401, 403].includes(logoutUnauth.status));
});

test('public HTML pages contain no inline <script> blocks or @latest Tabler Icons references', () => {
  const publicDir = path.join(__dirname, '..', 'public');
  const htmlFiles = fs.readdirSync(publicDir).filter((f) => f.endsWith('.html'));
  assert.equal(htmlFiles.length, 9);

  for (const file of htmlFiles) {
    const html = fs.readFileSync(path.join(publicDir, file), 'utf8');
    assert.equal(/<script(?![^>]*\bsrc=)[^>]*>/i.test(html), false, `${file} must not contain inline <script>`);
    assert.equal(html.includes('@tabler/icons-webfont@latest'), false, `${file} must pin @tabler/icons-webfont version`);
  }
});

test('settingsPopover.js toggles dropdown visibility and aria-expanded without global leakage', () => {
  const btnListeners = {};
  const docListeners = {};
  const btn = {
    attrs: { 'aria-expanded': 'false' },
    addEventListener(ev, fn) { btnListeners[ev] = fn; },
    setAttribute(k, v) { this.attrs[k] = v; },
  };
  const panel = { hidden: true };
  const doc = {
    getElementById(id) {
      if (id === 'settings-toggle-btn') return btn;
      if (id === 'settings-dropdown') return panel;
      return null;
    },
    addEventListener(ev, fn) { docListeners[ev] = fn; },
  };
  const popoverSrc = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'utils', 'settingsPopover.js'), 'utf8');
  vm.runInNewContext(popoverSrc, { document: doc });

  btnListeners.click({ stopPropagation() {} });
  assert.equal(panel.hidden, false);
  assert.equal(btn.attrs['aria-expanded'], 'true');

  docListeners.click({ target: { closest: () => null } });
  assert.equal(panel.hidden, true);
  assert.equal(btn.attrs['aria-expanded'], 'false');
});
