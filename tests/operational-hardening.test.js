// In-memory Express verification for Step 5 (liveness/readiness & central error handling).
// No listening socket, live database, or live external calls.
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

async function loadServerApp({ initialReadyState = 1 } = {}) {
  const connection = {
    name: 'papers-test',
    readyState: initialReadyState,
    getClient() {},
  };

  const env = {
    MONGODB_URI: 'mongodb://secret-user:super-secret-pass@example.invalid/papers-test',
    SESSION_SECRET: 'offline-test-session-secret',
    IDENTITY_PROVIDER: 'development',
    DEVELOPMENT_IDENTITY_USER_ID: 'aaaaaaaaaaaaaaaaaaaaaaaa',
    NODE_ENV: 'test',
  };

  let capturedApp = null;
  const origListen = express.application.listen;
  express.application.listen = function mockListen(_port, _host, cb) {
    capturedApp = this;
    if (typeof cb === 'function') cb();
    return { close() {} };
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
      if (id === './server/config/db') return async () => connection;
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
    express.application.listen = origListen;
    for (const key of Object.keys(process.env)) {
      if (!(key in savedEnv)) delete process.env[key];
    }
    Object.assign(process.env, savedEnv);
  }

  assert.ok(capturedApp, 'Expected server.js start() to configure Express app');
  return { app: capturedApp, connection, env };
}

function sendRequest(app, { method = 'GET', url = '/', headers = {}, body = '' } = {}, finalHandler) {
  return new Promise((resolve, reject) => {
    const req = Readable.from(body ? [Buffer.from(body)] : []);
    req.method = method;
    req.url = url;
    req.headers = { host: 'papers.example', ...headers };
    if (body) {
      req.headers['content-length'] = String(Buffer.byteLength(body));
    }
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
    app.handle(req, res, finalHandler || reject);
  });
}

test('GET /api/health remains unconditional 200 liveness during MongoDB disconnection', async () => {
  const { app, connection } = await loadServerApp({ initialReadyState: 0 });
  for (const state of [0, 2, 3, 1]) {
    connection.readyState = state;
    const res = await sendRequest(app, { method: 'GET', url: '/api/health' });
    assert.equal(res.status, 200);
    assert.equal(JSON.parse(res.body).success, true);
  }
});

test('GET /api/health/ready enforces readyState === 1 and recovers after reconnection', async () => {
  const { app, connection } = await loadServerApp({ initialReadyState: 1 });

  // Connected (1) -> 200
  let res = await sendRequest(app, { method: 'GET', url: '/api/health/ready' });
  assert.equal(res.status, 200);
  assert.deepEqual(JSON.parse(res.body), { success: true, status: 'ready' });

  // Disconnected (0), Connecting (2), Disconnecting (3) -> 503
  for (const state of [0, 2, 3]) {
    connection.readyState = state;
    res = await sendRequest(app, { method: 'GET', url: '/api/health/ready' });
    assert.equal(res.status, 503);
    assert.deepEqual(JSON.parse(res.body), { success: false, status: 'unavailable' });
  }

  // Recovery back to 1 -> 200
  connection.readyState = 1;
  res = await sendRequest(app, { method: 'GET', url: '/api/health/ready' });
  assert.equal(res.status, 200);
  assert.deepEqual(JSON.parse(res.body), { success: true, status: 'ready' });
});

test('central error handler sanitizes unexpected 500 errors without leaking stack or secrets', async () => {
  const { app, env } = await loadServerApp();
  // Insert a test route before the central error handler by inspecting router stack
  const errorLayer = app._router.stack[app._router.stack.length - 1];
  assert.equal(errorLayer.handle.length, 4, 'Expected central 4-arg error handler at end of stack');

  const boom = new Error(`DB failure connecting to ${env.MONGODB_URI} with ${env.SESSION_SECRET}`);
  let body = '';
  let statusCode = 0;
  const mockRes = {
    headersSent: false,
    status(code) { statusCode = code; return this; },
    json(payload) { body = JSON.stringify(payload); return this; },
  };
  errorLayer.handle(boom, {}, mockRes, () => assert.fail('Should not delegate when headersSent is false'));

  assert.equal(statusCode, 500);
  assert.ok(!body.includes('stack'));
  assert.ok(!body.includes('super-secret-pass'));
  assert.ok(!body.includes(env.MONGODB_URI));
  assert.ok(!body.includes(env.SESSION_SECRET));
  assert.deepEqual(JSON.parse(body), {
    success: false,
    message: 'An unexpected internal error occurred.',
  });
});

test('central error handler preserves malformed JSON 400 and oversized JSON 413 as sanitized JSON', async () => {
  const { app } = await loadServerApp();

  const malformed = await sendRequest(app, {
    method: 'POST',
    url: '/api/papers',
    headers: { 'content-type': 'application/json' },
    body: '{"broken":',
  });
  assert.equal(malformed.status, 400);
  assert.deepEqual(JSON.parse(malformed.body), {
    success: false,
    message: 'Invalid request payload.',
  });

  const oversized = await sendRequest(app, {
    method: 'POST',
    url: '/api/papers',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ title: 'x'.repeat(120 * 1024) }),
  });
  assert.equal(oversized.status, 413);
  assert.deepEqual(JSON.parse(oversized.body), {
    success: false,
    message: 'Request payload is too large.',
  });
});

test('central error handler delegates via next(err) when res.headersSent is already true', async () => {
  const { app } = await loadServerApp();
  const errorLayer = app._router.stack[app._router.stack.length - 1];
  const boom = new Error('Late stream error');
  let delegated = null;
  const mockRes = {
    headersSent: true,
    status() { assert.fail('Must not set status after headersSent'); },
    json() { assert.fail('Must not write json after headersSent'); },
  };
  errorLayer.handle(boom, {}, mockRes, (err) => { delegated = err; });
  assert.equal(delegated, boom);
});
