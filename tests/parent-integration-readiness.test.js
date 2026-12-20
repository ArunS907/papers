const test = require('node:test');
const assert = require('node:assert/strict');
const { Types } = require('mongoose');

const { validateEnvironment, ConfigurationError } = require('../server/config/environment');
const { createStorageAdapter } = require('../server/config/storageAdapter');
const {
  IDENTITY_CONTRACT,
  createIdentityResolver
} = require('../server/middleware/identityContext');
const {
  REQUIRED_ENTITLEMENT,
  evaluateModuleAccess,
  assertRecordOwnership,
  buildOwnershipQuery
} = require('../server/services/authorization/moduleAuthorization');

test('identity contract documents standalone vs deferred parent provider and fails closed on parent mode', () => {
  assert.deepEqual(IDENTITY_CONTRACT.standaloneProviders, ['passport', 'development']);
  assert.deepEqual(IDENTITY_CONTRACT.deferredProviders, ['parent']);
  assert.equal(IDENTITY_CONTRACT.requiredEntitlement, REQUIRED_ENTITLEMENT);

  assert.throws(
    () => createIdentityResolver({ identityProvider: 'parent' }),
    /not implemented; fail-closed/
  );

  assert.throws(
    () => validateEnvironment({
      MONGODB_URI: 'mongodb://127.0.0.1:27017/papers',
      SESSION_SECRET: 'test-session-secret',
      IDENTITY_PROVIDER: 'parent'
    }),
    ConfigurationError
  );
});

test('storage adapter separates standalone vs parent-injected connection ownership without opening a second connection', async () => {
  let connectCalls = 0;
  const fakeStandaloneConn = { readyState: 1, name: 'papers_standalone', getClient: () => ({}) };
  const standalone = createStorageAdapter({
    connect: async () => {
      connectCalls += 1;
      return fakeStandaloneConn;
    },
    createSessionOptions: async (conn) => ({ storeName: conn.name })
  });

  assert.equal(standalone.ownership, 'standalone');
  assert.equal(standalone.isReady(), false);

  const conn = await standalone.connect();
  assert.equal(conn, fakeStandaloneConn);
  assert.equal(connectCalls, 1);
  assert.equal(standalone.isReady(), true);
  assert.deepEqual(standalone.getReadinessStatus(), {
    ready: true,
    readyState: 1,
    ownership: 'standalone',
    dbName: 'papers_standalone'
  });
  assert.deepEqual(await standalone.getSessionOptions({}), { storeName: 'papers_standalone' });

  assert.throws(
    () => createStorageAdapter({ connection: 'invalid-connection' }),
    TypeError
  );

  let parentConnectCalls = 0;
  const fakeParentConn = { readyState: 1, name: 'cognishelf_parent_db', getClient: () => ({}) };
  const parentInjected = createStorageAdapter({
    connection: fakeParentConn,
    dbName: 'cognishelf_papers_staging',
    connect: async () => {
      parentConnectCalls += 1;
      return fakeParentConn;
    },
    createSessionOptions: async (c) => ({ storeName: c.name })
  });

  assert.equal(parentInjected.ownership, 'parent-injected');
  assert.equal(await parentInjected.connect(), fakeParentConn);
  assert.equal(parentConnectCalls, 0);
  assert.deepEqual(parentInjected.getReadinessStatus(), {
    ready: true,
    readyState: 1,
    ownership: 'parent-injected',
    dbName: 'cognishelf_papers_staging'
  });
  assert.deepEqual(await parentInjected.getSessionOptions({}), { storeName: 'cognishelf_papers_staging' });

  let indexed = 0;
  const result = await parentInjected.ensureIndexes([
    { modelName: 'Paper', createIndexes: async () => { indexed += 1; } }
  ]);
  assert.equal(indexed, 1);
  assert.deepEqual(result, ['Paper']);
});

test('module authorization enforces entitlement, account status, expiry, and record-level ownership fail-closed', () => {
  const objectId = new Types.ObjectId();
  assert.equal(evaluateModuleAccess({ provider: 'passport', subjectId: objectId }).allowed, true);
  assert.equal(evaluateModuleAccess({ provider: 'development', subjectId: objectId.toHexString() }).allowed, true);

  const validUuid = '550e8400-e29b-41d4-a716-446655440000';
  const otherUuid = '660e8400-e29b-41d4-a716-446655440001';
  const validParentBase = {
    provider: 'parent',
    subjectId: validUuid,
    issuer: 'https://auth.cognishelf.example',
    accountStatus: 'active',
    entitlements: ['papers:access'],
    verified: true,
    issuedAt: Date.now() - 1000,
    expiresAt: Date.now() + 60_000
  };

  assert.equal(evaluateModuleAccess(validParentBase).allowed, true);

  assert.equal(evaluateModuleAccess({ ...validParentBase, accountStatus: 'suspended' }).reason, 'inactive_account');
  assert.equal(evaluateModuleAccess({ ...validParentBase, entitlements: ['notes:access'] }).reason, 'missing_entitlement');
  assert.equal(evaluateModuleAccess({ ...validParentBase, verified: false }).reason, 'unverified_identity');
  assert.equal(evaluateModuleAccess({ ...validParentBase, verified: undefined }).reason, 'unverified_identity');
  assert.equal(evaluateModuleAccess({ ...validParentBase, verified: 'true' }).reason, 'unverified_identity');
  assert.equal(evaluateModuleAccess({ ...validParentBase, issuer: '' }).reason, 'missing_issuer');
  assert.equal(evaluateModuleAccess({ ...validParentBase, expiresAt: undefined }).reason, 'expired_assertion');
  assert.equal(evaluateModuleAccess({ ...validParentBase, expiresAt: Date.now() - 1000 }).reason, 'expired_assertion');
  assert.equal(evaluateModuleAccess({ provider: 'passport', subjectId: objectId, verified: 'nope' }).reason, 'unverified_identity');

  assert.equal(assertRecordOwnership(validUuid, validUuid), true);
  assert.equal(assertRecordOwnership(validUuid, otherUuid), false);
  assert.equal(assertRecordOwnership(objectId, objectId.toHexString()), true);
  assert.equal(assertRecordOwnership(null, validUuid), false);

  assert.deepEqual(buildOwnershipQuery(validUuid, 'ownerId'), { ownerId: validUuid });
  assert.throws(() => buildOwnershipQuery('not-an-id'), /Valid subjectId is required/);
});
