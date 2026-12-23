'use strict';

const crypto = require('node:crypto');

const APPROVED_AT_AUDIENCE = 'papers-api';
const REQUIRED_ENTITLEMENT = 'papers:access';
const CLAIM_AUTH_TYP = 'cognishelf-claim-auth+jwt';
const OP_AUTH_TYP = 'cognishelf-op-auth+jwt';
const CLAIM_AUTH_AUDIENCE = 'cognishelf-supervisor';
const OP_AUTH_AUDIENCE = 'papers-write-authority';
const RECOVERY_CONTRACT_VERSION = 'cognishelf-child-recovery/v1';

const MAX_BEARER_BYTES = 8192;
const MAX_AT_LIFETIME_SEC = 300;
const MAX_SCOPED_LIFETIME_SEC = 60;
const CLOCK_SKEW_SEC = 30;

const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const OCA_ID_RE = /^oca_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const OPA_ID_RE = /^opa_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const KID_RE = /^[A-Za-z0-9._-]{1,64}$/;
const ASCII_PRINTABLE_RE = /^[\x21-\x7e]{1,64}$/;
const B64URL_RE = /^[A-Za-z0-9_-]+$/;
const SHA256_HEX_RE = /^[0-9a-f]{64}$/;
const HEADER_TOKEN_RE = /^[A-Za-z0-9:._-]{1,256}$/;
const STRICT_UTF8_DECODER = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

const SCOPED_PROFILES = Object.freeze({
  [CLAIM_AUTH_TYP]: Object.freeze({
    audience: CLAIM_AUTH_AUDIENCE,
    idField: 'authId',
    idRe: OCA_ID_RE,
    requiredEntitlement: REQUIRED_ENTITLEMENT
  }),
  [OP_AUTH_TYP]: Object.freeze({
    audience: OP_AUTH_AUDIENCE,
    idField: 'opAuthId',
    idRe: OPA_ID_RE,
    requiredEntitlement: REQUIRED_ENTITLEMENT
  })
});

class ParentAssertionError extends Error {
  constructor(message, code = 'INVALID_ASSERTION', status = 401) {
    super(message);
    this.name = 'ParentAssertionError';
    this.code = code;
    this.status = status;
  }
}

function decodeJwsSegmentStrict(b64) {
  const bytes = Buffer.from(b64, 'base64url');
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    throw new ParentAssertionError('UTF-8 BOM is not permitted in JWS segments.');
  }
  try {
    return STRICT_UTF8_DECODER.decode(bytes);
  } catch {
    throw new ParentAssertionError('Invalid UTF-8 byte sequence in JWS segment.');
  }
}

/**
 * Minimal strict JSON parser rejecting duplicate object keys at any depth.
 */
function parseStrictJson(text) {
  let i = 0;
  const len = text.length;

  function skipWs() {
    while (i < len) {
      const c = text.charCodeAt(i);
      if (c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0d) i += 1;
      else break;
    }
  }

  function parseString() {
    const start = i;
    if (text[i] !== '"') throw new ParentAssertionError('Malformed JSON string.');
    i += 1;
    while (i < len) {
      const code = text.charCodeAt(i);
      if (code < 0x20) {
        throw new ParentAssertionError('Unescaped control character in JSON string.');
      }
      if (code === 0x5c) {
        if (i + 1 >= len) throw new ParentAssertionError('Unterminated escape in JSON string.');
        i += 2;
        continue;
      }
      if (code === 0x22) {
        i += 1;
        return JSON.parse(text.slice(start, i));
      }
      i += 1;
    }
    throw new ParentAssertionError('Unterminated JSON string.');
  }

  function parseValue() {
    skipWs();
    if (i >= len) throw new ParentAssertionError('Unexpected end of JSON.');
    const ch = text[i];
    if (ch === '{') return parseObject();
    if (ch === '[') return parseArray();
    if (ch === '"') return parseString();
    const start = i;
    while (i < len && !',]} \t\n\r'.includes(text[i])) i += 1;
    let parsed;
    try {
      parsed = JSON.parse(text.slice(start, i));
    } catch {
      throw new ParentAssertionError('Malformed JSON literal.');
    }
    if (typeof parsed === 'number' && !Number.isFinite(parsed)) {
      throw new ParentAssertionError('Non-finite JSON number.');
    }
    return parsed;
  }

  function parseArray() {
    i += 1;
    const arr = [];
    skipWs();
    if (text[i] === ']') {
      i += 1;
      return arr;
    }
    while (true) {
      arr.push(parseValue());
      skipWs();
      if (text[i] === ']') {
        i += 1;
        return arr;
      }
      if (text[i] !== ',') throw new ParentAssertionError('Expected comma in JSON array.');
      i += 1;
    }
  }

  function parseObject() {
    i += 1;
    const obj = Object.create(null);
    const seen = new Set();
    skipWs();
    if (text[i] === '}') {
      i += 1;
      return {};
    }
    while (true) {
      skipWs();
      const key = parseString();
      if (seen.has(key)) {
        throw new ParentAssertionError(`Duplicate JSON key rejected: ${key}.`);
      }
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
        throw new ParentAssertionError(`Disallowed JSON member name: ${key}.`);
      }
      seen.add(key);
      skipWs();
      if (text[i] !== ':') throw new ParentAssertionError('Expected colon in JSON object.');
      i += 1;
      obj[key] = parseValue();
      skipWs();
      if (text[i] === '}') {
        i += 1;
        return Object.assign({}, obj);
      }
      if (text[i] !== ',') throw new ParentAssertionError('Expected comma in JSON object.');
      i += 1;
    }
  }

  const result = parseValue();
  skipWs();
  if (i !== len) throw new ParentAssertionError('Trailing characters in JSON.');
  return result;
}

/**
 * RFC 8785 JCS serializer matching Parent src/identity/jcs.js.
 */
function canonicalizeJcs(value) {
  if (value === null || typeof value === 'boolean') return JSON.stringify(value);
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('Non-finite numbers are not valid in JCS.');
    return Object.is(value, -0) ? '0' : JSON.stringify(value);
  }
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((v) => (v === undefined || typeof v === 'function' || typeof v === 'symbol' ? 'null' : canonicalizeJcs(v))).join(',')}]`;
  }
  if (typeof value === 'object') {
    const keys = Object.keys(value)
      .filter((k) => value[k] !== undefined && typeof value[k] !== 'function' && typeof value[k] !== 'symbol')
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalizeJcs(value[k])}`).join(',')}}`;
  }
  throw new TypeError(`Unsupported JCS value type: ${typeof value}`);
}

function computeCanonicalRequestHash(ownerId, taskId, stepIndex, toolName, args) {
  return crypto
    .createHash('sha256')
    .update(
      canonicalizeJcs({
        ownerId: String(ownerId || ''),
        taskId: String(taskId || ''),
        stepIndex: Number(stepIndex),
        tool: String(toolName || ''),
        args: args && typeof args === 'object' ? args : {}
      })
    )
    .digest('hex');
}

function verifyCanonicalRequestHash(expectedHash, payload) {
  if (typeof expectedHash !== 'string' || !SHA256_HEX_RE.test(expectedHash)) return false;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return false;
  const { ownerId, taskId, stepIndex, toolName, args } = payload;
  if (
    typeof ownerId !== 'string' ||
    ownerId.length === 0 ||
    typeof taskId !== 'string' ||
    taskId.length === 0 ||
    !Number.isSafeInteger(stepIndex) ||
    stepIndex < 0 ||
    typeof toolName !== 'string' ||
    toolName.length === 0
  ) {
    return false;
  }
  const computed = computeCanonicalRequestHash(ownerId, taskId, stepIndex, toolName, args);
  return crypto.timingSafeEqual(Buffer.from(computed, 'hex'), Buffer.from(expectedHash, 'hex'));
}

function validateJwksDocument(doc) {
  if (!doc || !Array.isArray(doc.keys)) {
    throw new ParentAssertionError('Malformed JWKS document.', 'INVALID_JWKS', 503);
  }
  const map = new Map();
  for (const k of doc.keys) {
    if (
      !k ||
      k.kty !== 'EC' ||
      k.crv !== 'P-256' ||
      k.use !== 'sig' ||
      k.alg !== 'ES256' ||
      typeof k.kid !== 'string' ||
      !KID_RE.test(k.kid) ||
      typeof k.x !== 'string' ||
      k.x.length === 0 ||
      typeof k.y !== 'string' ||
      k.y.length === 0 ||
      'd' in k ||
      map.has(k.kid)
    ) {
      throw new ParentAssertionError('Invalid or duplicate JWK entry in JWKS.', 'INVALID_JWKS', 503);
    }
    map.set(k.kid, k);
  }
  return map;
}

function createParentAssertionVerifier({
  expectedIssuer,
  expectedClientId,
  jwksProvider,
  revocationEvaluator = () => ({ ready: true, tombstones: [] }),
  nowFn = () => Math.floor(Date.now() / 1000)
} = {}) {
  if (typeof expectedIssuer !== 'string' || !expectedIssuer.trim()) {
    throw new Error('Parent assertion verifier requires expectedIssuer.');
  }
  if (typeof expectedClientId !== 'string' || !expectedClientId.trim()) {
    throw new Error('Parent assertion verifier requires expectedClientId.');
  }
  if (typeof jwksProvider !== 'function') {
    throw new Error('Parent assertion verifier requires jwksProvider function.');
  }

  function decodeAndVerifySignature(bearerOrToken, expectedTyp, now) {
    if (typeof bearerOrToken !== 'string') {
      throw new ParentAssertionError('Missing assertion token.');
    }
    const token = bearerOrToken.startsWith('Bearer ') ? bearerOrToken.slice(7) : bearerOrToken;
    if (token.length === 0 || Buffer.byteLength(token, 'utf8') > MAX_BEARER_BYTES) {
      throw new ParentAssertionError('Assertion exceeds 8,192-byte cap or is empty.');
    }
    const segments = token.split('.');
    if (segments.length !== 3 || !segments[0] || !segments[1] || !segments[2]) {
      throw new ParentAssertionError('Assertion must be a compact 3-segment JWS.');
    }
    const [hdrB64, payB64, sigB64] = segments;
    if (!B64URL_RE.test(hdrB64) || !B64URL_RE.test(payB64) || !B64URL_RE.test(sigB64)) {
      throw new ParentAssertionError('Invalid base64url encoding in JWS.');
    }

    const header = parseStrictJson(decodeJwsSegmentStrict(hdrB64));
    const payload = parseStrictJson(decodeJwsSegmentStrict(payB64));

    if (!header || typeof header !== 'object' || Array.isArray(header)) {
      throw new ParentAssertionError('Protected header must be a JSON object.');
    }
    const headerKeys = Object.keys(header);
    if (
      headerKeys.length !== 3 ||
      !('alg' in header) ||
      !('kid' in header) ||
      !('typ' in header) ||
      header.alg !== 'ES256' ||
      header.typ !== expectedTyp ||
      typeof header.kid !== 'string' ||
      !KID_RE.test(header.kid)
    ) {
      throw new ParentAssertionError('Invalid or mismatched protected header profile.');
    }

    const freshness = revocationEvaluator({ trustedNow: now });
    if (!freshness || freshness.ready !== true) {
      throw new ParentAssertionError(`Revocation state fail-closed: ${freshness?.reason || 'unready'}`, 'REVOCATION_UNREADY', 503);
    }
    const tombstones = Array.isArray(freshness.tombstones) ? freshness.tombstones : [];
    if (tombstones.includes(header.kid)) {
      throw new ParentAssertionError('Signing key is permanently revoked.', 'KEY_REVOKED', 401);
    }

    let jwksMap;
    try {
      jwksMap = validateJwksDocument(jwksProvider());
    } catch (err) {
      if (err instanceof ParentAssertionError) throw err;
      throw new ParentAssertionError('Trusted JWKS unavailable.', 'JWKS_UNAVAILABLE', 503);
    }
    const jwk = jwksMap.get(header.kid);
    if (!jwk) {
      throw new ParentAssertionError('Unknown or unusable signing key.', 'UNKNOWN_KID', 401);
    }

    let pubKey;
    try {
      pubKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
    } catch {
      throw new ParentAssertionError('Invalid JWK key material.', 'INVALID_JWKS', 503);
    }
    const sigBuf = Buffer.from(sigB64, 'base64url');
    if (sigBuf.length !== 64) {
      throw new ParentAssertionError('Invalid ES256 signature length.');
    }
    const ok = crypto.verify(
      'sha256',
      Buffer.from(`${hdrB64}.${payB64}`, 'utf8'),
      { key: pubKey, dsaEncoding: 'ieee-p1363' },
      sigBuf
    );
    if (!ok) {
      throw new ParentAssertionError('Invalid assertion signature.');
    }

    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new ParentAssertionError('Payload must be a JSON object.');
    }
    return payload;
  }

  function validateCommonClaims(payload, expectedAudience, maxLifetimeSec, now) {
    if (payload.iss !== expectedIssuer) throw new ParentAssertionError('Issuer mismatch.');
    if (typeof payload.sub !== 'string' || !UUID_V4_RE.test(payload.sub)) {
      throw new ParentAssertionError('Invalid canonical UUIDv4 sub.');
    }
    if (typeof payload.aud !== 'string' || payload.aud !== expectedAudience) {
      throw new ParentAssertionError('Invalid or mismatched single audience.', 'AUDIENCE_MISMATCH', 401);
    }
    if (typeof payload.jti !== 'string' || !UUID_V4_RE.test(payload.jti)) {
      throw new ParentAssertionError('Invalid canonical UUIDv4 jti.');
    }
    if (typeof payload.client_id !== 'string' || payload.client_id !== expectedClientId) {
      throw new ParentAssertionError('Unexpected gateway client_id.');
    }
    if (!Number.isInteger(payload.iat) || !Number.isInteger(payload.exp)) {
      throw new ParentAssertionError('iat and exp must be integer NumericDates.');
    }
    if (payload.exp <= payload.iat) throw new ParentAssertionError('exp must be strictly greater than iat.');
    if (payload.exp - payload.iat > maxLifetimeSec) {
      throw new ParentAssertionError(`Token lifetime exceeds ${maxLifetimeSec}s.`);
    }
    if (payload.iat > now + CLOCK_SKEW_SEC) {
      throw new ParentAssertionError('Token iat exceeds clock skew allowance.');
    }
    if (now >= payload.exp + CLOCK_SKEW_SEC) {
      throw new ParentAssertionError('Token expired beyond clock skew allowance.');
    }
    if ('nbf' in payload) {
      if (!Number.isInteger(payload.nbf) || payload.nbf > payload.exp || now + CLOCK_SKEW_SEC < payload.nbf) {
        throw new ParentAssertionError('Token not yet valid (nbf).');
      }
    }
    if (!Array.isArray(payload.permissions) || payload.permissions.length === 0 || payload.permissions.length > 32) {
      throw new ParentAssertionError('Invalid permissions array bounds.');
    }
    const permSet = new Set();
    for (const p of payload.permissions) {
      if (typeof p !== 'string' || !ASCII_PRINTABLE_RE.test(p) || permSet.has(p)) {
        throw new ParentAssertionError('Malformed or duplicate permission entry.');
      }
      permSet.add(p);
    }
    if (!permSet.has(REQUIRED_ENTITLEMENT)) {
      throw new ParentAssertionError('Missing module entry entitlement.', 'MODULE_ACCESS_DENIED', 403);
    }
    return permSet;
  }

  function verifyAtAssertion(bearerOrToken, { expectedAudience = APPROVED_AT_AUDIENCE, now = nowFn() } = {}) {
    if (expectedAudience !== APPROVED_AT_AUDIENCE) {
      throw new ParentAssertionError('Only papers-api audience is permitted for Papers at+jwt.', 'AUDIENCE_MISMATCH', 401);
    }
    const payload = decodeAndVerifySignature(bearerOrToken, 'at+jwt', now);
    const permSet = validateCommonClaims(payload, expectedAudience, MAX_AT_LIFETIME_SEC, now);
    return Object.freeze({
      provider: 'parent',
      verified: true,
      typ: 'at+jwt',
      subjectId: payload.sub,
      issuer: payload.iss,
      audience: payload.aud,
      clientId: payload.client_id,
      jti: payload.jti,
      accountStatus: 'active',
      issuedAt: payload.iat,
      expiresAt: payload.exp,
      entitlements: Object.freeze(Array.from(permSet))
    });
  }

  function verifyScopedAssertion(
    bearerOrToken,
    { expectedTyp, expectedAudience, expectedCanonicalRequestHash = null, now = nowFn() } = {}
  ) {
    const profile = SCOPED_PROFILES[expectedTyp];
    if (!profile) {
      throw new ParentAssertionError('Unsupported expected scoped assertion type.', 'INVALID_ASSERTION_TYPE', 400);
    }
    if (expectedAudience !== undefined && expectedAudience !== profile.audience) {
      throw new ParentAssertionError('Expected audience does not match scoped assertion profile.', 'AUDIENCE_MISMATCH', 401);
    }
    const payload = decodeAndVerifySignature(bearerOrToken, expectedTyp, now);
    const permSet = validateCommonClaims(payload, profile.audience, MAX_SCOPED_LIFETIME_SEC, now);

    if (typeof payload[profile.idField] !== 'string' || !profile.idRe.test(payload[profile.idField])) {
      throw new ParentAssertionError(`Invalid or missing ${profile.idField}.`, 'INVALID_SCOPED_ID', 401);
    }
    if (typeof payload.canonicalRequestHash !== 'string' || !SHA256_HEX_RE.test(payload.canonicalRequestHash)) {
      throw new ParentAssertionError('Invalid or missing canonicalRequestHash.', 'INVALID_REQUEST_HASH', 401);
    }
    if (expectedCanonicalRequestHash !== null) {
      if (typeof expectedCanonicalRequestHash !== 'string' || !SHA256_HEX_RE.test(expectedCanonicalRequestHash)) {
        throw new ParentAssertionError('Invalid expected canonicalRequestHash.', 'INVALID_REQUEST_HASH', 400);
      }
      if (!crypto.timingSafeEqual(Buffer.from(payload.canonicalRequestHash, 'hex'), Buffer.from(expectedCanonicalRequestHash, 'hex'))) {
        throw new ParentAssertionError('canonicalRequestHash mismatch.', 'REQUEST_HASH_MISMATCH', 401);
      }
    }
    if (typeof payload.taskId !== 'string' || payload.taskId.length === 0 || payload.taskId.length > 128) {
      throw new ParentAssertionError('Invalid or missing taskId.');
    }
    if (!Number.isSafeInteger(payload.stepIndex) || payload.stepIndex < 0) {
      throw new ParentAssertionError('Invalid or missing stepIndex.');
    }
    if (typeof payload.toolName !== 'string' || payload.toolName.length === 0 || payload.toolName.length > 128) {
      throw new ParentAssertionError('Invalid or missing toolName.');
    }
    return Object.freeze({
      provider: 'parent',
      verified: true,
      typ: expectedTyp,
      subjectId: payload.sub,
      issuer: payload.iss,
      audience: payload.aud,
      clientId: payload.client_id,
      jti: payload.jti,
      [profile.idField]: payload[profile.idField],
      taskId: payload.taskId,
      stepIndex: payload.stepIndex,
      toolName: payload.toolName,
      canonicalRequestHash: payload.canonicalRequestHash,
      accountStatus: 'active',
      issuedAt: payload.iat,
      expiresAt: payload.exp,
      entitlements: Object.freeze(Array.from(permSet))
    });
  }

  return Object.freeze({ verifyAtAssertion, verifyScopedAssertion });
}

function getSingleHeader(headers, name) {
  if (!headers || typeof headers !== 'object') return undefined;
  const target = name.toLowerCase();
  let found = undefined;
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) {
      if (found !== undefined || Array.isArray(v)) {
        throw new ParentAssertionError(`Duplicate header rejected: ${name}.`, 'IDEMPOTENCY_ENVELOPE_INVALID', 400);
      }
      found = v;
    }
  }
  return found;
}

/**
 * Contract §5.1–§5.2 / §7.1 lookup-context header validator.
 * Rejects duplicates, whitespace padding, bad contract version, malformed tokens,
 * and mismatched <taskId>:<stepIndex>:<hash16> grammar.
 */
function validateLookupContextHeaders(headers, pathIdempotencyKey = null) {
  const idempotencyKey = getSingleHeader(headers, 'X-Idempotency-Key');
  const contractVersion = getSingleHeader(headers, 'X-CogniShelf-Contract-Version');
  const taskId = getSingleHeader(headers, 'X-CogniShelf-Task-Id');
  const stepIndexRaw = getSingleHeader(headers, 'X-CogniShelf-Step-Index');
  const toolName = getSingleHeader(headers, 'X-CogniShelf-Tool-Name');
  const canonicalRequestHash = getSingleHeader(headers, 'X-CogniShelf-Canonical-Request-Hash');

  if (contractVersion !== RECOVERY_CONTRACT_VERSION) {
    throw new ParentAssertionError('Invalid X-CogniShelf-Contract-Version.', 'IDEMPOTENCY_ENVELOPE_INVALID', 400);
  }
  if (typeof idempotencyKey !== 'string' || idempotencyKey !== idempotencyKey.trim() || !HEADER_TOKEN_RE.test(idempotencyKey)) {
    throw new ParentAssertionError('Invalid X-Idempotency-Key.', 'IDEMPOTENCY_ENVELOPE_INVALID', 400);
  }
  if (pathIdempotencyKey !== null && idempotencyKey !== pathIdempotencyKey) {
    throw new ParentAssertionError('Path idempotency key does not match X-Idempotency-Key.', 'IDEMPOTENCY_ENVELOPE_INVALID', 400);
  }
  if (typeof taskId !== 'string' || !HEADER_TOKEN_RE.test(taskId) || taskId.length > 128) {
    throw new ParentAssertionError('Invalid X-CogniShelf-Task-Id.', 'IDEMPOTENCY_ENVELOPE_INVALID', 400);
  }
  if (typeof stepIndexRaw !== 'string' || !/^(0|[1-9][0-9]*)$/.test(stepIndexRaw)) {
    throw new ParentAssertionError('Invalid X-CogniShelf-Step-Index.', 'IDEMPOTENCY_ENVELOPE_INVALID', 400);
  }
  const stepIndex = Number(stepIndexRaw);
  if (!Number.isSafeInteger(stepIndex) || stepIndex < 0) {
    throw new ParentAssertionError('X-CogniShelf-Step-Index must be a safe non-negative integer.', 'IDEMPOTENCY_ENVELOPE_INVALID', 400);
  }
  if (typeof toolName !== 'string' || !HEADER_TOKEN_RE.test(toolName) || toolName.length > 128) {
    throw new ParentAssertionError('Invalid X-CogniShelf-Tool-Name.', 'IDEMPOTENCY_ENVELOPE_INVALID', 400);
  }
  if (typeof canonicalRequestHash !== 'string' || !SHA256_HEX_RE.test(canonicalRequestHash)) {
    throw new ParentAssertionError('Invalid X-CogniShelf-Canonical-Request-Hash.', 'IDEMPOTENCY_ENVELOPE_INVALID', 400);
  }
  const expectedKey = `${taskId}:${stepIndex}:${canonicalRequestHash.slice(0, 16)}`;
  if (idempotencyKey !== expectedKey) {
    throw new ParentAssertionError('idempotencyKey does not match <taskId>:<stepIndex>:<hash16> grammar.', 'IDEMPOTENCY_ENVELOPE_INVALID', 400);
  }
  return Object.freeze({
    idempotencyKey,
    contractVersion,
    taskId,
    stepIndex,
    toolName,
    canonicalRequestHash
  });
}

module.exports = {
  APPROVED_AT_AUDIENCE,
  REQUIRED_ENTITLEMENT,
  CLAIM_AUTH_TYP,
  OP_AUTH_TYP,
  CLAIM_AUTH_AUDIENCE,
  OP_AUTH_AUDIENCE,
  RECOVERY_CONTRACT_VERSION,
  MAX_BEARER_BYTES,
  MAX_AT_LIFETIME_SEC,
  MAX_SCOPED_LIFETIME_SEC,
  CLOCK_SKEW_SEC,
  ParentAssertionError,
  createParentAssertionVerifier,
  canonicalizeJcs,
  computeCanonicalRequestHash,
  verifyCanonicalRequestHash,
  validateLookupContextHeaders
};
