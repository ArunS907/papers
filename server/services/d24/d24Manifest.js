'use strict';

const { canonicalizeJcs } = require('../identity/parentAssertionVerifier');

/**
 * Gate 2.18 / Gate 4 Phase 4.2 — Papers Child-Side D24 Normative 14-Collection
 * Unsharded Manifest, Custom RBAC Privilege Definitions & Pure Fail-Closed
 * Preflight Evaluator (Contract §12.4 / AMD-2.18-04).
 *
 * Parity target: Cognishelf---Parent- `src/integrations/d24Manifest.js`.
 */

const D24_TX_OPTIONS = Object.freeze({
  readConcern: Object.freeze({ level: 'majority' }),
  writeConcern: Object.freeze({ w: 'majority', j: true, wtimeout: 5000 }),
  readPreference: 'primary',
  maxCommitTimeMS: 10000
});

const D24_DOMAIN_COLLECTIONS = Object.freeze(['papers', 'userpapers', 'categories', 'reminders']);

const D24_COLLECTIONS = Object.freeze([
  Object.freeze({
    name: 'owner_mapping_approval_consumptions',
    indexes: Object.freeze([
      Object.freeze({ name: 'uniq_omac_consumptionId', key: Object.freeze({ consumptionId: 1 }), unique: true, partialFilterExpression: null }),
      Object.freeze({ name: 'uniq_omac_approvalId', key: Object.freeze({ approvalId: 1 }), unique: true, partialFilterExpression: null }),
      Object.freeze({ name: 'uniq_omac_approvalRef', key: Object.freeze({ approvalRef: 1 }), unique: true, partialFilterExpression: null }),
      Object.freeze({ name: 'uniq_omac_event_kind', key: Object.freeze({ eventId: 1, approvalKind: 1 }), unique: true, partialFilterExpression: null })
    ]),
    roles: Object.freeze({
      papers_ctrl_epoch: Object.freeze([]),
      papers_wa_runtime: Object.freeze(['find']),
      offline_od2: Object.freeze(['find', 'insert'])
    })
  }),
  Object.freeze({
    name: 'owner_mappings',
    indexes: Object.freeze([
      Object.freeze({ name: 'uniq_om_mappingId', key: Object.freeze({ mappingId: 1 }), unique: true, partialFilterExpression: null }),
      Object.freeze({ name: 'uniq_om_originApprovalId', key: Object.freeze({ originApprovalId: 1 }), unique: true, partialFilterExpression: null }),
      Object.freeze({ name: 'uniq_om_active_parentOwnerId', key: Object.freeze({ parentOwnerId: 1 }), unique: true, partialFilterExpression: Object.freeze({ status: 'active' }) }),
      Object.freeze({ name: 'uniq_om_active_papersUserId', key: Object.freeze({ papersUserId: 1 }), unique: true, partialFilterExpression: Object.freeze({ status: 'active' }) })
    ]),
    roles: Object.freeze({
      papers_ctrl_epoch: Object.freeze([]),
      papers_wa_runtime: Object.freeze(['find']),
      offline_od2: Object.freeze(['find', 'insert', 'update'])
    })
  }),
  Object.freeze({
    name: 'owner_mapping_events',
    indexes: Object.freeze([
      Object.freeze({ name: 'uniq_ome_eventId', key: Object.freeze({ eventId: 1 }), unique: true, partialFilterExpression: null }),
      Object.freeze({ name: 'uniq_ome_sequence', key: Object.freeze({ sequence: 1 }), unique: true, partialFilterExpression: null }),
      Object.freeze({ name: 'uniq_ome_actionApprovalId', key: Object.freeze({ actionApprovalId: 1 }), unique: true, partialFilterExpression: null })
    ]),
    roles: Object.freeze({
      papers_ctrl_epoch: Object.freeze([]),
      papers_wa_runtime: Object.freeze(['find']),
      offline_od2: Object.freeze(['find', 'insert'])
    })
  }),
  Object.freeze({
    name: 'owner_mapping_tx_fence',
    indexes: Object.freeze([
      Object.freeze({ name: 'uniq_omf_mappingId', key: Object.freeze({ mappingId: 1 }), unique: true, partialFilterExpression: null })
    ]),
    roles: Object.freeze({
      papers_ctrl_epoch: Object.freeze([]),
      papers_wa_runtime: Object.freeze(['find', 'update']),
      offline_od2: Object.freeze(['find', 'insert', 'update'])
    })
  }),
  Object.freeze({
    name: 'operation_logs',
    indexes: Object.freeze([
      Object.freeze({ name: 'uniq_oplog_idempotencyKey', key: Object.freeze({ idempotencyKey: 1 }), unique: true, partialFilterExpression: null }),
      Object.freeze({ name: 'uniq_oplog_operationId', key: Object.freeze({ operationId: 1 }), unique: true, partialFilterExpression: null }),
      Object.freeze({ name: 'uniq_oplog_owner_task_step', key: Object.freeze({ parentOwnerId: 1, taskId: 1, stepIndex: 1 }), unique: true, partialFilterExpression: null })
    ]),
    roles: Object.freeze({
      papers_ctrl_epoch: Object.freeze([]),
      papers_wa_runtime: Object.freeze(['find', 'insert'])
    })
  }),
  Object.freeze({
    name: 'audit_checkpoint_outbox',
    indexes: Object.freeze([
      Object.freeze({ name: 'uniq_aco_checkpointId', key: Object.freeze({ checkpointId: 1 }), unique: true, partialFilterExpression: null }),
      Object.freeze({ name: 'uniq_aco_deploy_ordinal', key: Object.freeze({ deploymentId: 1, checkpointOrdinal: 1 }), unique: true, partialFilterExpression: null })
    ]),
    optionalIndexes: Object.freeze([
      Object.freeze({ name: 'idx_aco_status_ordinal', key: Object.freeze({ status: 1, checkpointOrdinal: 1 }), unique: false })
    ]),
    roles: Object.freeze({
      papers_ctrl_epoch: Object.freeze([]),
      papers_wa_runtime: Object.freeze(['find', 'insert']),
      offline_od2: Object.freeze(['find', 'insert']),
      checkpoint_publisher: Object.freeze(['find', 'update'])
    })
  }),
  Object.freeze({
    name: 'audit_sequence',
    singletonId: 'audit_checkpoint',
    singletonDoc: Object.freeze({ _id: 'audit_checkpoint', nextOrdinal: 0 }),
    indexes: Object.freeze([]),
    roles: Object.freeze({
      papers_ctrl_epoch: Object.freeze([]),
      papers_wa_runtime: Object.freeze(['find', 'update']),
      offline_od2: Object.freeze(['find', 'update'])
    })
  }),
  Object.freeze({
    name: 'recovery_signing_keys',
    indexes: Object.freeze([
      Object.freeze({ name: 'uniq_rsk_kid', key: Object.freeze({ kid: 1 }), unique: true, partialFilterExpression: null }),
      Object.freeze({ name: 'uniq_rsk_single_active', key: Object.freeze({ status: 1 }), unique: true, partialFilterExpression: Object.freeze({ status: 'active' }) })
    ]),
    roles: Object.freeze({
      papers_ctrl_epoch: Object.freeze([]),
      papers_wa_runtime: Object.freeze(['find']),
      offline_key_tool: Object.freeze(['find', 'insert', 'update'])
    })
  }),
  Object.freeze({
    name: 'admission_claims',
    indexes: Object.freeze([
      Object.freeze({ name: 'uniq_ac_claimId', key: Object.freeze({ claimId: 1 }), unique: true, partialFilterExpression: null }),
      Object.freeze({ name: 'uniq_ac_grantId', key: Object.freeze({ grantId: 1 }), unique: true, partialFilterExpression: null }),
      Object.freeze({ name: 'uniq_ac_claimAuthId', key: Object.freeze({ claimAuthId: 1 }), unique: true, partialFilterExpression: null }),
      Object.freeze({ name: 'uniq_ac_claimAuthJti', key: Object.freeze({ claimAuthJti: 1 }), unique: true, partialFilterExpression: null }),
      Object.freeze({ name: 'uniq_ac_opAuthId', key: Object.freeze({ opAuthId: 1 }), unique: true, partialFilterExpression: null }),
      Object.freeze({ name: 'uniq_ac_opAuthJti', key: Object.freeze({ opAuthJti: 1 }), unique: true, partialFilterExpression: null }),
      Object.freeze({ name: 'uniq_ac_operationId', key: Object.freeze({ operationId: 1 }), unique: true, partialFilterExpression: null })
    ]),
    roles: Object.freeze({
      papers_ctrl_epoch: Object.freeze(['find', 'insert']),
      papers_wa_runtime: Object.freeze(['find'])
    })
  }),
  Object.freeze({
    name: 'execution_evidence_events',
    indexes: Object.freeze([
      Object.freeze({ name: 'uniq_eee_eventId', key: Object.freeze({ eventId: 1 }), unique: true, partialFilterExpression: null }),
      Object.freeze({ name: 'uniq_eee_op_seq', key: Object.freeze({ operationId: 1, eventSequence: 1 }), unique: true, partialFilterExpression: null }),
      Object.freeze({ name: 'uniq_eee_claim_terminal', key: Object.freeze({ claimId: 1 }), unique: true, partialFilterExpression: Object.freeze({ isTerminal: true }) })
    ]),
    roles: Object.freeze({
      papers_ctrl_epoch: Object.freeze(['find']),
      papers_wa_runtime: Object.freeze(['find', 'insert'])
    })
  }),
  Object.freeze({
    name: 'maintenance_admission_gate',
    singletonId: 'admission_gate',
    singletonDoc: Object.freeze({ _id: 'admission_gate', state: 'OPEN', updatedBy: 'd24_init' }),
    indexes: Object.freeze([]),
    roles: Object.freeze({
      papers_ctrl_epoch: Object.freeze(['find', 'update']),
      papers_wa_runtime: Object.freeze(['find'])
    })
  }),
  Object.freeze({
    name: 'maintenance_events',
    indexes: Object.freeze([
      Object.freeze({ name: 'uniq_me_sequence', key: Object.freeze({ sequence: 1 }), unique: true, partialFilterExpression: null })
    ]),
    roles: Object.freeze({
      papers_ctrl_epoch: Object.freeze(['find', 'insert']),
      papers_wa_runtime: Object.freeze(['find'])
    })
  }),
  Object.freeze({
    name: 'maintenance_epoch_fence',
    singletonId: 'fence',
    singletonDoc: Object.freeze({ _id: 'fence', executionEpoch: 0, state: 'ACTIVE', writeSeq: 0 }),
    indexes: Object.freeze([]),
    roles: Object.freeze({
      papers_ctrl_epoch: Object.freeze(['find', 'update']),
      papers_wa_runtime: Object.freeze(['find', 'update'])
    })
  }),
  Object.freeze({
    name: 'wa_epoch_watermark',
    indexes: Object.freeze([
      Object.freeze({ name: 'uniq_wew_sequence', key: Object.freeze({ sequence: 1 }), unique: true, partialFilterExpression: null })
    ]),
    roles: Object.freeze({
      papers_ctrl_epoch: Object.freeze([]),
      papers_wa_runtime: Object.freeze(['find', 'insert'])
    })
  })
]);

const D24_ROLE_NAMES = Object.freeze([
  'papers_ctrl_epoch',
  'papers_wa_runtime',
  'offline_od2',
  'checkpoint_publisher',
  'offline_key_tool',
  'papers_ddl_admin'
]);

const SYSTEM_ID_INDEX = Object.freeze({ name: '_id_', key: Object.freeze({ _id: 1 }) });
const D24_ROLE_SET = new Set(D24_ROLE_NAMES);
const D24_COLLECTION_MAP = new Map(D24_COLLECTIONS.map((col) => [col.name, col]));
const D24_DOMAIN_SET = new Set(D24_DOMAIN_COLLECTIONS);

const RUNTIME_DOMAIN_ACTIONS = Object.freeze(['find', 'insert', 'update', 'remove']);
const DDL_ADMIN_ACTIONS = Object.freeze(['createCollection', 'createIndex', 'dropIndex', 'collMod', 'listCollections', 'listIndexes']);

function isPlainRecord(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function keyMatchesExactOrder(actual, expected) {
  if (!isPlainRecord(actual)) return false;
  const aKeys = Object.keys(actual);
  const eKeys = Object.keys(expected);
  if (aKeys.length !== eKeys.length) return false;
  for (let i = 0; i < eKeys.length; i += 1) {
    if (aKeys[i] !== eKeys[i] || actual[aKeys[i]] !== expected[eKeys[i]]) return false;
  }
  return true;
}

function normalizePartial(expr) {
  if (expr === undefined || expr === null) return { ok: true, value: null };
  if (!isPlainRecord(expr)) {
    return { ok: false, value: null };
  }
  try {
    return { ok: true, value: canonicalizeJcs(expr) };
  } catch {
    return { ok: false, value: null };
  }
}

/**
 * Generates least-privilege MongoDB custom role privilege arrays for `dbName`.
 * Note: `papers_ddl_admin` is strictly offline DDL only (never granted to runtime processes).
 */
function buildCustomRoleDefinitions(dbName) {
  if (typeof dbName !== 'string' || !/^[A-Za-z0-9_-]{1,63}$/.test(dbName)) {
    throw new TypeError('dbName must be a valid MongoDB database identifier (1-63 chars).');
  }
  const defs = {};
  for (const roleName of D24_ROLE_NAMES) {
    const privileges = [];
    if (roleName === 'papers_ddl_admin') {
      privileges.push({
        resource: { db: dbName, collection: '' },
        actions: [...DDL_ADMIN_ACTIONS]
      });
      defs[roleName] = { role: roleName, privileges, roles: [] };
      continue;
    }
    for (const col of D24_COLLECTIONS) {
      const actions = Object.hasOwn(col.roles, roleName) ? col.roles[roleName] : [];
      if (actions.length > 0) {
        privileges.push({
          resource: { db: dbName, collection: col.name },
          actions: [...actions]
        });
      }
    }
    if (roleName === 'papers_wa_runtime') {
      for (const domainCol of D24_DOMAIN_COLLECTIONS) {
        privileges.push({
          resource: { db: dbName, collection: domainCol },
          actions: [...RUNTIME_DOMAIN_ACTIONS]
        });
      }
    }
    defs[roleName] = { role: roleName, privileges, roles: [] };
  }
  return defs;
}

/**
 * Converts MongoDB `rolesInfo` (with `showPrivileges: true`) documents into the
 * normalized `roleGrants` snapshot consumed by `evaluateD24Preflight()`.
 */
function normalizeRoleGrantsFromRolesInfo(rolesInfoDocs, dbName, { includeDdlAdmin = false } = {}) {
  const roleGrants = {};
  if (!Array.isArray(rolesInfoDocs)) return roleGrants;
  for (const doc of rolesInfoDocs) {
    if (!isPlainRecord(doc) || typeof doc.role !== 'string') continue;
    if (doc.role === 'papers_ddl_admin' && !includeDdlAdmin) {
      const unexpected = {};
      const ddlSet = new Set(DDL_ADMIN_ACTIONS);
      const privs = Array.isArray(doc.privileges) ? doc.privileges : [];
      for (const priv of privs) {
        if (!isPlainRecord(priv) || !isPlainRecord(priv.resource)) continue;
        if (priv.resource.db !== dbName) continue;
        const isDbWide = !priv.resource.collection;
        const colName = isDbWide ? '*' : priv.resource.collection;
        const actions = Array.isArray(priv.actions) ? priv.actions : [];
        for (const act of actions) {
          if (!isDbWide || !ddlSet.has(act)) {
            if (!Object.hasOwn(unexpected, colName)) unexpected[colName] = [];
            if (!unexpected[colName].includes(act)) unexpected[colName].push(act);
          }
        }
      }
      roleGrants[doc.role] = unexpected;
      continue;
    }
    const map = {};
    const privs = Array.isArray(doc.privileges) ? doc.privileges : [];
    for (const priv of privs) {
      if (!isPlainRecord(priv) || !isPlainRecord(priv.resource)) continue;
      if (priv.resource.db !== dbName) continue;
      const colName = typeof priv.resource.collection === 'string' && priv.resource.collection.length > 0
        ? priv.resource.collection
        : '*';
      const actions = Array.isArray(priv.actions) ? priv.actions : [];
      if (!Object.hasOwn(map, colName)) map[colName] = [];
      for (const act of actions) {
        if (!map[colName].includes(act)) map[colName].push(act);
      }
    }
    roleGrants[doc.role] = map;
  }
  return roleGrants;
}

/**
 * Pure, fail-closed D24 preflight evaluator matching Parent `src/integrations/d24Manifest.js`.
 */
function evaluateD24Preflight({
  hello = null,
  shardedCollections = [],
  indexesByCollection = null,
  roleGrants = null,
  txProbeOk = false
} = {}) {
  const violations = [];
  const fail = (category, target, message) => violations.push({ category, target, message });

  // 1. Topology / hello check
  const isPrimary = Boolean(hello && (hello.isWritablePrimary === true || hello.ismaster === true));
  const hasSetName = Boolean(hello && typeof hello.setName === 'string' && hello.setName.trim().length > 0);
  const hasSessionTimeout = Boolean(
    hello && Number.isFinite(hello.logicalSessionTimeoutMinutes) && hello.logicalSessionTimeoutMinutes > 0
  );
  if (!isPrimary || !hasSetName || !hasSessionTimeout) {
    fail('topology', 'hello', 'MongoDB must report a writable replica-set primary with logicalSessionTimeoutMinutes > 0.');
  }
  if (txProbeOk !== true) {
    fail('transaction', 'txProbe', 'Majority transaction probe did not succeed.');
  }

  // 2. Unsharded check
  const shardedSet = new Set();
  if (!Array.isArray(shardedCollections)) {
    fail('topology', 'config.collections', 'shardedCollections snapshot must be an array.');
  } else {
    for (const entry of shardedCollections) {
      if (typeof entry !== 'string' || entry.length === 0) {
        fail('topology', 'config.collections', 'Malformed non-string entry in shardedCollections snapshot.');
      } else {
        shardedSet.add(entry);
      }
    }
  }

  // 3. Index manifest checks across all 14 collections
  const indexMapValid = isPlainRecord(indexesByCollection);
  if (!indexMapValid) {
    fail('index', 'indexesByCollection', 'indexesByCollection snapshot is required.');
  }

  for (const col of D24_COLLECTIONS) {
    if (shardedSet.has(col.name)) {
      fail('topology', col.name, `Lifecycle-critical collection ${col.name} MUST remain unsharded.`);
    }
    if (!indexMapValid) continue;
    const actualList = Object.hasOwn(indexesByCollection, col.name) ? indexesByCollection[col.name] : undefined;
    if (!Array.isArray(actualList)) {
      fail('index', col.name, `Missing listIndexes() snapshot for collection ${col.name}.`);
      continue;
    }

    const seenNames = new Set();
    let hasIdIdx = false;

    for (const idx of actualList) {
      if (!isPlainRecord(idx)) {
        fail('index', col.name, 'Malformed index descriptor.');
        continue;
      }
      if (typeof idx.name !== 'string' || idx.name.length === 0) {
        fail('index', col.name, 'Index descriptor is missing a valid string name.');
        continue;
      }
      if (seenNames.has(idx.name)) {
        fail('index', `${col.name}.${idx.name}`, `Duplicate index name ${idx.name} detected.`);
      } else {
        seenNames.add(idx.name);
      }
      if (idx.name === SYSTEM_ID_INDEX.name && keyMatchesExactOrder(idx.key, SYSTEM_ID_INDEX.key)) {
        hasIdIdx = true;
      }
      if (idx.expireAfterSeconds !== undefined && idx.expireAfterSeconds !== null) {
        fail('ttl', `${col.name}.${idx.name}`, 'TTL indexes are prohibited on D24 collections pending OD-5.');
      }
      if (idx.sparse === true) {
        fail('index', `${col.name}.${idx.name}`, 'sparse:true is prohibited on D24 indexes.');
      }
      if (idx.hidden === true) {
        fail('index', `${col.name}.${idx.name}`, 'hidden:true is prohibited on D24 indexes.');
      }
      if (idx.collation !== undefined && idx.collation !== null) {
        fail('index', `${col.name}.${idx.name}`, 'Non-simple collation is prohibited on D24 indexes.');
      }
    }

    if (!hasIdIdx) {
      fail('index', `${col.name}._id_`, 'Missing built-in _id_ index.');
    }

    for (const reqIdx of col.indexes) {
      const actual = actualList.find((idx) => isPlainRecord(idx) && idx.name === reqIdx.name);
      if (!actual) {
        fail('index', `${col.name}.${reqIdx.name}`, `Missing required unique index ${reqIdx.name}.`);
        continue;
      }
      if (!keyMatchesExactOrder(actual.key, reqIdx.key)) {
        fail('index', `${col.name}.${reqIdx.name}`, `Key mismatch for index ${reqIdx.name}.`);
      }
      if (actual.unique !== true) {
        fail('index', `${col.name}.${reqIdx.name}`, `Index ${reqIdx.name} must have unique:true.`);
      }
      const actualPartial = normalizePartial(actual.partialFilterExpression);
      const expectedPartial = normalizePartial(reqIdx.partialFilterExpression);
      if (!actualPartial.ok || !expectedPartial.ok || actualPartial.value !== expectedPartial.value) {
        fail('index', `${col.name}.${reqIdx.name}`, `partialFilterExpression mismatch for index ${reqIdx.name}.`);
      }
    }
  }

  // 4. Least-privilege RBAC checks
  if (!isPlainRecord(roleGrants)) {
    fail('rbac', 'roleGrants', 'roleGrants snapshot is required.');
  } else {
    for (const roleName of Object.keys(roleGrants)) {
      if (!D24_ROLE_SET.has(roleName)) {
        fail('rbac', roleName, `Unexpected role '${roleName}' present in roleGrants snapshot.`);
        continue;
      }
      const grantsForRole = roleGrants[roleName];
      if (!isPlainRecord(grantsForRole)) {
        fail('rbac', roleName, `Malformed grant map for role ${roleName}.`);
        continue;
      }
      for (const colName of Object.keys(grantsForRole)) {
        const rawActions = grantsForRole[colName];
        if (!Array.isArray(rawActions)) {
          fail('rbac', `${roleName}.${colName}`, `Malformed action list for ${roleName} on ${colName}.`);
          continue;
        }
        if (rawActions.some((a) => typeof a !== 'string' || a.length === 0)) {
          fail('rbac', `${roleName}.${colName}`, `Malformed non-string action entry for ${roleName} on ${colName}.`);
          continue;
        }
        if (roleName === 'papers_ddl_admin') {
          if (rawActions.length > 0) {
            fail('rbac', `papers_ddl_admin.${colName}`, `DDL-only role papers_ddl_admin must not hold runtime privileges on ${colName}.`);
          }
          continue;
        }
        const colDef = D24_COLLECTION_MAP.get(colName);
        if (colDef) {
          if (!Object.hasOwn(colDef.roles, roleName) && rawActions.length > 0) {
            fail('rbac', `${roleName}.${colName}`, `Role ${roleName} holds forbidden privileges on ${colName}.`);
          }
        } else if (roleName !== 'papers_wa_runtime' && rawActions.length > 0) {
          const label = D24_DOMAIN_SET.has(colName) ? 'domain collection' : 'non-D24 collection';
          fail('rbac', `${roleName}.${colName}`, `Role ${roleName} MUST have zero access to ${label} ${colName}.`);
        }
      }
    }

    for (const col of D24_COLLECTIONS) {
      for (const [roleName, expectedActions] of Object.entries(col.roles)) {
        const grantsForRole = Object.hasOwn(roleGrants, roleName) ? roleGrants[roleName] : undefined;
        if (!isPlainRecord(grantsForRole)) {
          fail('rbac', `${roleName}.${col.name}`, `Missing role grant snapshot for ${roleName}.`);
          continue;
        }
        const rawActions = Object.hasOwn(grantsForRole, col.name) ? grantsForRole[col.name] : [];
        if (!Array.isArray(rawActions)) continue;
        const actualActions = rawActions.filter((a) => typeof a === 'string' && a.length > 0);
        const expectedSet = new Set(expectedActions);
        const actualSet = new Set(actualActions);
        for (const reqAct of expectedSet) {
          if (!actualSet.has(reqAct)) {
            fail('rbac', `${roleName}.${col.name}`, `Role ${roleName} missing required action '${reqAct}' on ${col.name}.`);
          }
        }
        for (const act of actualSet) {
          if (!expectedSet.has(act)) {
            fail('rbac', `${roleName}.${col.name}`, `Role ${roleName} holds forbidden extra action '${act}' on ${col.name}.`);
          }
        }
      }
    }
  }

  const ready = violations.length === 0;
  return Object.freeze({
    ready,
    status: ready ? 200 : 503,
    code: ready ? 'D24_PREFLIGHT_OK' : 'D24_PREFLIGHT_FAILED',
    violations: Object.freeze(violations)
  });
}

module.exports = {
  D24_TX_OPTIONS,
  D24_DOMAIN_COLLECTIONS,
  D24_COLLECTIONS,
  D24_ROLE_NAMES,
  RUNTIME_DOMAIN_ACTIONS,
  DDL_ADMIN_ACTIONS,
  buildCustomRoleDefinitions,
  normalizeRoleGrantsFromRolesInfo,
  evaluateD24Preflight
};
