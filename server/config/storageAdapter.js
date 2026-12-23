const connectDB = require('./db');
const defaultSessionOptions = require('./session');

/**
 * Creates a storage infrastructure adapter separating database connection
 * ownership, logical database naming, session store setup, index
 * initialization, and readiness reporting from domain controllers.
 *
 * - Standalone mode (default): owns connection via connectDB().
 * - Parent-injected mode: accepts an existing parent-owned Mongoose connection
 *   without opening a second database connection.
 */
function createStorageAdapter({
  connection: injectedConnection = null,
  dbName = null,
  identityProvider = process.env.IDENTITY_PROVIDER,
  connect = connectDB,
  createSessionOptions = defaultSessionOptions
} = {}) {
  if (identityProvider === 'parent' && injectedConnection !== null) {
    throw new Error('parent-injected database connection mode is prohibited when IDENTITY_PROVIDER=parent; fail-closed');
  }
  if (injectedConnection !== null && (typeof injectedConnection !== 'object' || Array.isArray(injectedConnection))) {
    throw new TypeError('Injected connection must be a Mongoose connection object');
  }
  let activeConnection = injectedConnection;
  const ownership = injectedConnection ? 'parent-injected' : 'standalone';

  async function ensureConnected() {
    if (activeConnection) {
      return activeConnection;
    }
    if (typeof connect !== 'function') {
      throw new Error('Storage adapter requires a connect function when no connection is injected');
    }
    activeConnection = await connect();
    return activeConnection;
  }

  function getConnection() {
    return activeConnection;
  }

  function getDatabaseName() {
    if (typeof dbName === 'string' && dbName.trim()) {
      return dbName.trim();
    }
    return activeConnection?.name || null;
  }

  function isReady() {
    return Boolean(activeConnection && activeConnection.readyState === 1);
  }

  function getReadinessStatus() {
    return {
      ready: isReady(),
      readyState: activeConnection ? activeConnection.readyState : 0,
      ownership,
      dbName: getDatabaseName()
    };
  }

  async function ensureIndexes(models = []) {
    if (!Array.isArray(models)) {
      throw new TypeError('models must be an array');
    }
    await ensureConnected();
    const results = [];
    for (const model of models) {
      if (model && typeof model.createIndexes === 'function') {
        await model.createIndexes();
        results.push(model.modelName || 'unknown');
      }
    }
    return results;
  }

  async function getSessionOptions(env = process.env) {
    const conn = await ensureConnected();
    const targetDbName = getDatabaseName();
    const effectiveConn = targetDbName && conn && conn.name !== targetDbName
      ? Object.create(conn, { name: { value: targetDbName, enumerable: true } })
      : conn;
    return createSessionOptions(effectiveConn, env);
  }

  return Object.freeze({
    ownership,
    connect: ensureConnected,
    getConnection,
    getDatabaseName,
    isReady,
    getReadinessStatus,
    ensureIndexes,
    getSessionOptions
  });
}

module.exports = { createStorageAdapter };
