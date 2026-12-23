const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const { validateEnvironment, ConfigurationError } = require('../server/config/environment');
const { createStorageAdapter } = require('../server/config/storageAdapter');
const {
  createIdentityResolver,
  getIdentityContext,
  getResearchSubjectId,
  requireResearchIdentity
} = require('../server/middleware/identityContext');
const { ensureResearchAuthenticated } = require('../server/middleware/authMiddleware');
const {
  evaluateModuleAccess,
  assertRecordOwnership
} = require('../server/services/authorization/moduleAuthorization');
const {
  APPROVED_AT_AUDIENCE,
  CLAIM_AUTH_TYP,
  OP_AUTH_TYP,
  CLAIM_AUTH_AUDIENCE,
  OP_AUTH_AUDIENCE,
  RECOVERY_CONTRACT_VERSION,
  createParentAssertionVerifier,
  computeCanonicalRequestHash,
  verifyCanonicalRequestHash,
  validateLookupContextHeaders
} = require('../server/services/identity/parentAssertionVerifier');

const ISSUER = 'https://identity.cognishelf.local';
const CLIENT_ID = 'cognishelf-parent-gateway';
const OWNER_A = '11111111-1111-4111-8111-111111111111';
const OWNER_B = '22222222-2222-4222-8222-222222222222';

function makeKeyPair(kid = 'k-test-p256-0001') {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const raw = publicKey.export({ format: 'jwk' });
  const publicJwk = { kty: 'EC', crv: 'P-256', use: 'sig', alg: 'ES256', kid, x: raw.x, y: raw.y };
  return { kid, privateKey, publicKey, publicJwk };
}

function signJws(header, payload, privateKey) {
  const hdrB64 = Buffer.from(JSON.stringify(header), 'utf8').toString('base64url');
  const payB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.sign('sha256', Buffer.from(`${hdrB64}.${payB64}`, 'utf8'), {
    key: privateKey,
    dsaEncoding: 'ieee-p1363'
  });
  return `${hdrB64}.${payB64}.${sig.toString('base64url')}`;
}

function makeRes() {
  return {
    code: 200,
    body: null,
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; }
  };
}

test('Gate 4 Phase 4.1: storageAdapter hard-blocks parent-injected mode when IDENTITY_PROVIDER=parent', () => {
  const fakeConn = { readyState: 1, name: 'parent_db' };
  assert.throws(
    () => createStorageAdapter({ connection: fakeConn, identityProvider: 'parent' }),
    /prohibited.*IDENTITY_PROVIDER=parent.*fail-closed/
  );
  // Standalone mode without injected connection remains allowed
  const standalone = createStorageAdapter({ identityProvider: 'parent', connect: async () => fakeConn });
  assert.equal(standalone.ownership, 'standalone');
});

test('Gate 4 Phase 4.1: environment.js validates IDENTITY_PROVIDER=parent strictly and fails closed on missing/mixed config', () => {
  const kp = makeKeyPair();
  const base = {
    MONGODB_URI: 'mongodb://127.0.0.1:27017/papers',
    SESSION_SECRET: 's'.repeat(64),
    IDENTITY_PROVIDER: 'parent',
    PARENT_ISSUER_URL: ISSUER,
    PARENT_GATEWAY_CLIENT_ID: CLIENT_ID,
    PARENT_JWKS_JSON: JSON.stringify({ keys: [kp.publicJwk] })
  };
  const cfg = validateEnvironment(base);
  assert.equal(cfg.identityProvider, 'parent');
  assert.equal(cfg.parentIssuer, ISSUER);
  assert.equal(cfg.parentClientId, CLIENT_ID);
  assert.deepEqual(cfg.parentJwksProvider(), { keys: [kp.publicJwk] });

  // Missing required Parent vars fail closed
  assert.throws(() => validateEnvironment({ ...base, PARENT_JWKS_JSON: undefined }), ConfigurationError);
  assert.throws(() => validateEnvironment({ ...base, PARENT_JWKS_JSON: 'not-json' }), ConfigurationError);
  assert.throws(() => validateEnvironment({ ...base, PARENT_JWKS_JSON: '{"keys":[]}' }), ConfigurationError);
  // Mixing Google OAuth or dev identity in parent mode fails closed
  assert.throws(() => validateEnvironment({ ...base, GOOGLE_CLIENT_ID: 'x', GOOGLE_CLIENT_SECRET: 'y' }), ConfigurationError);
  assert.throws(() => validateEnvironment({ ...base, DEVELOPMENT_IDENTITY_USER_ID: 'aaaaaaaaaaaaaaaaaaaaaaaa' }), ConfigurationError);
});

test('Gate 4 Phase 4.1: parentAssertionVerifier enforces AMD-2.18-02 tokens, strict UTF-8/BOM, revocation, skew, and cross-type isolation', () => {
  const kp = makeKeyPair();
  let now = Math.floor(Date.now() / 1000);
  let revReady = true;
  let tombstones = [];

  const verifier = createParentAssertionVerifier({
    expectedIssuer: ISSUER,
    expectedClientId: CLIENT_ID,
    jwksProvider: () => ({ keys: [kp.publicJwk] }),
    revocationEvaluator: () => ({ ready: revReady, tombstones }),
    nowFn: () => now
  });

  const hash = computeCanonicalRequestHash(OWNER_A, 'task-1', 0, 'papers.upload', { title: 'Paper A' });
  const atToken = signJws(
    { alg: 'ES256', kid: kp.kid, typ: 'at+jwt' },
    { iss: ISSUER, sub: OWNER_A, aud: APPROVED_AT_AUDIENCE, iat: now, exp: now + 300, jti: '33333333-3333-4333-8333-333333333333', client_id: CLIENT_ID, permissions: ['papers:access'] },
    kp.privateKey
  );
  const claimToken = signJws(
    { alg: 'ES256', kid: kp.kid, typ: CLAIM_AUTH_TYP },
    {
      iss: ISSUER, sub: OWNER_A, aud: CLAIM_AUTH_AUDIENCE, iat: now, exp: now + 60,
      jti: '44444444-4444-4444-8444-444444444444', client_id: CLIENT_ID,
      authId: 'oca_55555555-5555-4555-8555-555555555555',
      taskId: 'task-1', stepIndex: 0, toolName: 'papers.upload', canonicalRequestHash: hash,
      permissions: ['papers:access']
    },
    kp.privateKey
  );
  const opToken = signJws(
    { alg: 'ES256', kid: kp.kid, typ: OP_AUTH_TYP },
    {
      iss: ISSUER, sub: OWNER_A, aud: OP_AUTH_AUDIENCE, iat: now, exp: now + 60,
      jti: '66666666-6666-4666-8666-666666666666', client_id: CLIENT_ID,
      opAuthId: 'opa_77777777-7777-4777-8777-777777777777',
      taskId: 'task-1', stepIndex: 0, toolName: 'papers.upload', canonicalRequestHash: hash,
      permissions: ['papers:access']
    },
    kp.privateKey
  );

  // Valid tokens pass
  assert.equal(verifier.verifyAtAssertion(`Bearer ${atToken}`).subjectId, OWNER_A);
  assert.equal(verifier.verifyScopedAssertion(claimToken, { expectedTyp: CLAIM_AUTH_TYP, expectedAudience: CLAIM_AUTH_AUDIENCE, expectedCanonicalRequestHash: hash }).verified, true);
  assert.equal(verifier.verifyScopedAssertion(opToken, { expectedTyp: OP_AUTH_TYP, expectedAudience: OP_AUTH_AUDIENCE, expectedCanonicalRequestHash: hash }).verified, true);

  // Cross-type substitution rejected
  assert.throws(() => verifier.verifyAtAssertion(claimToken), /header/i);
  assert.throws(() => verifier.verifyAtAssertion(opToken), /header/i);
  assert.throws(() => verifier.verifyScopedAssertion(atToken, { expectedTyp: CLAIM_AUTH_TYP }), /header/i);
  assert.throws(() => verifier.verifyScopedAssertion(claimToken, { expectedTyp: OP_AUTH_TYP }), /header/i);

  // Wrong audience, issuer, algorithm, TTL > 60s, bad prefix, bad hash
  assert.throws(() => verifier.verifyAtAssertion(atToken, { expectedAudience: 'papers' }), /papers-api/i);
  const badIss = signJws({ alg: 'ES256', kid: kp.kid, typ: 'at+jwt' }, { iss: 'https://evil', sub: OWNER_A, aud: APPROVED_AT_AUDIENCE, iat: now, exp: now + 60, jti: '33333333-3333-4333-8333-333333333333', client_id: CLIENT_ID, permissions: ['papers:access'] }, kp.privateKey);
  assert.throws(() => verifier.verifyAtAssertion(badIss), /Issuer/i);
  const badAlg = signJws({ alg: 'HS256', kid: kp.kid, typ: 'at+jwt' }, { iss: ISSUER, sub: OWNER_A, aud: APPROVED_AT_AUDIENCE, iat: now, exp: now + 60, jti: '33333333-3333-4333-8333-333333333333', client_id: CLIENT_ID, permissions: ['papers:access'] }, kp.privateKey);
  assert.throws(() => verifier.verifyAtAssertion(badAlg), /header/i);
  const longScoped = signJws(
    { alg: 'ES256', kid: kp.kid, typ: OP_AUTH_TYP },
    { iss: ISSUER, sub: OWNER_A, aud: OP_AUTH_AUDIENCE, iat: now, exp: now + 61, jti: '66666666-6666-4666-8666-666666666666', client_id: CLIENT_ID, opAuthId: 'opa_77777777-7777-4777-8777-777777777777', taskId: 't', stepIndex: 0, toolName: 'papers.upload', canonicalRequestHash: hash, permissions: ['papers:access'] },
    kp.privateKey
  );
  assert.throws(() => verifier.verifyScopedAssertion(longScoped, { expectedTyp: OP_AUTH_TYP }), /60s/i);
  const badPrefix = signJws(
    { alg: 'ES256', kid: kp.kid, typ: OP_AUTH_TYP },
    { iss: ISSUER, sub: OWNER_A, aud: OP_AUTH_AUDIENCE, iat: now, exp: now + 60, jti: '66666666-6666-4666-8666-666666666666', client_id: CLIENT_ID, opAuthId: 'oca_77777777-7777-4777-8777-777777777777', taskId: 't', stepIndex: 0, toolName: 'papers.upload', canonicalRequestHash: hash, permissions: ['papers:access'] },
    kp.privateKey
  );
  assert.throws(() => verifier.verifyScopedAssertion(badPrefix, { expectedTyp: OP_AUTH_TYP }), /opAuthId/i);
  assert.throws(() => verifier.verifyScopedAssertion(opToken, { expectedTyp: OP_AUTH_TYP, expectedCanonicalRequestHash: '0'.repeat(64) }), /mismatch/i);

  // Expiry & future iat beyond 30s skew
  assert.throws(() => verifier.verifyScopedAssertion(opToken, { expectedTyp: OP_AUTH_TYP, now: now + 90 }), /expired/i);
  assert.throws(() => verifier.verifyScopedAssertion(opToken, { expectedTyp: OP_AUTH_TYP, now: now - 31 }), /iat/i);

  // Raw BOM rejected
  const parts = atToken.split('.');
  const bomHdr = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(parts[0], 'base64url')]).toString('base64url');
  assert.throws(() => verifier.verifyAtAssertion(`${bomHdr}.${parts[1]}.${parts[2]}`), /BOM/i);

  // Revocation unready (503) & revoked kid (401)
  revReady = false;
  assert.throws(() => verifier.verifyAtAssertion(atToken), (err) => err.status === 503 && err.code === 'REVOCATION_UNREADY');
  revReady = true;
  tombstones = [kp.kid];
  assert.throws(() => verifier.verifyAtAssertion(atToken), (err) => err.status === 401 && err.code === 'KEY_REVOKED');
});

test('Gate 4 Phase 4.1: identityContext in parent mode ignores session/headers and prevents storage mutation on reject', () => {
  const kp = makeKeyPair();
  const now = Math.floor(Date.now() / 1000);
  const resolver = createIdentityResolver({
    identityProvider: 'parent',
    parentIssuer: ISSUER,
    parentClientId: CLIENT_ID,
    parentJwksProvider: () => ({ keys: [kp.publicJwk] }),
    parentNowFn: () => now
  });

  // Legacy Passport session MUST NOT authenticate in parent mode
  const sessionReq = {
    headers: { 'x-user-id': OWNER_B, 'x-owner-id': OWNER_B, 'x-identity-provider': 'passport', cookie: 'connect.sid=fake' },
    isAuthenticated: () => true,
    user: { _id: 'aaaaaaaaaaaaaaaaaaaaaaaa' }
  };
  let mutCount = 0;
  resolver(sessionReq, makeRes(), () => {});
  assert.equal(getIdentityContext(sessionReq), undefined);
  assert.equal(sessionReq.headers['x-user-id'], undefined);
  assert.equal(sessionReq.headers['x-owner-id'], undefined);
  const res1 = makeRes();
  ensureResearchAuthenticated(sessionReq, res1, () => { mutCount += 1; });
  assert.equal(res1.code, 401);
  assert.equal(mutCount, 0);
  const res2 = makeRes();
  requireResearchIdentity(sessionReq, res2, () => { mutCount += 1; });
  assert.equal(res2.code, 401);
  assert.equal(mutCount, 0);

  // Valid Parent assertion sets frozen verified context; client headers cannot override
  const validAt = signJws(
    { alg: 'ES256', kid: kp.kid, typ: 'at+jwt' },
    { iss: ISSUER, sub: OWNER_A, aud: APPROVED_AT_AUDIENCE, iat: now, exp: now + 300, jti: '33333333-3333-4333-8333-333333333333', client_id: CLIENT_ID, permissions: ['papers:access'] },
    kp.privateKey
  );
  const okReq = {
    headers: { authorization: `Bearer ${validAt}`, 'x-owner-id': OWNER_B },
    body: { ownerId: OWNER_B }
  };
  resolver(okReq, makeRes(), () => {});
  const idCtx = getIdentityContext(okReq);
  assert.equal(Object.isFrozen(idCtx), true);
  assert.equal(idCtx.provider, 'parent');
  assert.equal(idCtx.subjectId, OWNER_A);
  assert.equal(getResearchSubjectId(okReq), OWNER_A);
  assert.equal(assertRecordOwnership(OWNER_B, getResearchSubjectId(okReq)), false);
  assert.equal(assertRecordOwnership(OWNER_A, getResearchSubjectId(okReq)), true);
  assert.equal(evaluateModuleAccess({ ...idCtx, issuedAt: now * 1000, expiresAt: (now + 300) * 1000 }).allowed, true);
});

test('Gate 4 Phase 4.1: Contract §5.1–§5.2 / §7.1 lookup-context headers & canonicalRequestHash validation', () => {
  const hash = computeCanonicalRequestHash(OWNER_A, 'task-9', 2, 'papers.upload', { title: 'H' });
  assert.equal(verifyCanonicalRequestHash(hash, { ownerId: OWNER_A, taskId: 'task-9', stepIndex: 2, toolName: 'papers.upload', args: { title: 'H' } }), true);
  assert.equal(verifyCanonicalRequestHash(hash.toUpperCase(), { ownerId: OWNER_A, taskId: 'task-9', stepIndex: 2, toolName: 'papers.upload', args: { title: 'H' } }), false);
  assert.equal(verifyCanonicalRequestHash(hash, { ownerId: OWNER_B, taskId: 'task-9', stepIndex: 2, toolName: 'papers.upload', args: { title: 'H' } }), false);

  const key = `task-9:2:${hash.slice(0, 16)}`;
  const validHeaders = {
    'X-Idempotency-Key': key,
    'X-CogniShelf-Contract-Version': RECOVERY_CONTRACT_VERSION,
    'X-CogniShelf-Task-Id': 'task-9',
    'X-CogniShelf-Step-Index': '2',
    'X-CogniShelf-Tool-Name': 'papers.upload',
    'X-CogniShelf-Canonical-Request-Hash': hash
  };
  const parsed = validateLookupContextHeaders(validHeaders, key);
  assert.equal(parsed.idempotencyKey, key);
  assert.equal(parsed.stepIndex, 2);

  // Negative cases
  assert.throws(() => validateLookupContextHeaders({ ...validHeaders, 'X-Idempotency-Key': ` ${key} ` }, key), /IDEMPOTENCY_ENVELOPE_INVALID|X-Idempotency-Key/);
  assert.throws(() => validateLookupContextHeaders({ ...validHeaders, 'X-Idempotency-Key': `other:2:${hash.slice(0, 16)}` }), /grammar/);
  assert.throws(() => validateLookupContextHeaders({ ...validHeaders, 'X-CogniShelf-Contract-Version': 'wrong/v0' }), /Contract-Version/);
  assert.throws(() => validateLookupContextHeaders({ ...validHeaders, 'X-CogniShelf-Step-Index': '02' }), /Step-Index/);
  assert.throws(() => validateLookupContextHeaders({ ...validHeaders, 'X-CogniShelf-Tool-Name': 'papers,upload' }), /Tool-Name/);
  assert.throws(() => validateLookupContextHeaders(validHeaders, 'mismatched-path-key'), /Path idempotency key/);
});

test('Gate 4 Phase 4.1 independent remediation: strict JSON keys/control chars, JWK x/y 503, issuer URL scheme, and JCS parity', () => {
  const kp = makeKeyPair();
  const now = Math.floor(Date.now() / 1000);

  // P-6: Invalid PARENT_ISSUER_URL rejected
  for (const badIssuer of ['not-a-url', 'ftp://identity.cognishelf.local', 'javascript:alert(1)']) {
    assert.throws(
      () => validateEnvironment({
        MONGODB_URI: 'mongodb://127.0.0.1:27017/papers',
        SESSION_SECRET: 's'.repeat(64),
        IDENTITY_PROVIDER: 'parent',
        PARENT_ISSUER_URL: badIssuer,
        PARENT_GATEWAY_CLIENT_ID: CLIENT_ID,
        PARENT_JWKS_JSON: JSON.stringify({ keys: [kp.publicJwk] })
      }),
      ConfigurationError
    );
  }

  // P-1: __proto__, duplicate key, and unescaped control char rejected
  const verifier = createParentAssertionVerifier({
    expectedIssuer: ISSUER,
    expectedClientId: CLIENT_ID,
    jwksProvider: () => ({ keys: [kp.publicJwk] }),
    nowFn: () => now
  });
  const hdrB64 = Buffer.from(JSON.stringify({ alg: 'ES256', kid: kp.kid, typ: 'at+jwt' }), 'utf8').toString('base64url');
  const sigB64 = Buffer.alloc(64, 1).toString('base64url');
  for (const rawPay of [
    '{"__proto__":{"polluted":true}}',
    '{"iss":"a","iss":"b"}',
    '{"note":"bad\u0007ctrl"}'
  ]) {
    const payB64 = Buffer.from(rawPay, 'utf8').toString('base64url');
    assert.throws(() => verifier.verifyAtAssertion(`${hdrB64}.${payB64}.${sigB64}`), /Disallowed|Duplicate|control/i);
  }

  // P-5: Missing JWK x/y returns 503 INVALID_JWKS (never untyped crypto error)
  const badJwksVerifier = createParentAssertionVerifier({
    expectedIssuer: ISSUER,
    expectedClientId: CLIENT_ID,
    jwksProvider: () => ({ keys: [{ kty: 'EC', crv: 'P-256', use: 'sig', alg: 'ES256', kid: kp.kid }] }),
    nowFn: () => now
  });
  const validAt = signJws(
    { alg: 'ES256', kid: kp.kid, typ: 'at+jwt' },
    { iss: ISSUER, sub: OWNER_A, aud: APPROVED_AT_AUDIENCE, iat: now, exp: now + 60, jti: '33333333-3333-4333-8333-333333333333', client_id: CLIENT_ID, permissions: ['papers:access'] },
    kp.privateKey
  );
  assert.throws(() => badJwksVerifier.verifyAtAssertion(validAt), (err) => err.status === 503 && err.code === 'INVALID_JWKS');

  // P-5: Malformed base64url JWK x/y fails closed with 503 INVALID_JWKS
  const corruptJwksVerifier = createParentAssertionVerifier({
    expectedIssuer: ISSUER,
    expectedClientId: CLIENT_ID,
    jwksProvider: () => ({ keys: [{ kty: 'EC', crv: 'P-256', use: 'sig', alg: 'ES256', kid: kp.kid, x: 'bad', y: 'bad' }] }),
    nowFn: () => now
  });
  assert.throws(() => corruptJwksVerifier.verifyAtAssertion(validAt), (err) => err.status === 503 && err.code === 'INVALID_JWKS');

  // P-3: JCS parity with Parent (drops function/symbol object fields, converts them to null in arrays)
  const { canonicalizeJcs } = require('../server/services/identity/parentAssertionVerifier');
  assert.equal(canonicalizeJcs({ b: 1, fn: () => {}, a: [1, () => {}, Symbol('x'), undefined] }), '{"a":[1,null,null,null],"b":1}');
});
