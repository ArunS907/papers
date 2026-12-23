'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const mongoose = require('mongoose');

const {
  D24_TX_OPTIONS,
  D24_COLLECTIONS,
  D24_ROLE_NAMES,
  buildCustomRoleDefinitions,
  normalizeRoleGrantsFromRolesInfo,
  evaluateD24Preflight
} = require('../server/services/d24/d24Manifest');
const {
  provisionD24CollectionsAndIndexes,
  provisionD24Roles,
  verifyD24Database
} = require('../server/services/d24/d24Provisioner');

const { MongoClient } = mongoose.mongo;

const MONGO_URI = process.env.GATE4_MONGO_URI || '';
const TEST_DB_NAME = `cognishelf_p42_synth_${crypto.randomBytes(4).toString('hex')}`;

function withDb(uri, dbName) {
  const url = new URL(uri);
  url.pathname = `/${dbName}`;
  return url.toString();
}

function withCreds(uri, user, pass, authSourceDb) {
  const url = new URL(uri);
  url.username = user;
  url.password = pass;
  url.pathname = `/${authSourceDb}`;
  url.searchParams.set('authSource', authSourceDb);
  return url.toString();
}

test('Papers Phase 4.2 (unit): D24 manifest defines 14 collections, valid custom role definitions, and parity normalization', () => {
  assert.equal(D24_COLLECTIONS.length, 14);
  assert.equal(D24_ROLE_NAMES.length, 6);
  const defs = buildCustomRoleDefinitions('papers_synth_check');
  assert.equal(Object.keys(defs).length, 6);
  assert.deepEqual(
    defs.papers_ctrl_epoch.privileges.find((p) => p.resource.collection === 'operation_logs'),
    undefined
  );
  assert.deepEqual(
    defs.papers_wa_runtime.privileges.find((p) => p.resource.collection === 'operation_logs').actions,
    ['find', 'insert']
  );
  assert.deepEqual(
    defs.papers_wa_runtime.privileges.find((p) => p.resource.collection === 'admission_claims').actions,
    ['find']
  );
  assert.deepEqual(
    defs.papers_wa_runtime.privileges.find((p) => p.resource.collection === 'maintenance_admission_gate').actions,
    ['find']
  );
  const normalized = normalizeRoleGrantsFromRolesInfo(Object.values(defs), 'papers_synth_check');
  assert.deepEqual(normalized.papers_ddl_admin, {});
  const leakyDdl = normalizeRoleGrantsFromRolesInfo([
    {
      role: 'papers_ddl_admin',
      privileges: [
        { resource: { db: 'papers_synth_check', collection: '' }, actions: ['createIndex'] },
        { resource: { db: 'papers_synth_check', collection: 'operation_logs' }, actions: ['find'] }
      ]
    }
  ], 'papers_synth_check');
  assert.deepEqual(leakyDdl.papers_ddl_admin, { operation_logs: ['find'] });
  assert.throws(() => buildCustomRoleDefinitions('bad.db/name'), TypeError);

  // Fail closed on empty snapshot
  const empty = evaluateD24Preflight({});
  assert.equal(empty.ready, false);
  assert.equal(empty.status, 503);
});

test('Papers Phase 4.2 (H-1/H-2/H-3 regressions): rejects inherited roles/privileges, cross-DB/cluster scopes across all 6 roles, malformed metadata, and WA wildcard/extra domain actions', () => {
  const dbName = 'papers_audit_db';
  const makeIndexes = () => {
    const out = {};
    for (const col of D24_COLLECTIONS) {
      out[col.name] = [
        { name: '_id_', key: { _id: 1 } },
        ...col.indexes.map((i) => ({
          name: i.name,
          key: { ...i.key },
          unique: true,
          ...(i.partialFilterExpression ? { partialFilterExpression: { ...i.partialFilterExpression } } : {})
        }))
      ];
    }
    return out;
  };
  const evalWithRoles = (rolesInfoDocs) => evaluateD24Preflight({
    hello: { isWritablePrimary: true, setName: 'rs0', logicalSessionTimeoutMinutes: 30 },
    shardedCollections: [],
    indexesByCollection: makeIndexes(),
    roleGrants: normalizeRoleGrantsFromRolesInfo(rolesInfoDocs, dbName),
    txProbeOk: true
  });
  const baseDocs = () => Object.values(buildCustomRoleDefinitions(dbName)).map((d) => ({
    ...d,
    privileges: d.privileges.map((p) => ({ resource: { ...p.resource }, actions: [...p.actions] })),
    inheritedPrivileges: [],
    roles: []
  }));

  // Valid baseline passes
  assert.equal(evalWithRoles(baseDocs()).ready, true);

  // H-1: readWrite inherited from D24 db
  const h1ReadWrite = baseDocs().map((d) => (d.role === 'papers_ctrl_epoch'
    ? { ...d, roles: [{ role: 'readWrite', db: dbName }], inheritedPrivileges: [{ resource: { db: dbName, collection: 'operation_logs' }, actions: ['find', 'update', 'remove'] }] }
    : d));
  assert.equal(evalWithRoles(h1ReadWrite).status, 503);

  // H-1: dbAdmin inherited privileges
  const h1DbAdmin = baseDocs().map((d) => (d.role === 'offline_od2'
    ? { ...d, roles: [{ role: 'dbAdmin', db: dbName }], inheritedPrivileges: [{ resource: { db: dbName, collection: '' }, actions: ['dropDatabase', 'collMod'] }] }
    : d));
  assert.equal(evalWithRoles(h1DbAdmin).status, 503);

  // H-1: root / cluster inherited privileges
  const h1Root = baseDocs().map((d) => (d.role === 'checkpoint_publisher'
    ? { ...d, roles: [{ role: 'root', db: 'admin' }], inheritedPrivileges: [{ resource: { cluster: true }, actions: ['anyAction'] }] }
    : d));
  assert.equal(evalWithRoles(h1Root).status, 503);

  // H-1: non-empty `roles` even with empty inheritedPrivileges
  const h1RolesOnly = baseDocs().map((d) => (d.role === 'offline_key_tool'
    ? { ...d, roles: [{ role: 'read', db: dbName }], inheritedPrivileges: [] }
    : d));
  assert.equal(evalWithRoles(h1RolesOnly).status, 503);

  // H-1: unexpected inheritedPrivileges even with empty `roles`
  const h1InheritedOnly = baseDocs().map((d) => (d.role === 'papers_wa_runtime'
    ? { ...d, inheritedPrivileges: [{ resource: { db: dbName, collection: 'operation_logs' }, actions: ['update'] }] }
    : d));
  assert.equal(evalWithRoles(h1InheritedOnly).status, 503);

  // H-1: malformed / missing rolesInfo metadata fails closed
  assert.equal(evalWithRoles(null).status, 503);
  assert.equal(evalWithRoles([{ bad: true }]).status, 503);
  const h1MissingPrivs = baseDocs().map((d) => (d.role === 'papers_ctrl_epoch' ? { role: d.role, roles: [] } : d));
  assert.equal(evalWithRoles(h1MissingPrivs).status, 503);
  const h1BadRolesField = baseDocs().map((d) => (d.role === 'papers_ctrl_epoch' ? { ...d, roles: 'readWrite' } : d));
  assert.equal(evalWithRoles(h1BadRolesField).status, 503);

  // H-2: cross-DB, empty-db, cluster, and malformed resource scopes rejected across ALL 6 roles
  for (const roleName of D24_ROLE_NAMES) {
    const emptyDb = baseDocs().map((d) => (d.role === roleName
      ? { ...d, privileges: [...d.privileges, { resource: { db: '', collection: '' }, actions: ['find'] }] }
      : d));
    assert.equal(evalWithRoles(emptyDb).status, 503, `H-2 empty db should fail for ${roleName}`);

    const adminDb = baseDocs().map((d) => (d.role === roleName
      ? { ...d, privileges: [...d.privileges, { resource: { db: 'admin', collection: 'system.users' }, actions: ['find'] }] }
      : d));
    assert.equal(evalWithRoles(adminDb).status, 503, `H-2 admin db should fail for ${roleName}`);

    const configDb = baseDocs().map((d) => (d.role === roleName
      ? { ...d, privileges: [...d.privileges, { resource: { db: 'config', collection: 'collections' }, actions: ['find'] }] }
      : d));
    assert.equal(evalWithRoles(configDb).status, 503, `H-2 config db should fail for ${roleName}`);

    const clusterScope = baseDocs().map((d) => (d.role === roleName
      ? { ...d, privileges: [...d.privileges, { resource: { cluster: true }, actions: ['listDatabases'] }] }
      : d));
    assert.equal(evalWithRoles(clusterScope).status, 503, `H-2 cluster scope should fail for ${roleName}`);

    const badResource = baseDocs().map((d) => (d.role === roleName
      ? { ...d, privileges: [...d.privileges, { resource: 'invalid', actions: ['find'] }] }
      : d));
    assert.equal(evalWithRoles(badResource).status, 503, `H-2 malformed resource should fail for ${roleName}`);

    const badActions = baseDocs().map((d) => (d.role === roleName
      ? { ...d, privileges: [...d.privileges, { resource: { db: dbName, collection: 'papers' }, actions: 'find' }] }
      : d));
    assert.equal(evalWithRoles(badActions).status, 503, `H-2 malformed actions should fail for ${roleName}`);
  }

  // H-3: papers_wa_runtime wildcard '*', extra destructive domain action, unknown collection, missing action, duplicate action
  const baseGrants = () => normalizeRoleGrantsFromRolesInfo(baseDocs(), dbName);
  const evalGrants = (roleGrants) => evaluateD24Preflight({
    hello: { isWritablePrimary: true, setName: 'rs0', logicalSessionTimeoutMinutes: 30 },
    shardedCollections: [],
    indexesByCollection: makeIndexes(),
    roleGrants,
    txProbeOk: true
  });
  const waWildcard = baseGrants();
  waWildcard.papers_wa_runtime['*'] = ['dropDatabase', 'createUser'];
  assert.equal(evalGrants(waWildcard).status, 503);

  const waDropCol = baseGrants();
  waDropCol.papers_wa_runtime.papers = ['find', 'insert', 'update', 'remove', 'dropCollection'];
  assert.equal(evalGrants(waDropCol).status, 503);

  const waUnknownCol = baseGrants();
  waUnknownCol.papers_wa_runtime.sessions = ['find'];
  assert.equal(evalGrants(waUnknownCol).status, 503);

  const waMissingAct = baseGrants();
  waMissingAct.papers_wa_runtime.reminders = ['find', 'insert'];
  assert.equal(evalGrants(waMissingAct).status, 503);

  const waDupAct = baseGrants();
  waDupAct.papers_wa_runtime.papers = ['find', 'find', 'insert', 'update', 'remove'];
  assert.equal(evalGrants(waDupAct).status, 503);

  const waBadMap = baseGrants();
  waBadMap.papers_wa_runtime = 'not-a-map';
  assert.equal(evalGrants(waBadMap).status, 503);
});

test('Papers Phase 4.2 (live MongoDB replica set): D24 provisioning, index tamper detection, majority tx/rollback, and negative RBAC', {
  skip: !MONGO_URI ? 'Set GATE4_MONGO_URI to an auth-enabled disposable replica set to run live MongoDB D24 tests' : false
}, async (t) => {
  const adminClient = new MongoClient(MONGO_URI, { serverSelectionTimeoutMS: 5000 });
  await adminClient.connect();
  const db = adminClient.db(TEST_DB_NAME);

  const syntheticPass = 'SynthRolePass_2026!';
  const createdUsers = [];

  t.after(async () => {
    for (const u of createdUsers) {
      try {
        await db.command({ dropUser: u });
      } catch {
        // ignore cleanup error
      }
    }
    try {
      await db.dropDatabase();
    } catch {
      // ignore cleanup error
    }
    await adminClient.close();
  });

  // 1. Idempotent provisioning (run twice to verify idempotency)
  const prov1 = await provisionD24CollectionsAndIndexes(db, { includeOptionalIndexes: true });
  assert.equal(prov1.createdCollections.length, 14);
  assert.ok(prov1.ensuredSingletons.includes('audit_sequence:audit_checkpoint'));
  assert.ok(prov1.ensuredSingletons.includes('maintenance_admission_gate:admission_gate'));
  assert.ok(prov1.ensuredSingletons.includes('maintenance_epoch_fence:fence'));

  const prov2 = await provisionD24CollectionsAndIndexes(db, { includeOptionalIndexes: true });
  assert.equal(prov2.createdCollections.length, 0);

  const roles1 = await provisionD24Roles(db);
  assert.equal(roles1.created.length, 6);
  const roles2 = await provisionD24Roles(db);
  assert.equal(roles2.updated.length, 6);

  // 2. Live read-only D24 verification passes (200 D24_PREFLIGHT_OK)
  const okReport = await verifyD24Database(db, { client: adminClient, runTxProbe: true });
  assert.equal(okReport.ready, true, JSON.stringify(okReport.violations));
  assert.equal(okReport.status, 200);
  assert.equal(okReport.code, 'D24_PREFLIGHT_OK');

  // 3. Create synthetic users bound strictly to each custom role and run negative RBAC checks
  const testRoles = ['papers_wa_runtime', 'papers_ctrl_epoch', 'offline_key_tool', 'checkpoint_publisher', 'offline_od2'];
  for (const role of testRoles) {
    const user = `u_${role}`;
    await db.command({
      createUser: user,
      pwd: syntheticPass,
      roles: [{ role, db: TEST_DB_NAME }]
    });
    createdUsers.push(user);
  }

  async function expectUnauthorized(fn, label) {
    let failed = false;
    try {
      await fn();
    } catch (err) {
      failed = err && (err.code === 13 || err.codeName === 'Unauthorized' || /not authorized/i.test(err.message));
      assert.equal(failed, true, `${label}: expected Unauthorized (13), got ${err?.code}/${err?.codeName}: ${err?.message}`);
    }
    assert.equal(failed, true, `${label}: operation unexpectedly succeeded!`);
  }

  // papers_wa_runtime RBAC
  const waClient = new MongoClient(withCreds(MONGO_URI, 'u_papers_wa_runtime', syntheticPass, TEST_DB_NAME));
  await waClient.connect();
  const waDb = waClient.db(TEST_DB_NAME);
  try {
    await waDb.collection('operation_logs').insertOne({
      idempotencyKey: 'task-1:0:0123456789abcdef',
      operationId: 'op-1',
      parentOwnerId: 'owner-1',
      taskId: 'task-1',
      stepIndex: 0,
      status: 'COMMITTED'
    });
    await expectUnauthorized(
      () => waDb.collection('operation_logs').updateOne({ operationId: 'op-1' }, { $set: { status: 'MUTATED' } }),
      'WA update operation_logs'
    );
    await expectUnauthorized(
      () => waDb.collection('operation_logs').deleteOne({ operationId: 'op-1' }),
      'WA delete operation_logs'
    );
    await expectUnauthorized(
      () => waDb.collection('admission_claims').insertOne({ claimId: 'c-1' }),
      'WA insert admission_claims'
    );
    await expectUnauthorized(
      () => waDb.collection('maintenance_admission_gate').updateOne({ _id: 'admission_gate' }, { $set: { state: 'CLOSED' } }),
      'WA update maintenance_admission_gate'
    );
    // WA can CRUD domain collection `papers`
    await waDb.collection('papers').insertOne({ title: 'WA Domain Paper', owner: 'owner-1' });
    await waDb.collection('papers').deleteOne({ title: 'WA Domain Paper' });
  } finally {
    await waClient.close();
  }

  // papers_ctrl_epoch (Supervisor) RBAC
  const ctrlClient = new MongoClient(withCreds(MONGO_URI, 'u_papers_ctrl_epoch', syntheticPass, TEST_DB_NAME));
  await ctrlClient.connect();
  const ctrlDb = ctrlClient.db(TEST_DB_NAME);
  try {
    await expectUnauthorized(
      () => ctrlDb.collection('operation_logs').findOne({}),
      'Supervisor find operation_logs'
    );
    await expectUnauthorized(
      () => ctrlDb.collection('papers').findOne({}),
      'Supervisor find domain papers'
    );
    await expectUnauthorized(
      () => ctrlDb.collection('userpapers').insertOne({ title: 'Forbidden' }),
      'Supervisor insert domain userpapers'
    );
    // Supervisor CAN insert admission_claims & update maintenance_admission_gate
    await ctrlDb.collection('admission_claims').insertOne({
      claimId: 'claim-1',
      grantId: 'grant-1',
      claimAuthId: 'oca_11111111-1111-4111-8111-111111111111',
      claimAuthJti: 'jti-1',
      opAuthId: 'opa_11111111-1111-4111-8111-111111111111',
      opAuthJti: 'jti-2',
      operationId: 'op-claim-1'
    });
    await ctrlDb.collection('maintenance_admission_gate').updateOne(
      { _id: 'admission_gate' },
      { $set: { state: 'OPEN' } }
    );
  } finally {
    await ctrlClient.close();
  }

  // offline_key_tool RBAC
  const keyClient = new MongoClient(withCreds(MONGO_URI, 'u_offline_key_tool', syntheticPass, TEST_DB_NAME));
  await keyClient.connect();
  try {
    const keyDb = keyClient.db(TEST_DB_NAME);
    await keyDb.collection('recovery_signing_keys').insertOne({ kid: 'rsk-1', status: 'active' });
    await expectUnauthorized(() => keyDb.collection('operation_logs').findOne({}), 'offline_key_tool find operation_logs');
  } finally {
    await keyClient.close();
  }

  // checkpoint_publisher RBAC
  const pubClient = new MongoClient(withCreds(MONGO_URI, 'u_checkpoint_publisher', syntheticPass, TEST_DB_NAME));
  await pubClient.connect();
  try {
    const pubDb = pubClient.db(TEST_DB_NAME);
    await pubDb.collection('audit_checkpoint_outbox').findOne({});
    await expectUnauthorized(() => pubDb.collection('owner_mappings').findOne({}), 'checkpoint_publisher find owner_mappings');
  } finally {
    await pubClient.close();
  }

  // offline_od2 RBAC
  const od2Client = new MongoClient(withCreds(MONGO_URI, 'u_offline_od2', syntheticPass, TEST_DB_NAME));
  await od2Client.connect();
  try {
    const od2Db = od2Client.db(TEST_DB_NAME);
    await od2Db.collection('owner_mapping_approval_consumptions').insertOne({
      consumptionId: 'omac_1',
      approvalId: 'appr_1',
      approvalRef: 'ref_1',
      eventId: 'evt_1',
      approvalKind: 'create'
    });
    await expectUnauthorized(() => od2Db.collection('papers').findOne({}), 'offline_od2 find papers');
  } finally {
    await od2Client.close();
  }

  // 4. Majority transaction commit + rollback + E11000 idempotency test
  const txSession = adminClient.startSession();
  try {
    txSession.startTransaction({ ...D24_TX_OPTIONS });
    await db.collection('papers').insertOne({ title: 'Rollback Test Paper' }, { session: txSession });
    await db.collection('operation_logs').insertOne({
      idempotencyKey: 'task-rb:0:0123456789abcdef',
      operationId: 'op-rb',
      parentOwnerId: 'owner-1',
      taskId: 'task-rb',
      stepIndex: 0
    }, { session: txSession });
    await txSession.abortTransaction();
  } finally {
    await txSession.endSession();
  }
  assert.equal(await db.collection('papers').countDocuments({ title: 'Rollback Test Paper' }), 0);
  assert.equal(await db.collection('operation_logs').countDocuments({ operationId: 'op-rb' }), 0);

  // Duplicate idempotencyKey raises E11000
  await assert.rejects(
    () => db.collection('operation_logs').insertOne({
      idempotencyKey: 'task-1:0:0123456789abcdef',
      operationId: 'op-dup',
      parentOwnerId: 'owner-1',
      taskId: 'task-dup',
      stepIndex: 1
    }),
    (err) => err && err.code === 11000
  );

  // 5. Index tampering / TTL triggers fail-closed 503
  await db.collection('admission_claims').dropIndex('uniq_ac_claimAuthId');
  const missingIdxReport = await verifyD24Database(db, { client: adminClient, runTxProbe: true });
  assert.equal(missingIdxReport.ready, false);
  assert.equal(missingIdxReport.status, 503);
  assert.ok(missingIdxReport.violations.some((v) => v.target === 'admission_claims.uniq_ac_claimAuthId'));

  // Re-create mandatory index + add forbidden TTL index
  await db.collection('admission_claims').createIndex({ claimAuthId: 1 }, { name: 'uniq_ac_claimAuthId', unique: true });
  await db.collection('operation_logs').createIndex({ createdAt: 1 }, { name: 'idx_forbidden_ttl', expireAfterSeconds: 60 });
  const ttlReport = await verifyD24Database(db, { client: adminClient, runTxProbe: true });
  assert.equal(ttlReport.ready, false);
  assert.equal(ttlReport.status, 503);
  assert.ok(ttlReport.violations.some((v) => v.category === 'ttl'));

  await db.collection('operation_logs').dropIndex('idx_forbidden_ttl');
  const restored = await verifyD24Database(db, { client: adminClient, runTxProbe: true });
  assert.equal(restored.ready, true, JSON.stringify(restored.violations));
  assert.equal(restored.status, 200);
});

// Keep helper referenced for future URI checks
void withDb;
