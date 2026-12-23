'use strict';

const crypto = require('node:crypto');
const { D24_TX_OPTIONS } = require('./d24Manifest');
const { canonicalizeJcs } = require('../identity/parentAssertionVerifier');

/**
 * Gate 4 Phase 4.3 — Papers D23 Atomic Single-Use `omac_` Consumption &
 * `owner_mappings` / `owner_mapping_events` / `owner_mapping_tx_fence`
 * Lifecycle Transactions (Contract §3.2.1, AMD-2.18-01).
 *
 * Offline operator transaction helper only — zero HTTP endpoints.
 * Operates exclusively on the 4 approved D24 owner-mapping collections under `D24_TX_OPTIONS`.
 */

function computeRecordDigest(obj) {
  return crypto.createHash('sha256').update(Buffer.from(canonicalizeJcs(obj), 'utf8')).digest('hex');
}

function assertApprovalRecord(rec, label) {
  if (!rec || typeof rec !== 'object') {
    throw new Error(`${label} is required.`);
  }
  for (const field of ['consumptionId', 'approvalId', 'approvalRef', 'approvalKind', 'action', 'digest', 'authorityRef', 'authorityVersion', 'actorId']) {
    if (typeof rec[field] !== 'string' || rec[field].length === 0) {
      throw new Error(`${label}.${field} must be a non-empty string.`);
    }
  }
  if (!rec.consumptionId.startsWith('omac_')) {
    throw new Error(`${label}.consumptionId must start with 'omac_'.`);
  }
  if (!Array.isArray(rec.approvedBy) || rec.approvedBy.length < 1) {
    throw new Error(`${label}.approvedBy must be a non-empty array.`);
  }
}

async function nextEventSequence(db, session) {
  const latest = await db.collection('owner_mapping_events')
    .find({}, { session, projection: { sequence: 1 } })
    .sort({ sequence: -1 })
    .limit(1)
    .toArray();
  const prevSeq = latest.length > 0 && Number.isSafeInteger(latest[0].sequence) ? latest[0].sequence : 0;
  return prevSeq + 1;
}

async function getLatestEventDigest(db, session) {
  const latest = await db.collection('owner_mapping_events')
    .find({}, { session, projection: { eventDigest: 1 } })
    .sort({ sequence: -1 })
    .limit(1)
    .toArray();
  return latest.length > 0 ? latest[0].eventDigest : null;
}

/**
 * Atomic OD-2 creation transaction (`absent -> active`).
 */
async function executeOd2CreateMapping(client, db, {
  mappingId,
  parentOwnerId,
  papersUserId,
  originApproval,
  eventId = `ome_${crypto.randomUUID()}`,
  reason = 'Initial OD-2 mapping creation',
  now = new Date().toISOString()
}) {
  assertApprovalRecord(originApproval, 'originApproval');
  if (originApproval.approvalKind !== 'mapping-origin' || originApproval.action !== 'created') {
    throw new Error('originApproval must be mapping-origin/created.');
  }

  const session = client.startSession();
  try {
    let result = null;
    await session.withTransaction(async () => {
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

      const sequence = await nextEventSequence(db, session);
      const previousEventDigest = await getLatestEventDigest(db, session);
      const eventCore = {
        eventId,
        sequence,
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
        previousEventDigest,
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

      result = { mappingId, mappingRecordDigest, eventId, eventDigest, sequence };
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
  eventId = `ome_${crypto.randomUUID()}`,
  reason = 'OD-2 revocation',
  now = new Date().toISOString()
}) {
  assertApprovalRecord(actionApproval, 'actionApproval');
  if (actionApproval.approvalKind !== 'lifecycle-action' || actionApproval.action !== 'revoked') {
    throw new Error('actionApproval must be lifecycle-action/revoked.');
  }

  const session = client.startSession();
  try {
    let result = null;
    await session.withTransaction(async () => {
      const existing = await db.collection('owner_mappings').findOne({ mappingId }, { session });
      if (!existing) throw new Error(`Mapping '${mappingId}' not found.`);
      if (existing.status !== 'active') throw new Error(`Mapping '${mappingId}' is not active.`);
      if (existing.originApprovalId === actionApproval.approvalId) {
        throw new Error('Original creation approval cannot satisfy revocation.');
      }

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
      await db.collection('owner_mappings').updateOne(
        { mappingId, status: 'active' },
        { $set: { status: 'revoked', revokedAt: now, mappingRecordDigest } },
        { session }
      );

      const sequence = await nextEventSequence(db, session);
      const previousEventDigest = await getLatestEventDigest(db, session);
      const eventCore = {
        eventId,
        sequence,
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
        previousEventDigest,
        createdAt: now
      };
      const eventDigest = computeRecordDigest(eventCore);
      await db.collection('owner_mapping_events').insertOne({ ...eventCore, eventDigest }, { session });

      await db.collection('owner_mapping_tx_fence').updateOne(
        { mappingId },
        { $inc: { fenceSeq: 1 }, $set: { status: 'revoked', updatedAt: now } },
        { session }
      );

      result = { mappingId, mappingRecordDigest, eventId, eventDigest, sequence };
    }, { ...D24_TX_OPTIONS });
    return Object.freeze({ ok: true, ...result });
  } finally {
    await session.endSession();
  }
}

/**
 * Atomic OD-2 recovery transaction: keeps prior revoked row terminal & immutable,
 * allocates a strictly new `mappingId`, and consumes TWO distinct `omac_` approvals.
 */
async function executeOd2RecoverMapping(client, db, {
  priorMappingId,
  newMappingId,
  parentOwnerId,
  papersUserId,
  originApproval,
  actionApproval,
  eventId = `ome_${crypto.randomUUID()}`,
  reason = 'OD-2 recovery to new mappingId',
  now = new Date().toISOString()
}) {
  assertApprovalRecord(originApproval, 'originApproval');
  assertApprovalRecord(actionApproval, 'actionApproval');
  if (priorMappingId === newMappingId) {
    throw new Error('Recovery MUST allocate a new mappingId distinct from priorMappingId.');
  }
  if (originApproval.approvalKind !== 'mapping-origin' || originApproval.action !== 'recovered') {
    throw new Error('originApproval must be mapping-origin/recovered.');
  }
  if (actionApproval.approvalKind !== 'lifecycle-action' || actionApproval.action !== 'recovered') {
    throw new Error('actionApproval must be lifecycle-action/recovered.');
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
      if (originApproval.approvalId === prior.originApprovalId || actionApproval.approvalId === prior.originApprovalId) {
        throw new Error('Prior revoked mapping creation approval cannot be reused for recovery.');
      }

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
      const mappingRecordDigest = computeRecordDigest(newCore);
      await db.collection('owner_mappings').insertOne({ ...newCore, mappingRecordDigest }, { session });

      const sequence = await nextEventSequence(db, session);
      const previousEventDigest = await getLatestEventDigest(db, session);
      const eventCore = {
        eventId,
        sequence,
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
        previousEventDigest,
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

      result = { mappingId: newMappingId, priorMappingId, mappingRecordDigest, eventId, eventDigest, sequence };
    }, { ...D24_TX_OPTIONS });
    return Object.freeze({ ok: true, ...result });
  } finally {
    await session.endSession();
  }
}

module.exports = {
  computeRecordDigest,
  executeOd2CreateMapping,
  executeOd2RevokeMapping,
  executeOd2RecoverMapping
};
