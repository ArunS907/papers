'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const mongoose = require('mongoose');

const { provisionD24CollectionsAndIndexes } = require('../server/services/d24/d24Provisioner');
const {
  executeOd2CreateMapping,
  executeOd2RevokeMapping,
  executeOd2RecoverMapping
} = require('../server/services/d24/od2Consumption');

const { MongoClient } = mongoose.mongo;
const MONGO_URI = process.env.GATE4_MONGO_URI || '';
const TEST_DB_NAME = `cognishelf_p43_synth_${crypto.randomBytes(4).toString('hex')}`;

function makeApproval(overrides = {}) {
  const id = crypto.randomUUID().slice(0, 8);
  return {
    consumptionId: `omac_${crypto.randomUUID()}`,
    approvalId: `appr_${id}`,
    approvalRef: `ref_${id}`,
    approvalKind: 'mapping-origin',
    action: 'created',
    digest: `sha256:${crypto.randomBytes(32).toString('hex')}`,
    authorityRef: 'auth-od2',
    authorityVersion: '2026-12',
    actorId: 'op-alice',
    approvedBy: ['approver-a', 'approver-b'],
    ...overrides
  };
}

test('Papers Phase 4.3 (live MongoDB replica set): D23 atomic omac_ consumption, concurrent E11000 race, revoke, and recovery to new mappingId', {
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

  const parentOwnerId = '11111111-1111-4111-8111-111111111111';
  const papersUserId = '507f1f77bcf86cd799439011';

  // 1. Concurrent approval race: strictly 1 succeeds, duplicate fails with E11000
  const sharedCreate = makeApproval({ approvalKind: 'mapping-origin', action: 'created' });
  const race = await Promise.allSettled([
    executeOd2CreateMapping(client, db, { mappingId: 'map-race-1', parentOwnerId, papersUserId, originApproval: sharedCreate }),
    executeOd2CreateMapping(client, db, { mappingId: 'map-race-2', parentOwnerId, papersUserId, originApproval: sharedCreate })
  ]);
  const fulfilled = race.filter((r) => r.status === 'fulfilled');
  const rejected = race.filter((r) => r.status === 'rejected');
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0].reason.code, 11000);
  assert.equal(await db.collection('owner_mappings').countDocuments({}), 1);
  assert.equal(await db.collection('owner_mapping_approval_consumptions').countDocuments({}), 1);

  const createdMappingId = fulfilled[0].value.mappingId;

  // 2. Reusing creation approval for revocation MUST fail
  await assert.rejects(
    () => executeOd2RevokeMapping(client, db, {
      mappingId: createdMappingId,
      actionApproval: makeApproval({
        approvalKind: 'lifecycle-action',
        action: 'revoked',
        approvalId: sharedCreate.approvalId
      })
    }),
    /creation approval/i
  );

  // 3. Valid atomic revocation (`active -> revoked`)
  const revokeApproval = makeApproval({ approvalKind: 'lifecycle-action', action: 'revoked' });
  const revRes = await executeOd2RevokeMapping(client, db, {
    mappingId: createdMappingId,
    actionApproval: revokeApproval,
    reason: 'Key rotation drill'
  });
  assert.equal(revRes.ok, true);
  assert.equal(revRes.sequence, 2);
  const revokedDoc = await db.collection('owner_mappings').findOne({ mappingId: createdMappingId });
  assert.equal(revokedDoc.status, 'revoked');

  // 4. Recovery reusing old mappingId MUST fail
  const recOrigin = makeApproval({ approvalKind: 'mapping-origin', action: 'recovered' });
  const recAction = makeApproval({ approvalKind: 'lifecycle-action', action: 'recovered' });
  await assert.rejects(
    () => executeOd2RecoverMapping(client, db, {
      priorMappingId: createdMappingId,
      newMappingId: createdMappingId,
      parentOwnerId,
      papersUserId,
      originApproval: recOrigin,
      actionApproval: recAction
    }),
    /distinct from priorMappingId/i
  );

  // 5. Recovery reusing same approval for origin and action MUST fail
  await assert.rejects(
    () => executeOd2RecoverMapping(client, db, {
      priorMappingId: createdMappingId,
      newMappingId: 'map-rec-new',
      parentOwnerId,
      papersUserId,
      originApproval: recOrigin,
      actionApproval: { ...recAction, approvalId: recOrigin.approvalId }
    }),
    /distinct origin and lifecycle-action/i
  );

  // 6. Valid atomic recovery allocates new mappingId, leaves prior revoked row intact, chains eventDigest
  const recRes = await executeOd2RecoverMapping(client, db, {
    priorMappingId: createdMappingId,
    newMappingId: 'map-rec-new',
    parentOwnerId,
    papersUserId,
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
});
