'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const mongoose = require('mongoose');

const { provisionD24CollectionsAndIndexes } = require('../server/services/d24/d24Provisioner');
const {
  APPROVAL_PAYLOAD_VERSION_DUAL,
  APPROVAL_PAYLOAD_VERSION_SINGLE,
  ANTI_ROLLBACK_TIER_2,
  computeApprovalPayloadDigest,
  validateApprovalRecord,
  executeOd2CreateMapping,
  executeOd2RevokeMapping,
  executeOd2RecoverMapping
} = require('../server/services/d24/od2Consumption');

const { MongoClient } = mongoose.mongo;
const MONGO_URI = process.env.GATE4_MONGO_URI || '';
const TEST_DB_NAME = `cognishelf_p43_synth_${crypto.randomBytes(4).toString('hex')}`;

const OWNER_UUID = '11111111-1111-4111-8111-111111111111';
const OTHER_UUID = '22222222-2222-4222-8222-222222222222';
const PAPERS_OID = '507f1f77bcf86cd799439011';
const OTHER_OID = '507f1f77bcf86cd799439022';

const ENABLED_POLICY = Object.freeze({
  exceptionEnabled: true,
  allowedProfile: APPROVAL_PAYLOAD_VERSION_SINGLE,
  policySeq: 1,
  residualRiskAckRef: 'risk-ack-dec3',
  antiRollbackTier: ANTI_ROLLBACK_TIER_2
});

function makeApproval({
  approvalKind = 'mapping-origin',
  action = 'created',
  mappingId = 'map-1',
  priorMappingId = null,
  priorMappingDigest = null,
  expectedPriorStatus = 'absent',
  resultingStatus = 'active',
  parentOwnerId = OWNER_UUID,
  papersUserId = PAPERS_OID,
  payloadVersion = APPROVAL_PAYLOAD_VERSION_DUAL,
  approvedBy = ['approver-a', 'approver-b'],
  approvalId = `appr_${crypto.randomUUID().slice(0, 8)}`,
  approvalRef = `ref_${crypto.randomUUID().slice(0, 8)}`,
  consumptionId = `omac_${crypto.randomUUID()}`,
  authorityRef = 'auth-od2',
  authorityVersion = '2026-12',
  actorId = 'op-alice'
} = {}) {
  const payload = {
    payloadVersion,
    approvalKind,
    approvalId,
    action,
    mappingId,
    priorMappingId,
    priorMappingDigest,
    expectedPriorStatus,
    resultingStatus,
    parentOwnerId,
    papersUserId,
    authorityRef,
    authorityVersion,
    actorId,
    approvedBy
  };
  return {
    consumptionId,
    approvalId,
    approvalRef,
    approvalKind,
    action,
    digest: computeApprovalPayloadDigest(payload),
    authorityRef,
    authorityVersion,
    actorId,
    approvedBy,
    payload
  };
}

test('Papers Phase 4.3 (H-1 / M-3 unit): independently enforces D22 payload, digest, approver/policy rules, bindings, and omac_<uuidv4> grammar', () => {
  const valid = makeApproval({ mappingId: 'map-u1' });
  assert.match(validateApprovalRecord(valid, 'origin', {
    expectedKind: 'mapping-origin',
    expectedAction: 'created',
    expectedMappingId: 'map-u1',
    expectedParentOwnerId: OWNER_UUID,
    expectedPapersUserId: PAPERS_OID
  }), /^sha256:[0-9a-f]{64}$/);

  const opts = {
    expectedKind: 'mapping-origin',
    expectedAction: 'created',
    expectedMappingId: 'map-u1',
    expectedParentOwnerId: OWNER_UUID,
    expectedPapersUserId: PAPERS_OID
  };

  // Invalid omac_ grammar / non-UUIDv4
  assert.throws(() => validateApprovalRecord({ ...valid, consumptionId: 'omac_not-a-uuid' }, 'origin', opts), /omac_<uuidv4>/);
  // Invalid / mismatched digest
  assert.throws(() => validateApprovalRecord({ ...valid, digest: 'bad-digest' }, 'origin', opts), /sha256/);
  assert.throws(() => validateApprovalRecord({ ...valid, digest: `sha256:${'0'.repeat(64)}` }, 'origin', opts), /does not match recomputed/);
  // Missing payload
  assert.throws(() => validateApprovalRecord({ ...valid, payload: null }, 'origin', opts), /payload/);
  // Single approver under standard v1
  const singleV1 = makeApproval({ mappingId: 'map-u1', approvedBy: ['solo'] });
  assert.throws(() => validateApprovalRecord(singleV1, 'origin', opts), /at least 2 distinct approvers/);
  // Unsorted / duplicate approvers
  const unsorted = makeApproval({ mappingId: 'map-u1', approvedBy: ['z-app', 'a-app'] });
  assert.throws(() => validateApprovalRecord(unsorted, 'origin', opts), /strictly sorted/);
  const dup = makeApproval({ mappingId: 'map-u1', approvedBy: ['a-app', 'a-app'] });
  assert.throws(() => validateApprovalRecord(dup, 'origin', opts), /strictly sorted/);
  // Single-person exception requires enabled policy
  const singleExc = makeApproval({ mappingId: 'map-u1', payloadVersion: APPROVAL_PAYLOAD_VERSION_SINGLE, approvedBy: ['solo'] });
  assert.throws(() => validateApprovalRecord(singleExc, 'origin', opts), /policy/);
  assert.throws(() => validateApprovalRecord(singleExc, 'origin', { ...opts, policy: { ...ENABLED_POLICY, exceptionEnabled: false } }), /exceptionEnabled/);
  assert.throws(() => validateApprovalRecord(singleExc, 'origin', { ...opts, policy: { ...ENABLED_POLICY, residualRiskAckRef: '' } }), /residualRiskAckRef/);
  assert.match(validateApprovalRecord(singleExc, 'origin', { ...opts, policy: ENABLED_POLICY }), /^sha256:/);
  // Cross-owner / cross-user / cross-mapping binding substitution
  assert.throws(() => validateApprovalRecord(valid, 'origin', { ...opts, expectedParentOwnerId: OTHER_UUID }), /parentOwnerId/);
  assert.throws(() => validateApprovalRecord(valid, 'origin', { ...opts, expectedPapersUserId: OTHER_OID }), /papersUserId/);
  assert.throws(() => validateApprovalRecord(valid, 'origin', { ...opts, expectedMappingId: 'map-other' }), /mappingId/);
});

test('Papers Phase 4.3 (live MongoDB replica set): H-1/M-2/M-3 atomic omac_ consumption, concurrent E11000 race, revoke, recovery, and event-chain tamper detection', {
  skip: !MONGO_URI ? 'Set GATE4_MONGO_URI to an auth-enabled disposable replica set to run live Phase 4.3 tests' : false
}, async (t) => {
  const client = new MongoClient(MONGO_URI, { serverSelectionTimeoutMS: 5000 });
  await client.connect();
  const db = client.db(TEST_DB_NAME);

  t.after(async () => {
    try { await db.dropDatabase(); } catch { /* ignore */ }
    await client.close();
  });

  await provisionD24CollectionsAndIndexes(db);

  // 1. Concurrent approval race: strictly 1 succeeds, duplicate fails with E11000, zero partial rows
  const sharedCreate1 = makeApproval({ mappingId: 'map-race-1' });
  const sharedCreate2 = { ...sharedCreate1, payload: { ...sharedCreate1.payload, mappingId: 'map-race-2' } };
  sharedCreate2.digest = computeApprovalPayloadDigest(sharedCreate2.payload);

  const race = await Promise.allSettled([
    executeOd2CreateMapping(client, db, { mappingId: 'map-race-1', parentOwnerId: OWNER_UUID, papersUserId: PAPERS_OID, originApproval: sharedCreate1 }),
    executeOd2CreateMapping(client, db, { mappingId: 'map-race-2', parentOwnerId: OWNER_UUID, papersUserId: PAPERS_OID, originApproval: sharedCreate2 })
  ]);
  const fulfilled = race.filter((r) => r.status === 'fulfilled');
  const rejected = race.filter((r) => r.status === 'rejected');
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0].reason.code, 11000);
  assert.equal(await db.collection('owner_mappings').countDocuments({}), 1);
  assert.equal(await db.collection('owner_mapping_approval_consumptions').countDocuments({}), 1);

  const createdMappingId = fulfilled[0].value.mappingId;
  const createdDigest = fulfilled[0].value.mappingRecordDigest;

  // 2. Reusing creation approval for revocation MUST fail (zero extra consumption/event)
  await assert.rejects(
    () => executeOd2RevokeMapping(client, db, {
      mappingId: createdMappingId,
      actionApproval: makeApproval({
        approvalKind: 'lifecycle-action',
        action: 'revoked',
        approvalId: sharedCreate1.approvalId,
        mappingId: createdMappingId,
        priorMappingId: createdMappingId,
        priorMappingDigest: createdDigest,
        expectedPriorStatus: 'active',
        resultingStatus: 'revoked'
      })
    }),
    /creation approval/i
  );

  // 3. Valid atomic revocation (`active -> revoked`)
  const revokeApproval = makeApproval({
    approvalKind: 'lifecycle-action',
    action: 'revoked',
    mappingId: createdMappingId,
    priorMappingId: createdMappingId,
    priorMappingDigest: createdDigest,
    expectedPriorStatus: 'active',
    resultingStatus: 'revoked'
  });
  const revRes = await executeOd2RevokeMapping(client, db, {
    mappingId: createdMappingId,
    actionApproval: revokeApproval,
    reason: 'Key rotation drill'
  });
  assert.equal(revRes.ok, true);
  assert.equal(revRes.sequence, 2);
  const revokedDoc = await db.collection('owner_mappings').findOne({ mappingId: createdMappingId });
  assert.equal(revokedDoc.status, 'revoked');

  // 4. Duplicate revocation fails closed
  await assert.rejects(
    () => executeOd2RevokeMapping(client, db, {
      mappingId: createdMappingId,
      actionApproval: makeApproval({
        approvalKind: 'lifecycle-action',
        action: 'revoked',
        mappingId: createdMappingId,
        priorMappingId: createdMappingId,
        priorMappingDigest: revokedDoc.mappingRecordDigest,
        expectedPriorStatus: 'active',
        resultingStatus: 'revoked'
      })
    }),
    /not active/i
  );

  // 5. Cross-owner recovery MUST fail closed
  const recOriginBadOwner = makeApproval({
    approvalKind: 'mapping-origin',
    action: 'recovered',
    mappingId: 'map-rec-new',
    priorMappingId: createdMappingId,
    priorMappingDigest: revokedDoc.mappingRecordDigest,
    parentOwnerId: OTHER_UUID
  });
  const recActionBadOwner = makeApproval({
    approvalKind: 'lifecycle-action',
    action: 'recovered',
    mappingId: 'map-rec-new',
    priorMappingId: createdMappingId,
    priorMappingDigest: revokedDoc.mappingRecordDigest,
    parentOwnerId: OTHER_UUID
  });
  await assert.rejects(
    () => executeOd2RecoverMapping(client, db, {
      priorMappingId: createdMappingId,
      newMappingId: 'map-rec-new',
      parentOwnerId: OTHER_UUID,
      papersUserId: PAPERS_OID,
      originApproval: recOriginBadOwner,
      actionApproval: recActionBadOwner
    }),
    /owner pair must match/i
  );

  // 6. Valid atomic recovery allocates new mappingId, leaves prior revoked row intact, chains eventDigest
  const recOrigin = makeApproval({
    approvalKind: 'mapping-origin',
    action: 'recovered',
    mappingId: 'map-rec-new',
    priorMappingId: createdMappingId,
    priorMappingDigest: revokedDoc.mappingRecordDigest
  });
  const recAction = makeApproval({
    approvalKind: 'lifecycle-action',
    action: 'recovered',
    mappingId: 'map-rec-new',
    priorMappingId: createdMappingId,
    priorMappingDigest: revokedDoc.mappingRecordDigest
  });
  const recRes = await executeOd2RecoverMapping(client, db, {
    priorMappingId: createdMappingId,
    newMappingId: 'map-rec-new',
    parentOwnerId: OWNER_UUID,
    papersUserId: PAPERS_OID,
    originApproval: recOrigin,
    actionApproval: recAction
  });
  assert.equal(recRes.ok, true);
  assert.equal(recRes.sequence, 3);
  assert.equal(await db.collection('owner_mappings').countDocuments({ status: 'revoked' }), 1);
  assert.equal(await db.collection('owner_mappings').countDocuments({ status: 'active' }), 1);
  assert.equal(await db.collection('owner_mapping_approval_consumptions').countDocuments({}), 4);

  const events = await db.collection('owner_mapping_events').find({}).sort({ sequence: 1 }).toArray();
  assert.equal(events.length, 3);
  assert.equal(events[0].previousEventDigest, null);
  assert.equal(events[1].previousEventDigest, events[0].eventDigest);
  assert.equal(events[2].previousEventDigest, events[1].eventDigest);

  // 7. M-2: Tampered prior event in DB MUST abort subsequent revocation with zero partial writes
  await db.collection('owner_mapping_events').updateOne({ sequence: 3 }, { $set: { reason: 'TAMPERED_REASON' } });
  const revNew = await db.collection('owner_mappings').findOne({ mappingId: 'map-rec-new' });
  await assert.rejects(
    () => executeOd2RevokeMapping(client, db, {
      mappingId: 'map-rec-new',
      actionApproval: makeApproval({
        approvalKind: 'lifecycle-action',
        action: 'revoked',
        mappingId: 'map-rec-new',
        priorMappingId: 'map-rec-new',
        priorMappingDigest: revNew.mappingRecordDigest,
        expectedPriorStatus: 'active',
        resultingStatus: 'revoked'
      })
    }),
    /prior eventDigest mismatch/i
  );
  assert.equal(await db.collection('owner_mapping_events').countDocuments({}), 3);
  assert.equal(await db.collection('owner_mapping_approval_consumptions').countDocuments({}), 4);
  assert.equal((await db.collection('owner_mappings').findOne({ mappingId: 'map-rec-new' })).status, 'active');
});
