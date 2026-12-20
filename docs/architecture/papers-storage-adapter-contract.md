# CogniShelf Papers — Storage Adapter Contract

**Date:** 2026-12-04  
**Status:** Adapter boundary implemented (`server/config/storageAdapter.js`); **Parent connection injection is a PROPOSED INTEGRATION POINT (not yet wired to `server.js` or a Parent app)**  
**Companion Identity Contract:** `docs/architecture/papers-parent-integration-contract.md`

---

## 1. Purpose

Separate database connection ownership, logical database selection, session-store setup, index initialization, and readiness reporting from domain controllers (`Paper`, `UserPaper`, `Category`, `Reminder`) without rewriting existing Mongoose schemas.

---

## 2. Implemented Adapter Interface (`server/config/storageAdapter.js`)

`createStorageAdapter({ connection, dbName, connect, createSessionOptions } = {})` validates that any non-null `connection` is an object and returns a frozen adapter exposing:

| Member | Standalone Mode (`connection` omitted) | Parent-Injected Mode (`connection` supplied) |
|---|---|---|
| `ownership` | `'standalone'` | `'parent-injected'` |
| `connect()` | Calls `connectDB()` once and caches connection | Returns injected `connection` immediately; **never opens a second connection** |
| `getConnection()` | Returns active Mongoose `Connection` | Returns injected `Connection` |
| `getDatabaseName()` | Returns `dbName` override or `connection.name` | Returns `dbName` override (e.g., `cognishelf_papers_staging`) or `connection.name` |
| `isReady()` | `connection?.readyState === 1` | `connection?.readyState === 1` |
| `getReadinessStatus()` | `{ ready, readyState, ownership: 'standalone', dbName }` | `{ ready, readyState, ownership: 'parent-injected', dbName }` |
| `ensureIndexes(models)` | Connects and invokes `model.createIndexes()` | Uses injected connection and invokes `model.createIndexes()` |
| `getSessionOptions(env)` | Calls `sessionOptions(connection, env)` (`connect-mongo`) | Calls `createSessionOptions(effectiveConn, env)` |

---

## 3. Connection Lifecycle, Logical DB Selection & `Object.create()` Safety Analysis

### 3.1 Connection & Shutdown Ownership
- **Standalone Mode (Today):** `server.js` calls `connectDB()` and `sessionOptions(connection)` directly. Papers owns connection startup; `connect-mongo` shares Mongoose's `MongoClient` (`server/config/session.js:14-16`).
- **Parent-Injected Mode (Proposed):** Parent may supply either:
  1. An already-connected Mongoose `Connection` (or `connection.useDb(dbName, { useCache: true })`), **or**
  2. An isolated logical database `MONGODB_URI` (`cognishelf_papers_<env>`).
  - Parent owns connection creation and shutdown. Papers must **never** call `connection.close()` or `store.close()` on a Parent-owned `MongoClient`.

### 3.2 Safety Assessment of `Object.create()` in `storageAdapter.getSessionOptions()`
- `storageAdapter.js:76-81` wraps `conn` with `Object.create(conn, { name: { value: targetDbName, enumerable: true } })` when `dbName` differs from `conn.name` so `session.js` passes `dbName: targetDbName` to `MongoStore.create()`.
- **Important Technical Limitation:**
  1. **Mock tests do not prove real Mongoose compatibility:** Unit tests in `tests/parent-integration-readiness.test.js` use lightweight mock connection objects (`{ readyState: 1, name, getClient: () => ({}) }`), which do **not** exercise a real Mongoose `Connection` instance or `connect-mongo` `MongoStore.create()`.
  2. **Model registration is NOT switched by `Object.create()`:** Mongoose models (`Paper`, `UserPaper`, `Category`, `Reminder`) bind to the default `mongoose` connection (or explicit `conn.model(...)`). Wrapping `conn` in `getSessionOptions()` only affects `session.js`'s `dbName` lookup; it does **not** route Mongoose model queries to `targetDbName`.
  3. **Recommended Real-Mongoose Integration Path:** When Parent integration is implemented, Parent should either pass `parentConn.useDb('cognishelf_papers_<env>', { useCache: true })` (a genuine Mongoose `Connection` bound to the target DB) and register Papers schemas on that connection, OR `session.js` should accept an explicit `dbName` option rather than relying on `Object.create(conn, ...)`.
  4. **Proposed Future Test (Deferred Until Live DB Testing):** Verify `createStorageAdapter({ connection: parentConn.useDb(...), dbName })` + `sessionOptions` + `model.createIndexes()` against a real MongoDB / Mongoose `Connection` instance.

### 3.3 Indexes, Session Sharing & Readiness
- **Indexes:** `ensureIndexes(models)` calls Mongoose's idempotent `model.createIndexes()`.
- **Sessions:** In Parent-integrated mode, if Parent BFF owns browser sessions and CSRF, Papers' `express-session` / `connect-mongo` store is not needed; if Papers retains module sessions temporarily, `sessions` should live in the isolated Papers database/collection.
- **Readiness & Errors:** `isReady()` / `getReadinessStatus()` reflect `readyState === 1`; connection/index errors propagate to caller without falling back to `MemoryStore` or silent mocks.
