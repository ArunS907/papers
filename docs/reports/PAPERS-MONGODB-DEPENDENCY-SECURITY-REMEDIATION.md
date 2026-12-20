# CogniShelf Papers — MongoDB Dependency Security Remediation Report

**Date:** 2026-12-20  
**Repository:** `C:\Users\arung\Documents\Papers-Extraction`  
**Node.js / npm Observed:** Node `v26.15.0` / npm `11.21.3`  
**Assessment Reference:** `docs/reports/PAPERS-MONGODB-DEPENDENCY-SECURITY-ASSESSMENT.md`  
**Status:** Offline remediation & verification **COMPLETE** (`662/662` tests passing, `0` production vulnerabilities). **Live MongoDB session-store verification remains pending** — do not claim production deployment readiness until verified against a real MongoDB instance.

---

## 1. Before / After Dependency Tree & Exact Versions

### Before
```text
papers@0.1.0
+-- connect-mongo@5.1.0 (peer: mongodb >= 5.1.0 < 7)
| `-- mongodb@6.20.0
`-- mongoose@8.24.12 (dep: mongodb ~6.20.0)
  `-- mongodb@6.20.0 deduped
```

### After
```text
papers@0.1.0
+-- connect-mongo@6.0.0 (peer: mongodb >=5.0.0)
| `-- mongodb@7.9.1
`-- mongoose@9.13.6 (dep: mongodb ~7.9)
  `-- mongodb@7.9.1 deduped
```

- **Pre-existing `package-lock.json` modifications preserved:** `body-parser@1.20.9` and `qs@6.16.2` remain intact (verified directly in `package-lock.json`).
- **Transitive updates:** `mongoose@9.13.6` moved `mquery` from `5.0.1` to `6.0.1` and `mongodb` from `6.20.0` to `7.9.1`.
- **Overrides used:** **None.** Only one deduped `mongodb@7.9.1` instance is installed.

---

## 2. Advisories Resolved (`npm audit --omit=dev`)

| Advisory | CVE | Severity | Vulnerable Range | Resolved By |
|---|---|---|---|---|
| `GHSA-qmhq-mh7j-xr7c` | `CVE-2026-126837` | Critical | `>=3.3.3 <7.8.0` | `mongodb@7.9.1` |
| `GHSA-77w5-j825-v4qm` | `CVE-2026-119179` | High | `>=6.11.0 <6.22.0` | `mongodb@7.9.1` |
| `GHSA-c5cf-gf4q-92vj` | `CVE-2026-126835` | Moderate | `>=6.7.0 <7.9.0` | `mongodb@7.9.1` |

- **Production audit (`npm audit --omit=dev`):** **`found 0 vulnerabilities`** (`info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0`).
- **Note on dev dependencies:** `npm install` reported `3 moderate severity vulnerabilities` in dev-only dependencies (not modified per strict task boundaries).

---

## 3. Compatibility Changes Made

1. **`connect-mongo@6.0.0` CommonJS Named Export (`server/config/session.js:1`, `tests/session-store.test.js:8`, `tests/render-startup.test.js:38`):**
   - `connect-mongo@6.0.0` exports `{ MongoStore, createKrupteinAdapter, createWebCryptoAdapter, default }` rather than a top-level class function in CommonJS (`MongoStore.create` threw `TypeError` with the old `const MongoStore = require('connect-mongo')` import).
   - Updated `server/config/session.js` and `tests/session-store.test.js` to `const { MongoStore } = require('connect-mongo');`, and updated the offline mock in `tests/render-startup.test.js:38` to `{ MongoStore: { create() { ... } } }`.
   - Verified `MongoStore.create()` and `MongoStore.prototype.clear()` (`deleteMany({})` preserving TTL index) remain intact in `connect-mongo@6.0.0`.
   - All cookie settings (`httpOnly: true`, `sameSite: 'lax'`, `secure: env.NODE_ENV === 'production'`, 7-day `maxAge`), `collectionName: 'sessions'`, `autoRemove: 'native'`, and shared `Mongoose` `MongoClient` ownership remain unchanged.
2. **Mongoose 9 Compatibility:**
   - Zero `schema.pre(`, `.post(`, or `doValidate(` usages exist in `server/`.
   - Added `tests/mongoose-compat.test.js` verifying model initialization, schema indexes, async `validate()` (avoiding the Mongoose 10 `validateSync()` deprecation warning), trimming, ObjectId casting, and serialization. *(Note: pre-existing tests in `academic-classification.test.js` emit non-fatal Mongoose `validateSync()` deprecation warnings on Mongoose 9 — left untouched per narrow scope.)*

---

## 4. Files Changed

- `package.json` — Updated `mongoose` (`^9.13.6`) and `connect-mongo` (`^6.0.0`).
- `package-lock.json` — Coordinated lockfile update resolving `mongodb@7.9.1` while preserving `body-parser@1.20.9` and `qs@6.16.2`.
- `server/config/session.js` — Switched to `const { MongoStore } = require('connect-mongo');`.
- `tests/session-store.test.js` — Switched to named `MongoStore` import and added `store.clear()` regression test verifying `deleteMany({})` preserves TTL indexes.
- `tests/render-startup.test.js` — Updated `connect-mongo` offline mock shape to `{ MongoStore: { create() ... } }`.
- `tests/mongoose-compat.test.js` — Created offline Mongoose 9 model/index/validation/casting/ObjectId tests.
- `docs/reports/PAPERS-MONGODB-DEPENDENCY-SECURITY-REMEDIATION.md` — This report.

---

## 5. Test Results (Offline vs. Real MongoDB)

- **Focused MongoDB / session / startup tests (`node --test tests/session-store.test.js tests/mongoose-compat.test.js tests/render-startup.test.js`):** **`19 / 19` passed** (`0` failed).
- **Full offline test suite (`node --test tests/*.test.js`):** **`662 / 662` passed** (`0` failed, `0` skipped — up from `660 / 660` baseline).
- **Real MongoDB vs. Mocked Tests:**
  - **Performed (Offline / Mocked):** All 662 tests use mocked `MongoClient` / `collection` / Mongoose model methods and do **not** open a live MongoDB connection.
  - **Not Performed (Requires Live MongoDB / Staging):** Real Atlas `mongodb+srv://` handshake under `mongodb@7.9.1`, live `connect-mongo@6.0.0` `sessions` TTL index creation/expiry, live Google OAuth login/logout, live `removeLibraryPaper` replica-set transaction, and live `/api/health/ready` disconnect/reconnect recovery.

---

## 6. Remaining Risks & Deployment Considerations

1. **Live MongoDB verification required before production deployment:** Verify `connect-mongo@6.0.0` + `mongoose@9.13.6` + `mongodb@7.9.1` against a real MongoDB instance in staging before claiming deployment readiness.
2. **Pre-existing `validateSync()` deprecation warnings:** 5 Mongoose 9 warnings appear from existing tests using `validateSync()`; non-blocking on Mongoose 9 (scheduled for removal in Mongoose 10).
3. **Boundaries preserved:** No `.env`, secret, OAuth, auth architecture, Parent integration, CSP, DB migration, Atlas/Render provisioning, or Git stage/commit/reset/clean changes were performed.

---

## 7. SHA-256 Hashes & Final Git Status

*(Verified in final command output below.)*
