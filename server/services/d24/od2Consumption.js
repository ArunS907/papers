'use strict';

const crypto = require('node:crypto');
const { D24_TX_OPTIONS } = require('./d24Manifest');
const { canonicalizeJcs } = require('../identity/parentAssertionVerifier');

/**
 * Gate 4 Phase 4.3 — Papers D23 Atomic Single-Use `omac_` Consumption &
 * `owner_mappings` / `owner_mapping_events` / `owner_mapping_tx_fence`
 * Lifecycle Transactions (Contract §3.2.1, AMD-2.18-01, D21/D22/D23).
 *
 * Defense-in-depth (H-1 / M-2 / M-3):
 * - Independently validates the exact 15-field D22 `approvalPayload`, recomputes its
 *   non-circular `"sha256:" + SHA-256(JCS(payload))` digest (constant-time compare),
 *   enforces dual-approver `v1` or policy-gated `v1-single-person-exception`, enforces
 *   strict `omac_<uuidv4>` grammar, and checks all owner/mapping/action bindings.
 * - Verifies prior `owner_mapping_events` `eventDigest` chain integrity and
 *   `mappingRecordDigest` linkage inside the D24 transaction before appending.
 * - Verifies `updateResult.matchedCount === 1 && updateResult.modifiedCount === 1` on revocation.
 */

const APPROVAL_PAYLOAD_VERSION_DUAL = 'cognishelf-mapping-approval/v1';
const APPROVAL_PAYLOAD_VERSION_SINGLE = 'cognishelf-mapping-approval/v1-single-person-exception';
const ANTI_ROLLBACK_TIER_2 = 'tier-2-offline-usb-manifest';

const EXPECTED_APPROVAL_FIELDS = Object.freeze([
  'payloadVersion',
  'approvalKind',
  'approvalId',
  'action',
  'mappingId',
  'priorMappingId',
  'priorMappingDigest',
  'expectedPriorStatus',
  'resultingStatus',
  'parentOwnerId',
  'papersUserId',
  'authorityRef',
  'authorityVersion',
  'actorId',
  'approvedBy'
]);
const EXPECTED_FIELD_SET = new Set(EXPECTED_APPROVAL_FIELDS);

const OMAC_UUID_V4_RE = /^omac_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const OBJECT_ID_HEX_RE = /^[0-9a-f]{24}$/;
const SHA256_HEX_RE = /^[0-9a-f]{64}$/;
const DIGEST_RE = /^sha256:[0-9a-f]{64}$/;
const NON_EMPTY_ID_RE = /^[\x21-\x7e]{1,128}$/;

function isPlainRecord(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function compareUtf16CodeUnits(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function timingSafeStringEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function computeRecordDigest(obj) {
  return crypto.createHash('sha256').update(Buffer.from(canonicalizeJcs(obj), 'utf8')).digest('hex');
}

function computeApprovalPayloadDigest(payload) {
  return `sha256:${computeRecordDigest(payload)}`;
}

function assertNonEmptyId(value, label) {
  if (typeof value !== 'string' || !NON_EMPTY_ID_RE.test(value)) {
    throw new Error(`${label} must be a non-empty printable identifier (1-128 chars).`);
  }
}

function validateOd2Policy(policy) {
  if (!isPlainRecord(policy)) {
    throw new Error('Protected offline OD-2 policy metadata is required for single-person exception.');
  }
  if (typeof policy.exceptionEnabled !== 'boolean' || !policy.exceptionEnabled) {
    throw new Error('Single-person exception rejected: policy.exceptionEnabled must be true.');
  }
  if (policy.allowedProfile !== APPROVAL_PAYLOAD_VERSION_SINGLE) {
    throw new Error(`policy.allowedProfile must equal '${APPROVAL_PAYLOAD_VERSION_SINGLE}'.`);
  }
  if (!Number.isSafeInteger(policy.policySeq) || policy.policySeq < 1) {
    throw new Error('policy.policySeq must be a positive safe integer.');
  }
  if (policy.antiRollbackTier !== ANTI_ROLLBACK_TIER_2) {
    throw new Error(`policy.antiRollbackTier must equal '${ANTI_ROLLBACK_TIER_2}'.`);
  }
  assertNonEmptyId(policy.residualRiskAckRef, 'policy.residualRiskAckRef');
}

/**
 * Independently validates approval evidence, exact 15-field D22 payload, non-circular digest,
 * approver cardinality/sorting, and target bindings (H-1 / M-3).
 */
function validateApprovalRecord(rec, label, {
  expectedKind,
  expectedAction,
  expectedMappingId,
  expectedPriorMappingId = null,
  expectedPriorMappingDigest = null,
  expectedParentOwnerId,
  expectedPapersUserId,
  policy = null
}) {
  if (!isPlainRecord(rec)) {
    throw new Error(`${label} is required.`);
  }
  if (typeof rec.consumptionId !== 'string' || !OMAC_UUID_V4_RE.test(rec.consumptionId)) {
    throw new Error(`${label}.consumptionId must match exact omac_<uuidv4> grammar.`);
  }
  for (const field of ['approvalId', 'approvalRef', 'approvalKind', 'action', 'digest', 'authorityRef', 'authorityVersion', 'actorId']) {
    assertNonEmptyId(rec[field], `${label}.${field}`);
  }
  if (!DIGEST_RE.test(rec.digest)) {
    throw new Error(`${label}.digest must match ^sha256:[0-9a-f]{64}$.`);
  }
  if (rec.approvalKind !== expectedKind) {
    throw new Error(`${label}.approvalKind must be '${expectedKind}'.`);
  }
  if (rec.action !== expectedAction) {
    throw new Error(`${label}.action must be '${expectedAction}'.`);
  }

  // Require exact D22 15-field payload for independent digest recomputation and binding verification
  const payload = rec.payload;
  if (!isPlainRecord(payload)) {
    throw new Error(`${label}.payload (exact 15-field D22 approvalPayload) is required for child-side verification.`);
  }
  const keys = Object.keys(payload);
  if (keys.length !== EXPECTED_APPROVAL_FIELDS.length) {
    throw new Error(`${label}.payload must contain exactly ${EXPECTED_APPROVAL_FIELDS.length} fields.`);
  }
  for (const key of keys) {
    if (!EXPECTED_FIELD_SET.has(key)) {
      throw new Error(`Unexpected field '${key}' in ${label}.payload.`);
    }
  }
  for (const reqKey of EXPECTED_APPROVAL_FIELDS) {
    if (!Object.hasOwn(payload, reqKey)) {
      throw new Error(`Missing required field '${reqKey}' in ${label}.payload.`);
    }
  }

  // Validate approvedBy sorted distinct array & profile cardinality
  if (!Array.isArray(payload.approvedBy)) {
    throw new Error(`${label}.payload.approvedBy must be an array.`);
  }
  for (let i = 0; i < payload.approvedBy.length; i += 1) {
    assertNonEmptyId(payload.approvedBy[i], `${label}.payload.approvedBy[${i}]`);
    if (i > 0 && compareUtf16CodeUnits(payload.approvedBy[i - 1], payload.approvedBy[i]) >= 0) {
      throw new Error(`${label}.payload.approvedBy must contain distinct IDs strictly sorted by UTF-16 code units.`);
    }
  }
  if (payload.payloadVersion === APPROVAL_PAYLOAD_VERSION_DUAL) {
    if (payload.approvedBy.length < 2) {
      throw new Error(`${label}: standard dual-approver v1 requires at least 2 distinct approvers.`);
    }
  } else if (payload.payloadVersion === APPROVAL_PAYLOAD_VERSION_SINGLE) {
    validateOd2Policy(policy);
    if (payload.approvedBy.length !== 1) {
      throw new Error(`${label}: single-person exception requires exactly 1 approver.`);
    }
  } else {
    throw new Error(`${label}: unsupported payloadVersion '${payload.payloadVersion}'.`);
  }

  // Recompute canonical digest and compare in constant time
  const computedDigest = computeApprovalPayloadDigest(payload);
  if (!timingSafeStringEqual(computedDigest, rec.digest)) {
    throw new Error(`${label}.digest does not match recomputed SHA-256(JCS(payload)).`);
  }

  // Verify rec envelope mirrors payload fields exactly
  if (!Array.isArray(rec.approvedBy) || rec.approvedBy.length !== payload.approvedBy.length ||
      rec.approvedBy.some((id, i) => id !== payload.approvedBy[i])) {
    throw new Error(`${label}.approvedBy does not match ${label}.payload.approvedBy.`);
  }
  if (
    payload.approvalId !== rec.approvalId ||
    payload.approvalKind !== rec.approvalKind ||
    payload.action !== rec.action ||
    payload.authorityRef !== rec.authorityRef ||
    payload.authorityVersion !== rec.authorityVersion ||
    payload.actorId !== rec.actorId
  ) {
    throw new Error(`${label} metadata fields do not match ${label}.payload.`);
  }

  // Verify target identity, owner pair, and prior-state bindings
  if (typeof expectedParentOwnerId !== 'string' || !UUID_V4_RE.test(expectedParentOwnerId)) {
    throw new Error('parentOwnerId must be a lowercase canonical UUIDv4.');
  }
  if (typeof expectedPapersUserId !== 'string' || !OBJECT_ID_HEX_RE.test(expectedPapersUserId)) {
    throw new Error('papersUserId must be exactly 24 lowercase hex characters.');
  }
  if (payload.parentOwnerId !== expectedParentOwnerId) {
    throw new Error(`${label}.payload.parentOwnerId does not match target parentOwnerId.`);
  }
  if (payload.papersUserId !== expectedPapersUserId) {
    throw new Error(`${label}.payload.papersUserId does not match target papersUserId.`);
  }
  if (payload.mappingId !== expectedMappingId) {
    throw new Error(`${label}.payload.mappingId does not match target mappingId.`);
  }
  if (payload.priorMappingId !== expectedPriorMappingId) {
    throw new Error(`${label}.payload.priorMappingId does not match expected priorMappingId.`);
  }
  if (expectedPriorMappingDigest !== null) {
    if (typeof expectedPriorMappingDigest !== 'string' || !SHA256_HEX_RE.test(expectedPriorMappingDigest)) {
      throw new Error('expectedPriorMappingDigest must be 64 lowercase hex characters.');
    }
    if (!timingSafeStringEqual(payload.priorMappingDigest, expectedPriorMappingDigest)) {
      throw new Error(`${label}.payload.priorMappingDigest does not match authoritative prior mappingRecordDigest.`);
    }
  } else if (payload.priorMappingDigest !== null) {
    throw new Error(`${label}.payload.priorMappingDigest must be null for created action.`);
  }

  if (expectedAction === 'created') {
    if (payload.expectedPriorStatus !== 'absent' || payload.resultingStatus !== 'active') {
      throw new Error(`${label}: created action requires absent -> active.`);
    }
  } else if (expectedAction === 'revoked') {
    if (payload.expectedPriorStatus !== 'active' || payload.resultingStatus !== 'revoked') {
      throw new Error(`${label}: revoked action requires active -> revoked.`);
    }
  } else if (expectedAction === 'recovered') {
    if (payload.expectedPriorStatus !== 'absent' || payload.resultingStatus !== 'active') {
      throw new Error(`${label}: recovered action requires absent -> active.`);
    }
  }

  return computedDigest;
}

/**
 * Verifies the authoritative prior event chain inside the active transaction (M-2).
 */
async function verifyPriorEventChain(db, session, {
  requireExistingEvent = false,
  expectedPriorMappingId = null,
  expectedPriorMappingDigest = null
} = {}) {
  const latestDocs = await db.collection('owner_mapping_events')
    .find({}, { session })
    .sort({ sequence: -1 })
    .limit(1)
    .toArray();

  if (latestDocs.length === 0) {
    if (requireExistingEvent) {
      throw new Error('Event-chain integrity failure: missing prior owner_mapping_events entry.');
    }
    return { nextSequence: 1, previousEventDigest: null };
  }

  const latest = latestDocs[0];
  if (!Number.isSafeInteger(latest.sequence) || latest.sequence < 1) {
    throw new Error('Event-chain integrity failure: invalid prior event sequence.');
  }
  if (typeof latest.eventDigest !== 'string' || !SHA256_HEX_RE.test(latest.eventDigest)) {
    throw new Error('Event-chain integrity failure: invalid prior eventDigest format.');
  }

  // Recompute digest from authoritative stored event fields (excluding _id and eventDigest)
  const core = {};
  for (const key of Object.keys(latest)) {
    if (key === '_id' || key === 'eventDigest') continue;
    core[key] = latest[key];
  }
  const recomputed = computeRecordDigest(core);
  if (!timingSafeStringEqual(recomputed, latest.eventDigest)) {
    throw new Error('Event-chain integrity failure: prior eventDigest mismatch (tampered event).');
  }

  if (expectedPriorMappingId !== null) {
    const priorMappingEvents = await db.collection('owner_mapping_events')
      .find({ mappingId: expectedPriorMappingId }, { session })
      .sort({ sequence: -1 })
      .limit(1)
      .toArray();
    if (priorMappingEvents.length === 0) {
      throw new Error(`Event-chain integrity failure: missing prior event for mappingId '${expectedPriorMappingId}'.`);
    }
    const priorEvt = priorMappingEvents[0];
    const priorCore = {};
    for (const key of Object.keys(priorEvt)) {
      if (key === '_id' || key === 'eventDigest') continue;
      priorCore[key] = priorEvt[key];
    }
    if (!timingSafeStringEqual(computeRecordDigest(priorCore), priorEvt.eventDigest)) {
      throw new Error('Event-chain integrity failure: prior mapping eventDigest mismatch.');
    }
    if (expectedPriorMappingDigest !== null &&
        !timingSafeStringEqual(priorEvt.resultingMappingRecordDigest, expectedPriorMappingDigest)) {
      throw new Error('Event-chain integrity failure: prior event resultingMappingRecordDigest does not match owner_mappings record.');
    }
  }

  return { nextSequence: latest.sequence + 1, previousEventDigest: latest.eventDigest };
}

/**
 * Atomic OD-2 creation transaction (`absent -> active`).
 */
async function executeOd2CreateMapping(client, db, {
  mappingId,
  parentOwnerId,
  papersUserId,
  originApproval,
  policy = null,
  eventId = `ome_${crypto.randomUUID()}`,
  reason = 'Initial OD-2 mapping creation',
  now = new Date().toISOString()
}) {
  assertNonEmptyId(mappingId, 'mappingId');
  validateApprovalRecord(originApproval, 'originApproval', {
    expectedKind: 'mapping-origin',
    expectedAction: 'created',
    expectedMappingId: mappingId,
    expectedPriorMappingId: null,
    expectedPriorMappingDigest: null,
    expectedParentOwnerId: parentOwnerId,
    expectedPapersUserId: papersUserId,
    policy
  });

  const session = client.startSession();
  try {
    let result = null;
    await session.withTransaction(async () => {
      const chain = await verifyPriorEventChain(db, session, { requireExistingEvent: false });

      await db.collection('owner_mapping_approval_consumptions').insertOne({
        consumptionId: originApproval.consumptionId,
        approvalId: originApproval.approvalId,
        approvalRef: originApproval.approvalRef,
        eventId,
        approvalKind: originApproval.approvalKind,
        action: originApproval.action,
        digest: originApproval.digest,
        consumedAt: now
      }, { session });

      const mappingCore = {
        mappingId,
        parentOwnerId,
        papersUserId,
        status: 'active',
        originApprovalId: originApproval.approvalId,
        originApprovalRef: originApproval.approvalRef,
        authorityRef: originApproval.authorityRef,
        authorityVersion: originApproval.authorityVersion,
        artifactDigest: originApproval.digest,
        approvedBy: [...originApproval.approvedBy],
        createdBy: originApproval.actorId,
        createdAt: now
      };
      const mappingRecordDigest = computeRecordDigest(mappingCore);
      await db.collection('owner_mappings').insertOne({ ...mappingCore, mappingRecordDigest }, { session });

      const eventCore = {
        eventId,
        sequence: chain.nextSequence,
        mappingId,
        priorMappingId: null,
        priorMappingDigest: null,
        expectedPriorStatus: 'absent',
        resultingStatus: 'active',
        action: 'created',
        actionApprovalId: originApproval.approvalId,
        actionApprovalRef: originApproval.approvalRef,
        actionApprovalDigest: originApproval.digest,
        actionApprovedBy: [...originApproval.approvedBy],
        actionAuthorityRef: originApproval.authorityRef,
        actionAuthorityVersion: originApproval.authorityVersion,
        actorId: originApproval.actorId,
        reason,
        resultingMappingRecordDigest: mappingRecordDigest,
        previousEventDigest: chain.previousEventDigest,
        createdAt: now
      };
      const eventDigest = computeRecordDigest(eventCore);
      await db.collection('owner_mapping_events').insertOne({ ...eventCore, eventDigest }, { session });

      await db.collection('owner_mapping_tx_fence').insertOne({
        mappingId,
        fenceSeq: 1,
        status: 'active',
        updatedAt: now
      }, { session });

      result = { mappingId, mappingRecordDigest, eventId, eventDigest, sequence: chain.nextSequence };
    }, { ...D24_TX_OPTIONS });
    return Object.freeze({ ok: true, ...result });
  } finally {
    await session.endSession();
  }
}

/**
 * Atomic OD-2 revocation transaction (`active -> revoked`, terminal & immutable).
 */
async function executeOd2RevokeMapping(client, db, {
  mappingId,
  actionApproval,
  policy = null,
  eventId = `ome_${crypto.randomUUID()}`,
  reason = 'OD-2 revocation',
  now = new Date().toISOString()
}) {
  assertNonEmptyId(mappingId, 'mappingId');

  const session = client.startSession();
  try {
    let result = null;
    await session.withTransaction(async () => {
      const existing = await db.collection('owner_mappings').findOne({ mappingId }, { session });
      if (!existing) throw new Error(`Mapping '${mappingId}' not found.`);
      if (existing.status !== 'active') throw new Error(`Mapping '${mappingId}' is not active.`);
      if (actionApproval && existing.originApprovalId === actionApproval.approvalId) {
        throw new Error('Original creation approval cannot satisfy revocation.');
      }

      validateApprovalRecord(actionApproval, 'actionApproval', {
        expectedKind: 'lifecycle-action',
        expectedAction: 'revoked',
        expectedMappingId: mappingId,
        expectedPriorMappingId: mappingId,
        expectedPriorMappingDigest: existing.mappingRecordDigest,
        expectedParentOwnerId: existing.parentOwnerId,
        expectedPapersUserId: existing.papersUserId,
        policy
      });

      const chain = await verifyPriorEventChain(db, session, {
        requireExistingEvent: true,
        expectedPriorMappingId: mappingId,
        expectedPriorMappingDigest: existing.mappingRecordDigest
      });

      await db.collection('owner_mapping_approval_consumptions').insertOne({
        consumptionId: actionApproval.consumptionId,
        approvalId: actionApproval.approvalId,
        approvalRef: actionApproval.approvalRef,
        eventId,
        approvalKind: actionApproval.approvalKind,
        action: actionApproval.action,
        digest: actionApproval.digest,
        consumedAt: now
      }, { session });

      const updatedCore = {
        mappingId: existing.mappingId,
        parentOwnerId: existing.parentOwnerId,
        papersUserId: existing.papersUserId,
        status: 'revoked',
        originApprovalId: existing.originApprovalId,
        originApprovalRef: existing.originApprovalRef,
        authorityRef: existing.authorityRef,
        authorityVersion: existing.authorityVersion,
        artifactDigest: existing.artifactDigest,
        approvedBy: [...existing.approvedBy],
        createdBy: existing.createdBy,
        createdAt: existing.createdAt,
        revokedAt: now
      };
      const mappingRecordDigest = computeRecordDigest(updatedCore);
      const updateResult = await db.collection('owner_mappings').updateOne(
        { mappingId, status: 'active', parentOwnerId: existing.parentOwnerId, papersUserId: existing.papersUserId },
        { $set: { status: 'revoked', revokedAt: now, mappingRecordDigest } },
        { session }
      );
      if (!updateResult || updateResult.matchedCount !== 1 || updateResult.modifiedCount !== 1) {
        throw new Error(`Revocation update failed for mapping '${mappingId}' (expected matchedCount=1, modifiedCount=1).`);
      }

      const eventCore = {
        eventId,
        sequence: chain.nextSequence,
        mappingId,
        priorMappingId: mappingId,
        priorMappingDigest: existing.mappingRecordDigest,
        expectedPriorStatus: 'active',
        resultingStatus: 'revoked',
        action: 'revoked',
        actionApprovalId: actionApproval.approvalId,
        actionApprovalRef: actionApproval.approvalRef,
        actionApprovalDigest: actionApproval.digest,
        actionApprovedBy: [...actionApproval.approvedBy],
        actionAuthorityRef: actionApproval.authorityRef,
        actionAuthorityVersion: actionApproval.authorityVersion,
        actorId: actionApproval.actorId,
        reason,
        resultingMappingRecordDigest: mappingRecordDigest,
        previousEventDigest: chain.previousEventDigest,
        createdAt: now
      };
      const eventDigest = computeRecordDigest(eventCore);
      await db.collection('owner_mapping_events').insertOne({ ...eventCore, eventDigest }, { session });

      const fenceResult = await db.collection('owner_mapping_tx_fence').updateOne(
        { mappingId },
        { $inc: { fenceSeq: 1 }, $set: { status: 'revoked', updatedAt: now } },
        { session }
      );
      if (!fenceResult || fenceResult.matchedCount !== 1) {
        throw new Error(`Fence update failed for mapping '${mappingId}'.`);
      }

      result = { mappingId, mappingRecordDigest, eventId, eventDigest, sequence: chain.nextSequence };
    }, { ...D24_TX_OPTIONS });
    return Object.freeze({ ok: true, ...result });
  } finally {
    await session.endSession();
  }
}

/**
 * Atomic OD-2 recovery transaction: keeps prior revoked row terminal & immutable,
 * allocates a strictly new `mappingId`, verifies owner-pair continuity, and consumes
 * TWO distinct `omac_<uuidv4>` approvals.
 */
async function executeOd2RecoverMapping(client, db, {
  priorMappingId,
  newMappingId,
  parentOwnerId,
  papersUserId,
  originApproval,
  actionApproval,
  policy = null,
  eventId = `ome_${crypto.randomUUID()}`,
  reason = 'OD-2 recovery to new mappingId',
  now = new Date().toISOString()
}) {
  assertNonEmptyId(priorMappingId, 'priorMappingId');
  assertNonEmptyId(newMappingId, 'newMappingId');
  if (priorMappingId === newMappingId) {
    throw new Error('Recovery MUST allocate a new mappingId distinct from priorMappingId.');
  }
  if (!originApproval || !actionApproval) {
    throw new Error('Recovery requires both originApproval and actionApproval.');
  }
  if (
    originApproval.approvalId === actionApproval.approvalId ||
    originApproval.approvalRef === actionApproval.approvalRef ||
    originApproval.digest === actionApproval.digest ||
    originApproval.consumptionId === actionApproval.consumptionId
  ) {
    throw new Error('Recovery requires distinct origin and lifecycle-action approvals.');
  }

  const session = client.startSession();
  try {
    let result = null;
    await session.withTransaction(async () => {
      const prior = await db.collection('owner_mappings').findOne({ mappingId: priorMappingId }, { session });
      if (!prior) throw new Error(`Prior mapping '${priorMappingId}' not found.`);
      if (prior.status !== 'revoked') throw new Error(`Prior mapping '${priorMappingId}' must be revoked before recovery.`);
      if (prior.parentOwnerId !== parentOwnerId || prior.papersUserId !== papersUserId) {
        throw new Error('Recovery owner pair must match prior revoked mapping owner pair.');
      }
      if (originApproval.approvalId === prior.originApprovalId || actionApproval.approvalId === prior.originApprovalId) {
        throw new Error('Prior revoked mapping creation approval cannot be reused for recovery.');
      }

      validateApprovalRecord(originApproval, 'originApproval', {
        expectedKind: 'mapping-origin',
        expectedAction: 'recovered',
        expectedMappingId: newMappingId,
        expectedPriorMappingId: priorMappingId,
        expectedPriorMappingDigest: prior.mappingRecordDigest,
        expectedParentOwnerId: prior.parentOwnerId,
        expectedPapersUserId: prior.papersUserId,
        policy
      });
      validateApprovalRecord(actionApproval, 'actionApproval', {
        expectedKind: 'lifecycle-action',
        expectedAction: 'recovered',
        expectedMappingId: newMappingId,
        expectedPriorMappingId: priorMappingId,
        expectedPriorMappingDigest: prior.mappingRecordDigest,
        expectedParentOwnerId: prior.parentOwnerId,
        expectedPapersUserId: prior.papersUserId,
        policy
      });

      const chain = await verifyPriorEventChain(db, session, {
        requireExistingEvent: true,
        expectedPriorMappingId: priorMappingId,
        expectedPriorMappingDigest: prior.mappingRecordDigest
      });

      await db.collection('owner_mapping_approval_consumptions').insertOne({
        consumptionId: originApproval.consumptionId,
        approvalId: originApproval.approvalId,
        approvalRef: originApproval.approvalRef,
        eventId,
        approvalKind: originApproval.approvalKind,
        action: originApproval.action,
        digest: originApproval.digest,
        consumedAt: now
      }, { session });
      await db.collection('owner_mapping_approval_consumptions').insertOne({
        consumptionId: actionApproval.consumptionId,
        approvalId: actionApproval.approvalId,
        approvalRef: actionApproval.approvalRef,
        eventId,
        approvalKind: actionApproval.approvalKind,
        action: actionApproval.action,
        digest: actionApproval.digest,
        consumedAt: now
      }, { session });

      const newCore = {
        mappingId: newMappingId,
        parentOwnerId: prior.parentOwnerId,
        papersUserId: prior.papersUserId,
        status: 'active',
        originApprovalId: originApproval.approvalId,
        originApprovalRef: originApproval.approvalRef,
        authorityRef: originApproval.authorityRef,
        authorityVersion: originApproval.authorityVersion,
        artifactDigest: originApproval.digest,
        approvedBy: [...originApproval.approvedBy],
        createdBy: originApproval.actorId,
        createdAt: now
      };
      const mappingRecordDigest = computeRecordDigest(newCore);
      await db.collection('owner_mappings').insertOne({ ...newCore, mappingRecordDigest }, { session });

      const eventCore = {
        eventId,
        sequence: chain.nextSequence,
        mappingId: newMappingId,
        priorMappingId,
        priorMappingDigest: prior.mappingRecordDigest,
        expectedPriorStatus: 'absent',
        resultingStatus: 'active',
        action: 'recovered',
        actionApprovalId: actionApproval.approvalId,
        actionApprovalRef: actionApproval.approvalRef,
        actionApprovalDigest: actionApproval.digest,
        actionApprovedBy: [...actionApproval.approvedBy],
        actionAuthorityRef: actionApproval.authorityRef,
        actionAuthorityVersion: actionApproval.authorityVersion,
        actorId: actionApproval.actorId,
        reason,
        resultingMappingRecordDigest: mappingRecordDigest,
        previousEventDigest: chain.previousEventDigest,
        createdAt: now
      };
      const eventDigest = computeRecordDigest(eventCore);
      await db.collection('owner_mapping_events').insertOne({ ...eventCore, eventDigest }, { session });

      await db.collection('owner_mapping_tx_fence').insertOne({
        mappingId: newMappingId,
        fenceSeq: 1,
        status: 'active',
        updatedAt: now
      }, { session });

      result = { mappingId: newMappingId, priorMappingId, mappingRecordDigest, eventId, eventDigest, sequence: chain.nextSequence };
    }, { ...D24_TX_OPTIONS });
    return Object.freeze({ ok: true, ...result });
  } finally {
    await session.endSession();
  }
}

module.exports = {
  APPROVAL_PAYLOAD_VERSION_DUAL,
  APPROVAL_PAYLOAD_VERSION_SINGLE,
  ANTI_ROLLBACK_TIER_2,
  EXPECTED_APPROVAL_FIELDS,
  computeRecordDigest,
  computeApprovalPayloadDigest,
  validateApprovalRecord,
  verifyPriorEventChain,
  executeOd2CreateMapping,
  executeOd2RevokeMapping,
  executeOd2RecoverMapping
};
