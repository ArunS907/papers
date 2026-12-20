const crypto = require('node:crypto');
const { validClassification } = require('./academicClassification');
const { normalizeDoi } = require('./doi');
const { validateManualMetadata } = require('./metadataComparison');

const TTL_MS = 30 * 60 * 1000;
const MAX_TOKEN_LENGTH = 8192;
const PURPOSE = 'CogniShelf/OpenAlexClassification/v1';
const userKey = user => /^[a-f0-9]{24}$/i.test(String(user || '')) ? String(user).toLowerCase() : null;
const fingerprint = metadata => crypto.createHash('sha256').update(JSON.stringify([
  metadata.title.trim(), metadata.authors.map(author => author.trim()), metadata.publicationDate.trim()
])).digest('hex');
function sign(encoded, user, secret) {
  const key = crypto.createHmac('sha256', secret).update(PURPOSE).digest();
  return crypto.createHmac('sha256', key).update(user + '\0' + encoded).digest();
}

function resolveIssueSecret(secret, env = process.env) {
  if (secret !== undefined) return secret;
  if (typeof env.CLASSIFICATION_HANDOFF_SECRET === 'string' && env.CLASSIFICATION_HANDOFF_SECRET.trim()) {
    return env.CLASSIFICATION_HANDOFF_SECRET;
  }
  return env.SESSION_SECRET;
}

function resolveVerifySecrets(secret, fallbackSecrets, env = process.env) {
  if (secret !== undefined) {
    const extras = Array.isArray(fallbackSecrets) ? fallbackSecrets : [];
    return [secret, ...extras].filter(s => typeof s === 'string' && s.length > 0);
  }
  const primary = typeof env.CLASSIFICATION_HANDOFF_SECRET === 'string' && env.CLASSIFICATION_HANDOFF_SECRET.trim()
    ? env.CLASSIFICATION_HANDOFF_SECRET
    : undefined;
  const sessionSecret = typeof env.SESSION_SECRET === 'string' && env.SESSION_SECRET.length > 0
    ? env.SESSION_SECRET
    : undefined;
  if (primary && sessionSecret && primary !== sessionSecret) {
    return [primary, sessionSecret];
  }
  return [primary || sessionSecret].filter(Boolean);
}

// The token contains public classification and a metadata digest, never notes,
// credentials, or user IDs. It is an integrity handoff, not a confidentiality API.
function issueHandoff(result, user, { secret, env = process.env, now = Date.now() } = {}) {
  try {
    const owner = userKey(user);
    const signingSecret = resolveIssueSecret(secret, env);
    if (!owner || typeof signingSecret !== 'string' || !signingSecret || !validClassification(result.academicClassification)) return undefined;
    const metadata = { title: result.title.trim(), authors: result.author.split(',').map(a => a.trim()).filter(Boolean), publicationDate: result.publicationDate.trim() };
    validateManualMetadata(metadata);
    if (!metadata.title || !metadata.authors.length) return undefined;
    const doi = result.doi ? normalizeDoi(result.doi) : '';
    const payload = { v: 1, issuedAt: now, expiresAt: now + TTL_MS, fingerprint: fingerprint(metadata), doi,
      classification: result.academicClassification };
    const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const token = encoded + '.' + sign(encoded, owner, signingSecret).toString('base64url');
    return token.length <= MAX_TOKEN_LENGTH ? token : undefined;
  } catch { return undefined; }
}

function readHandoff(token, user, metadata, doi, { secret, fallbackSecrets, env = process.env, now = Date.now() } = {}) {
  try {
    const owner = userKey(user);
    const verifySecrets = resolveVerifySecrets(secret, fallbackSecrets, env);
    if (!owner || !verifySecrets.length || typeof token !== 'string' || token.length > MAX_TOKEN_LENGTH) return undefined;
    const match = /^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{43})$/.exec(token);
    if (!match) return undefined;
    const signature = Buffer.from(match[2], 'base64url');
    if (signature.length !== 32 || signature.toString('base64url') !== match[2]) return undefined;
    const verified = verifySecrets.some(candidate => crypto.timingSafeEqual(signature, sign(match[1], owner, candidate)));
    if (!verified) return undefined;
    const decoded = Buffer.from(match[1], 'base64url');
    if (decoded.toString('base64url') !== match[1]) return undefined;
    const value = JSON.parse(decoded.toString('utf8'));
    if (!value || Array.isArray(value) || typeof value !== 'object' ||
        Object.keys(value).sort().join(',') !== 'classification,doi,expiresAt,fingerprint,issuedAt,v' || value.v !== 1 ||
        !Number.isSafeInteger(value.issuedAt) || !Number.isSafeInteger(value.expiresAt) || value.issuedAt > now ||
        value.expiresAt !== value.issuedAt + TTL_MS || value.expiresAt <= now ||
        typeof value.fingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(value.fingerprint) ||
        typeof value.doi !== 'string' || (value.doi !== '' && normalizeDoi(value.doi) !== value.doi) ||
        !validClassification(value.classification)) return undefined;
    validateManualMetadata(metadata);
    // Explicit removal of the DOI is safe; attaching a different DOI or changing
    // title/authors/date must not relabel an unrelated work with this taxonomy.
    if (value.fingerprint !== fingerprint(metadata) || (doi && doi !== value.doi)) return undefined;
    return value.classification;
  } catch { return undefined; }
}

module.exports = { issueHandoff, readHandoff, TTL_MS, MAX_TOKEN_LENGTH };
