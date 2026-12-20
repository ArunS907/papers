# CogniShelf Papers — MongoDB Dependency Security Assessment

**Date:** 2026-12-20  
**Repository:** `C:\Users\arung\Documents\Papers-Extraction`  
**Task Type:** READ-ONLY Security & Remediation Assessment — **NO packages installed/upgraded, NO code or lockfile modified**  
**Local Runtime Observed:** Node.js `v26.15.0` (target Render runtime: Node `22.x`)

---

## 1. Executive Summary

`npm audit --omit=dev` reports **3 affected packages** (`mongodb`, `mongoose`, `connect-mongo`) with a headline severity of **3 critical** because npm propagates the highest underlying advisory severity onto each dependent package. The actual **unique advisory breakdown** on the single installed driver (`mongodb@6.20.0`) is:

- **1 Critical:** `GHSA-qmhq-mh7j-xr7c` (CVE-2026-126837) — SRV validation redirection (`>=3.3.3 <7.8.0`). **Conditional / deployment-reachable** on `mongodb+srv://` Atlas URIs if DNS SRV responses are attacker-controlled.
- **1 High:** `GHSA-77w5-j825-v4qm` (CVE-2026-119179) — Client-side `timeoutMS` reply exposure (`>=6.11.0 <6.22.0`). **Theoretical / not reachable** in current codebase (`timeoutMS` is not configured).
- **1 Moderate:** `GHSA-c5cf-gf4q-92vj` (CVE-2026-126835, CVSS `6.5`) — OIDC `ENVIRONMENT` confusion (`>=6.7.0 <7.9.0`). **Theoretical / not reachable** in current codebase (OIDC auth is not used).

**Recommended Remediation Path:** **Option C — Coordinated upgrade of `mongoose@9.13.6` + `connect-mongo@6.0.0` (resolving `mongodb@~7.9`, `>=7.9.0`)** in a dedicated, owner-authorized task after verifying `connect-mongo@6` API compatibility in `server/config/session.js`. Upgrading `connect-mongo` alone does **not** resolve the Critical or Moderate advisories because `mongoose@8.x` (through latest `8.24.15`) pins `mongodb: "~6.20.0"`.

---

## 2. Exact Installed Dependency Tree

From `npm ls mongodb mongoose connect-mongo` and `npm explain mongodb`:

```text
papers@0.1.0 C:\Users\arung\Documents\Papers-Extraction
+-- connect-mongo@5.1.0      (package.json: "^5.1.0", peer: mongodb >= 5.1.0 < 7)
| `-- mongodb@6.20.0
`-- mongoose@8.24.12         (package.json: "^8.5.0", dep:  mongodb ~6.20.0)
  `-- mongodb@6.20.0 deduped
```

- **Duplicate Driver Versions:** **None** — only one instance (`mongodb@6.20.0`) exists at `node_modules/mongodb`.
- **Latest `mongoose@8.x` check:** `mongoose@8.24.15` still depends on `mongodb: "~6.20.0"`.
- **Latest `mongodb@6.x` check:** `mongodb@6.22.0` exists (patches `GHSA-77w5-j825-v4qm` only; does **not** patch `GHSA-qmhq-mh7j-xr7c` or `GHSA-c5cf-gf4q-92vj`).

---

## 3. Advisory Classification & Reachability Assessment

| Advisory / CVE | True Severity (CWE) | Vulnerable Range | Patched Version | Exposure Type | Evidence & Reachability Analysis |
|---|---|---|---|---|---|
| **`GHSA-qmhq-mh7j-xr7c`** (`CVE-2026-126837`) | **Critical** (`CWE-180`) | `>=3.3.3 <7.8.0` | **`>=7.8.0`** *(no `6.x` backport)* | **Conditional / Deployment-Reachable** | `server/config/environment.js:10` accepts both `mongodb://` and `mongodb+srv://`. MongoDB Atlas standard connection strings use `mongodb+srv://`. Not confirmed exploited, but reachable if DNS SRV records in a deployment environment are tampered with or compromised. |
| **`GHSA-77w5-j825-v4qm`** (`CVE-2026-119179`) | **High** (`CWE-226`) | `>=6.11.0 <6.22.0` *(and `>=7.0.0 <7.8.0`)* | **`6.22.0`** or **`>=7.8.0`** | **Theoretical / Not Reachable in Code** | Zero occurrences of MongoDB `timeoutMS` in `server.js` or `server/`. `server/config/db.js:4` calls `mongoose.connect(process.env.MONGODB_URI)` with no options object. (All `timeoutMs` matches in `boundedJson.js`, `openAlexService.js`, `crossrefService.js` are HTTP `fetch` timeouts.) *Caveat:* an external `MONGODB_URI` containing `?timeoutMS=...` could opt in. |
| **`GHSA-c5cf-gf4q-92vj`** (`CVE-2026-126835`) | **Moderate** (`CWE-923`, CVSS `6.5`) | `>=6.7.0 <7.9.0` | **`>=7.9.0`** *(no `6.x` backport)* | **Theoretical / Not Reachable in Code** | Zero occurrences of `MONGODB-OIDC`, `OIDC_CALLBACK`, `OIDC_HUMAN_CALLBACK`, or `ALLOWED_HOSTS` in application code or config. Intended Atlas auth uses standard database username/password credentials. |

---

## 4. Remediation Options Comparison

| Option | Packages Changed | Clears All 3 Advisories? | Compatibility & Risk Assessment | Verdict |
|---|---|---|---|---|
| **A. Upgrade `connect-mongo` to `6.0.0` only** | `connect-mongo@6.0.0` | **No** — `mongoose@8.24.12` pins `mongodb@~6.20.0`, keeping `6.20.0` (or at most `6.22.0`) | Relaxes `connect-mongo` peer dep to `mongodb >=5.0.0`, requires Node `>=20.8.0`, breaks `MongoStore.create` API (`session.js:7`), **still leaves Critical SRV and Moderate OIDC advisories open** | **Insufficient** |
| **B. Force `mongodb@7.9.0` override alone** | `overrides: { mongodb: "7.9.0" }` | Yes (version-wise) | **Unsafe** — violates `mongoose@8.24.12` dependency pin (`~6.20.0`) and `connect-mongo@5.1.0` peer dep (`< 7`); unsupported driver/ODM matrix | **Rejected** |
| **C. Coordinated `mongoose@9.13.6` + `connect-mongo@6.0.0`** | `mongoose@9.13.6`, `connect-mongo@6.0.0` → **`mongodb@~7.9` (`>=7.9.0`)** | **Yes — clears all 3** | Node `>=20.19.0` (compatible with Node `22.x` and local `v26.15.0`); `connect-mongo@6` peer `express-session@^1.17.1` matches installed `^1.18.0`; `connect-mongo@6` peer `mongodb@>=5.0.0` matches `~7.9`; **requires inspecting/updating `server/config/session.js:7` (`MongoStore.create` breaking change)** and verifying `store.clear()` / Mongoose 9 behavior | **Recommended** |
| **D. Interim `mongodb@6.22.0` patch (temporary bridge)** | `mongodb@6.22.0` (within `~6.20.0`? No — `~6.20.0` allows only `6.20.x`) | **No** — only fixes High `GHSA-77w5-j825-v4qm` (already non-reachable); requires `overrides` anyway | Minimal value since `timeoutMS` is not enabled, and still leaves Critical `GHSA-qmhq-mh7j-xr7c` and Moderate `GHSA-c5cf-gf4q-92vj` unpatched | **Not Recommended** |

> **Temporary Operational Mitigation (While Upgrade Is Planned):** If a `mongodb+srv://` URI is used in any environment before upgrading to `mongodb@>=7.9.0`, confirm trusted DNS resolution and ensure `MONGODB_URI` does **not** set `timeoutMS` or `MONGODB-OIDC` auth parameters. (Do **not** modify `.env` or print credentials.)

---

## 5. Compatibility Matrix (Recommended Option C)

| Dependency / Surface | Current | Target (Option C) | Verified Compatibility / Action Needed |
|---|---|---|---|
| **Node.js** | Local `v26.15.0`; Render target `22.x` | `mongoose@9.13.6`: `>=20.19.0`; `connect-mongo@6.0.0`: `>=20.8.0`; `mongodb@7.9.0`: `>=20.19.0` | **Compatible** with both Node `22.x` and `26.x` |
| **`express-session`** | `^1.18.0` | `connect-mongo@6.0.0` peer: `^1.17.1` | **Compatible** |
| **`mongoose` schemas / hooks** | `^8.5.0` (`8.24.12`) | `9.13.6` (`mongodb: "~7.9"`) | **Low risk:** Codebase search confirmed **0** `schema.pre(`, `.post(`, or `doValidate(` usages in `server/` (Mongoose 9's primary breaking changes) |
| **`connect-mongo` API (`server/config/session.js`)** | `5.1.0` (`MongoStore.create(...)` at `line 7`) | `6.0.0` | **Breaking change:** Verify `connect-mongo@6.0.0` constructor/factory API and `collectionP` typing before upgrading; `store.clear()` now uses `deleteMany` preserving TTL indexes |
| **MongoDB Atlas & existing `sessions` / domain collections** | `mongodb@6.20.0` | `mongodb@~7.9` (`>=7.9.0`) | Wire protocol compatible with Atlas; existing `sessions`, `papers`, `userpapers`, `categories`, `reminders`, `users` collections preserved |
| **Parent-injected `storageAdapter.js`** | Standalone mock-tested | Same interface | Re-verify `storageAdapter` + real Mongoose `useDb()` / `sessionOptions` integration once live MongoDB testing is authorized |

---

## 6. Required Regression Tests (For Separate Implementation Task)

*(Do not implement tests in this read-only assessment.)*

1. **Google OAuth login & callback** (`tests/oauth-state.test.js` + live staging smoke check).
2. **Session creation, persistence, expiration (7-day TTL), and logout** (`tests/session-store.test.js` + real `MongoStore` startup check against `connect-mongo@6.0.0`).
3. **MongoDB connection startup & readiness** (`tests/render-startup.test.js`, `tests/operational-hardening.test.js`, `/api/health` vs `/api/health/ready` for states `0/1/2/3`).
4. **Database disconnection / reconnection recovery** (verify `/api/health` stays `200` and `/api/health/ready` transitions `503` → `200`).
5. **Existing application data access & CRUD** (`Paper`, `UserPaper`, `Category`, `Reminder`, `User` queries, unique indexes, `updateMany`, and transactional `removeLibraryPaper`).
6. **Parent-injected storage adapter contract** (`tests/parent-integration-readiness.test.js` + future real Mongoose `useDb()` check).
7. **Full offline suite (`node --test tests/*.test.js`)** and **`npm audit --omit=dev`** confirming **`0` vulnerabilities**.

---

## 7. Risks & Rollback Plan

- **Upgrade Risks:**
  - `connect-mongo@6.0.0` breaking API change in `server/config/session.js` (factory/constructor change and `collectionP` initialization).
  - Unexpected behavioral differences in `mongoose@9.x` query/validation edge cases or `tests/session-store.test.js` mocks.
  - Lockfile churn across `mongodb`, `bson`, `mongoose`, and `connect-mongo`.
- **Rollback Plan:**
  - Capture pre-upgrade SHA-256 hashes of `package.json`, `package-lock.json`, `server/config/session.js`, and `tests/session-store.test.js` before upgrading.
  - Perform the upgrade in a separate branch or cleanly reversible edit; if any regression appears in offline tests or staging smoke verification, revert `package.json`, `package-lock.json`, and `server/config/session.js`, run `npm ci --omit=dev --ignore-scripts` (or `npm ci`), and confirm `660/660` tests pass.

---

## 8. Boundaries & Verification

- **Read-Only Confirmed:** No `package.json`, `package-lock.json`, `node_modules`, code, tests, `.env`, secrets, OAuth, auth/identity, storage adapter, or deployment files were modified. No database operations or Git stage/commit/reset/clean commands were executed.
- **Deliverable:** `docs/reports/PAPERS-MONGODB-DEPENDENCY-SECURITY-ASSESSMENT.md` *(byte count, SHA-256 hash, and Git status verified in final command output)*.
