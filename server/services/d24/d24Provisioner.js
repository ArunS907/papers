'use strict';

const {
  D24_TX_OPTIONS,
  D24_COLLECTIONS,
  D24_ROLE_NAMES,
  buildCustomRoleDefinitions,
  normalizeRoleGrantsFromRolesInfo,
  evaluateD24Preflight
} = require('./d24Manifest');

/**
 * Idempotent D24 MongoDB provisioner and read-only live verifier.
 *
 * Security invariants:
 * - Never drops collections or weakens existing indexes/roles.
 * - Never prints or includes credentials, URIs, or secrets in returned objects/errors.
 * - Provisioning MUST run only under an offline DDL admin principal (`papers_ddl_admin` / bootstrap).
 * - Verification runs read-only against `hello`, `config.collections`, `listIndexes()`, `rolesInfo`,
 *   and an aborted majority transaction probe (zero persistent mutations).
 */

async function collectionExists(db, name) {
  const list = await db.listCollections({ name }, { nameOnly: true }).toArray();
  return list.length > 0;
}

/**
 * Idempotently provisions all 14 unsharded D24 collections, mandatory unique/partial indexes,
 * singleton documents, and optional `audit_checkpoint_outbox` performance index.
 */
async function provisionD24CollectionsAndIndexes(db, { includeOptionalIndexes = false } = {}) {
  const createdCollections = [];
  const ensuredIndexes = [];
  const ensuredSingletons = [];

  for (const colDef of D24_COLLECTIONS) {
    const exists = await collectionExists(db, colDef.name);
    if (!exists) {
      await db.createCollection(colDef.name);
      createdCollections.push(colDef.name);
    }
    const collection = db.collection(colDef.name);

    for (const idx of colDef.indexes) {
      const opts = { name: idx.name, unique: true };
      if (idx.partialFilterExpression) {
        opts.partialFilterExpression = { ...idx.partialFilterExpression };
      }
      await collection.createIndex({ ...idx.key }, opts);
      ensuredIndexes.push(`${colDef.name}.${idx.name}`);
    }

    if (includeOptionalIndexes && Array.isArray(colDef.optionalIndexes)) {
      for (const optIdx of colDef.optionalIndexes) {
        await collection.createIndex({ ...optIdx.key }, { name: optIdx.name, unique: false });
        ensuredIndexes.push(`${colDef.name}.${optIdx.name}`);
      }
    }

    if (colDef.singletonDoc) {
      await collection.updateOne(
        { _id: colDef.singletonDoc._id },
        { $setOnInsert: { ...colDef.singletonDoc } },
        { upsert: true }
      );
      ensuredSingletons.push(`${colDef.name}:${colDef.singletonDoc._id}`);
    }
  }

  return Object.freeze({
    ok: true,
    dbName: db.databaseName,
    createdCollections: Object.freeze(createdCollections),
    ensuredIndexes: Object.freeze(ensuredIndexes),
    ensuredSingletons: Object.freeze(ensuredSingletons)
  });
}

/**
 * Idempotently provisions the 6 least-privilege custom MongoDB roles for `db.databaseName`.
 */
async function provisionD24Roles(db) {
  const defs = buildCustomRoleDefinitions(db.databaseName);
  const created = [];
  const updated = [];

  for (const roleName of D24_ROLE_NAMES) {
    const def = defs[roleName];
    const info = await db.command({ rolesInfo: roleName, showPrivileges: true });
    if (Array.isArray(info.roles) && info.roles.length > 0) {
      await db.command({
        updateRole: roleName,
        privileges: def.privileges,
        roles: []
      });
      updated.push(roleName);
    } else {
      await db.command({
        createRole: roleName,
        privileges: def.privileges,
        roles: []
      });
      created.push(roleName);
    }
  }

  return Object.freeze({
    ok: true,
    dbName: db.databaseName,
    created: Object.freeze(created),
    updated: Object.freeze(updated)
  });
}

/**
 * Collects a live MongoDB snapshot and evaluates it with `evaluateD24Preflight()`.
 * Never mutates persistent state (the majority transaction probe performs a majority read and aborts).
 */
async function verifyD24Database(db, {
  client = null,
  roleGrants = null,
  includeDdlAdmin = false,
  runTxProbe = true
} = {}) {
  let hello = null;
  let shardedCollections = [];
  const indexesByCollection = {};
  let resolvedRoleGrants = roleGrants;
  let txProbeOk = false;

  try {
    hello = await db.command({ hello: 1 });
  } catch {
    hello = null;
  }

  // Check config.collections for any sharded D24 collection if accessible (fail closed if query throws unexpectedly)
  try {
    const configDb = client ? client.db('config') : null;
    if (configDb) {
      const prefix = `${db.databaseName}.`;
      const docs = await configDb.collection('collections').find(
        { _id: { $regex: `^${db.databaseName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.` } },
        { projection: { _id: 1, dropped: 1 } }
      ).toArray();
      shardedCollections = docs
        .filter((d) => d && d.dropped !== true && typeof d._id === 'string' && d._id.startsWith(prefix))
        .map((d) => d._id.slice(prefix.length));
    }
  } catch {
    // Unauthorized to read config.collections on single-node rs without sharding; leave empty only when not a mongos
    if (hello && hello.msg === 'isdbgrid') {
      shardedCollections = null; // fail closed on mongos if config.collections cannot be inspected
    }
  }

  for (const colDef of D24_COLLECTIONS) {
    try {
      const list = await db.collection(colDef.name).listIndexes().toArray();
      indexesByCollection[colDef.name] = list;
    } catch {
      indexesByCollection[colDef.name] = null;
    }
  }

  if (!resolvedRoleGrants) {
    try {
      const rolesInfo = await db.command({
        rolesInfo: [...D24_ROLE_NAMES],
        showPrivileges: true
      });
      resolvedRoleGrants = normalizeRoleGrantsFromRolesInfo(rolesInfo.roles, db.databaseName, { includeDdlAdmin });
    } catch {
      resolvedRoleGrants = null;
    }
  }

  if (runTxProbe && client && typeof client.startSession === 'function') {
    const session = client.startSession();
    try {
      session.startTransaction({ ...D24_TX_OPTIONS });
      await db.collection('maintenance_admission_gate').findOne({ _id: 'admission_gate' }, { session });
      await session.abortTransaction();
      txProbeOk = true;
    } catch {
      try {
        await session.abortTransaction();
      } catch {
        // ignore abort error
      }
      txProbeOk = false;
    } finally {
      await session.endSession();
    }
  }

  return evaluateD24Preflight({
    hello,
    shardedCollections,
    indexesByCollection,
    roleGrants: resolvedRoleGrants,
    txProbeOk
  });
}

module.exports = {
  provisionD24CollectionsAndIndexes,
  provisionD24Roles,
  verifyD24Database
};
