const { Types } = require('mongoose');

const REQUIRED_ENTITLEMENT = 'papers:access';
const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const OBJECT_ID_RE = /^[a-fA-F0-9]{24}$/;

function normalizeOwnerIdentifier(value) {
  if (value instanceof Types.ObjectId) {
    return value.toHexString().toLowerCase();
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (OBJECT_ID_RE.test(trimmed) || UUID_V4_RE.test(trimmed)) {
      return trimmed.toLowerCase();
    }
  }
  return null;
}

/**
 * Evaluates whether an authenticated identity context is authorized to enter
 * the Papers module. Fails closed on any missing, unverified, inactive, or
 * unentitled context.
 */
function evaluateModuleAccess(identity, { requiredEntitlement = REQUIRED_ENTITLEMENT } = {}) {
  if (!identity || typeof identity !== 'object') {
    return { allowed: false, reason: 'missing_identity' };
  }
  if (!['passport', 'development', 'parent'].includes(identity.provider)) {
    return { allowed: false, reason: 'unsupported_provider' };
  }
  const normalizedSubject = normalizeOwnerIdentifier(identity.subjectId);
  if (!normalizedSubject) {
    return { allowed: false, reason: 'invalid_subject_id' };
  }

  if (identity.provider === 'parent') {
    if (identity.verified !== true) {
      return { allowed: false, reason: 'unverified_identity' };
    }
    if (typeof identity.issuer !== 'string' || !identity.issuer.trim()) {
      return { allowed: false, reason: 'missing_issuer' };
    }
    if (identity.accountStatus !== 'active') {
      return { allowed: false, reason: 'inactive_account' };
    }
    if (!Array.isArray(identity.entitlements) || !identity.entitlements.includes(requiredEntitlement)) {
      return { allowed: false, reason: 'missing_entitlement' };
    }
    if (typeof identity.issuedAt !== 'number' || !Number.isFinite(identity.issuedAt)) {
      return { allowed: false, reason: 'invalid_issued_at' };
    }
    if (typeof identity.expiresAt !== 'number' || !Number.isFinite(identity.expiresAt) || Date.now() >= identity.expiresAt) {
      return { allowed: false, reason: 'expired_assertion' };
    }
  } else if (identity.verified !== undefined && identity.verified !== true) {
    return { allowed: false, reason: 'unverified_identity' };
  }

  return { allowed: true, subjectId: normalizedSubject, provider: identity.provider };
}

/**
 * Verifies record-level ownership. Parent authentication alone never grants
 * ownership of Papers records.
 */
function assertRecordOwnership(recordOwnerId, subjectId) {
  const normalizedRecordOwner = normalizeOwnerIdentifier(recordOwnerId);
  const normalizedSubject = normalizeOwnerIdentifier(subjectId);
  if (!normalizedRecordOwner || !normalizedSubject) {
    return false;
  }
  return normalizedRecordOwner === normalizedSubject;
}

/**
 * Builds a fail-closed Mongoose ownership filter for user-scoped queries.
 */
function buildOwnershipQuery(subjectId, field = 'userId') {
  if (typeof field !== 'string' || !field.trim()) {
    throw new TypeError('Ownership query field name is required');
  }
  if (subjectId instanceof Types.ObjectId) {
    return { [field]: subjectId };
  }
  if (typeof subjectId === 'string' && OBJECT_ID_RE.test(subjectId)) {
    return { [field]: subjectId };
  }
  if (typeof subjectId === 'string' && UUID_V4_RE.test(subjectId)) {
    return { [field]: subjectId };
  }
  throw new Error('Valid subjectId is required for ownership query');
}

module.exports = {
  REQUIRED_ENTITLEMENT,
  normalizeOwnerIdentifier,
  evaluateModuleAccess,
  assertRecordOwnership,
  buildOwnershipQuery
};
