# Papers App — Verified End-to-End Completion Audit

**Audit Date:** 2026-12-03  
**Repository:** `C:\Users\arung\Documents\Papers-Extraction`  
**Primary Report Audited:** `docs/reports/PAPERS-APP-END-TO-END-COMPLETION-AUDIT.md`  
**Runtime Inspected:** Node.js `v22.23.2`, Express `4.22.3`, Mongoose `8.24.4`  
**Methodology:** Read-only verification of source files, test execution, and dependency audit. No application code, tests, lockfiles, architecture contracts, or security decisions were modified. No arbitrary percentage completion scores are assigned.

---

## 1. Executive Summary

Independent verification confirms that the Papers application implements its core standalone research-library workflows (`Paper`, `UserPaper`, `Category`, `Reminder`, OpenAlex discovery/classification, Crossref DOI verification, and a responsive static frontend), with **630 of 631 offline tests passing**. However, verification uncovered **two material inaccuracies** in the original audit report (`PAPERS-APP-END-TO-END-COMPLETION-AUDIT.md`):

1. **`helmet` is NOT mounted:** Although `helmet@^7.1.0` is declared in `package.json:16`, `server.js` (lines 1–66) never imports or registers `helmet()` middleware.
2. **Transitive `body-parser` High vulnerability was omitted:** `npm audit --omit=dev --json` reports **3 vulnerable packages** (`body-parser@1.20.8` [High], `mongoose@8.24.4` [High], `qs@6.16.0` [Moderate]) across **6 advisories**, not just `mongoose` and `qs`.

For **AI Parent (CogniShelf) integration**, Tasks 1–3 of the revocation-snapshot work are complete as non-production prototype/governance artifacts, while `OD-04`–`OD-13` and all remaining Gate A/B/C items remain **unapproved and blocked**.

---

## 2. Evidence-Based Standalone Functionality Matrix

| Capability | Status | Evidence & Classification Basis |
|---|---|---|
| **Core Paper & Library CRUD (`Paper`, `UserPaper`)** | **COMPLETE** | *(Repo + Test-verified)* `server/models/Paper.js`, `UserPaper.js`; `server/controllers/paperController.js`; `server/routes/paperRoutes.js:12–17`. Ownership-scoped via `req.identityContext.subjectId`. Note: `UserPaper.pdfReference` long-term disposition is undecided (`current-state.md:150`). |
| **Categories & Reminders CRUD** | **COMPLETE** | *(Repo + Test-verified)* `server/models/Category.js`, `Reminder.js`; `categoryController.js`, `reminderController.js`; `categoryRoutes.js:9–12`, `reminderRoutes.js:8–12`; `tests/reminders-api.test.js`. |
| **OpenAlex Discovery & Academic Classification** | **COMPLETE** | *(Repo + Test-verified)* `server/services/academic/openAlexService.js` (8s timeout, 2 MiB cap), `academicClassification.js`, `classificationBackfill.js`, `tests/academic-classification.test.js`. |
| **Crossref DOI Verification & Metadata Comparison** | **COMPLETE** | *(Repo + Test-verified)* `server/services/academic/crossrefService.js` (8s timeout, 1 MiB cap), `doi.js`, `metadataComparison.js`, `paperVerificationController.js`, `tests/doi-verification.test.js`. |
| **Frontend UI & Mobile/Desktop Workflows** | **COMPLETE** *(with 1 Windows test-portability issue)* | *(Repo + Test-verified)* 9 HTML pages, `public/js/components/paperShelf.js`, 6 page scripts, 7 utility scripts. `tests/paper-edit-policy.test.js:395` fails on Windows CRLF (`\r\n` vs `\n`) in `public/css/paper-details.css:105–106`. |
| **Transitional Auth & Identity Boundary** | **COMPLETE (Transitional)** | *(Repo + Test-verified)* `server/config/passport.js`, `server/middleware/identityContext.js`, `authMiddleware.js`, `authRoutes.js:12–53`; `tests/development-identity.test.js`, `tests/identity-context.test.js`. Standalone password/registration is intentionally out of scope (`current-state.md:140`). |
| **Classification Handoff Signing** | **PARTIAL** | *(Repo + Test-verified)* `server/services/academic/classificationHandoff.js` works, but couples HMAC signing to `SESSION_SECRET` (`current-state.md:78, 99`). |
| **Live MongoDB & Browser E2E Execution** | **NOT VERIFIED** | *(Evidence gap)* All 631 tests in `tests/*.test.js` run offline using mocks/fixtures; no live MongoDB or browser E2E run was executed in this audit. |

---

## 3. Test Verification Results

### 3.1 Full Offline Test Suite (`node --test tests/*.test.js`)
- **Total:** `631` | **Passed:** `630` | **Failed:** `1` | **Skipped:** `0` *(Test-verified)*
- **Failing Test:** `tests/paper-edit-policy.test.js:378` — `short and missing abstracts do not show a disclosure control`
- **Failing Assertion (`tests/paper-edit-policy.test.js:395`):**
  ```js
  assert.match(css, /\.abstract-toggle \{\n  display: inline-flex; align-items: center; width: auto; min-height: 40px/);
  ```
- **Target Source (`public/css/paper-details.css:105–106`):**
  Contains `.abstract-toggle {` followed by `  display: inline-flex; align-items: center; width: auto; min-height: 40px;`, but with Windows CRLF (`\r\n`) line endings.
- **Assessment:** *(Test-verified)* Confirmed caused solely by CRLF/LF mismatch (`\n` vs `\r\n`). All preceding assertions in the same test (`lines 379–394`) pass; the test is otherwise valid.

### 3.2 Task 1 Prototype Verification (`node --test tests/prototype-snapshot-v1.test.js`)
- **Total:** `14` | **Passed:** `14` | **Failed:** `0` | **Skipped:** `0` *(Test-verified)*
- **Source Hashes:**
  - `prototypes/revocation-snapshot-v1/snapshotValidator.js`: `D4A7BC1985AFC78906C1D51EAEC03F8E55D17EC9F58447CC057D08299A98EEB8`
  - `tests/prototype-snapshot-v1.test.js`: `E86DA88FBC002F0DDDBE521EDE468A278F3FFB3D05EF1448A2B974D62FE9FE5D`
- **Review Findings Verified:** *(Repo + Test-verified)*
  1. `declaredCompletenessMeaning` (`snapshotValidator.js:218`) explicitly states `'declares-full-permanent-signing-key-tombstone-set-through-authoritative-version'`, not authoritative proof.
  2. Parsed-object input boundaries are documented in `snapshotValidator.js:15–20, 58` and tested in `prototype-snapshot-v1.test.js:56–64`.
  3. Equal fractional (`1.5`) and negative (`-1`) versions are accepted as intentional prototype limitations under unresolved `OD-10` (`prototype-snapshot-v1.test.js:201–231`).
  4. Approved `OD-01`–`OD-03`, `OD-25`–`OD-28` rules are tested without implementing unresolved policies.

---

## 4. Dependency Vulnerability Assessment

Verified via `npm audit --omit=dev --json` and `npm ls body-parser mongoose qs --omit=dev` (without modifying `package.json` or `package-lock.json`):

| Package | Installed Version | Direct / Transitive | Dependency Path | Vulnerability IDs | Severity | Vulnerable Range | Fix Available | Breaking? | Remediation Options |
|---|---|---|---|---|---|---|---|---|---|
| `body-parser` | `1.20.8` | Transitive | `express@4.22.3 -> body-parser@1.20.8` | `GHSA-27r3-jxmh-p828` (CVSS 7.5) | **High** | `<1.20.9` | Yes (`>=1.20.9`) | No (patch) | Update `body-parser` in lockfile (`npm audit fix` / `npm update body-parser`) |
| `mongoose` | `8.24.4` | Direct (`^8.5.0`) | `papers@0.1.0 -> mongoose@8.24.4` | `GHSA-gg4r-jv3p-qx3c` (High, 7.5), `GHSA-8332-j7wj-wjw4` (High, 8.2), `GHSA-6972-9mcm-vhwj` (Mod, 6.5), `GHSA-wr5m-5jph-8m96` (Mod, 4.8) | **High** | `>=8.0.0 <8.24.7` | Yes (`>=8.24.7`) | No (minor/patch within `^8.5.0`) | Upgrade `mongoose` to `>=8.24.7` within 8.x range |
| `qs` | `6.16.0` | Transitive | `express@4.22.3 -> qs@6.16.0` (and via `body-parser`) | `GHSA-6pq8-jhm2-2vcw` (CVSS 5.3) | **Moderate** | `>=6.7.0 <=6.16.0` | Yes (`>6.16.0`) | No (patch) | Update `qs` in lockfile (`npm audit fix` / `npm update qs`) |

*Note:* All 3 packages are confirmed by current `npm audit --omit=dev --json`. The original report omitted `body-parser@1.20.8` (`GHSA-27r3-jxmh-p828`).

---

## 5. Production Readiness Matrix

| Control / Area | Status | Repository Evidence & Distinction (Implemented vs. Assumed/Unverified) |
|---|---|---|
| **Auth & Session Security** | **PARTIAL** | *(Repo-verified)* `connect-mongo` TTL sessions, `httpOnly`, `sameSite: 'lax'`, `secure` in `NODE_ENV=production` (`current-state.md:62`). Transitional Google OAuth/User model remains active. |
| **Session-Secret Separation** | **NOT IMPLEMENTED** | *(Repo-verified)* `SESSION_SECRET` signs both Express sessions and `classificationHandoff.js` (`current-state.md:78, 99`). |
| **Rate-Limiting Strategy** | **PARTIAL** | *(Repo-verified)* `server/middleware/externalRateLimit.js` enforces per-user limits (`30` search, `10` DOI), but uses **in-process memory only** (resets on restart, not shared across instances). |
| **CSRF Protection** | **COMPLETE** | *(Repo + Test-verified)* `server/middleware/csrf.js` enforces timing-safe 64-char `X-CSRF-Token` on unsafe `/api` methods; `Cache-Control: no-store` on token endpoint. |
| **Database Config & Backups** | **PARTIAL / NOT VERIFIED** | *(Repo-verified)* `server/config/db.js` connects Mongoose before `app.listen()`; backup/restore procedures for standalone MongoDB are **not documented or verified** in the repo. |
| **Environment Validation** | **COMPLETE** | *(Repo + Test-verified)* `server/config/environment.js` validates required vars and fails closed if `development` mode is paired with hosted markers (`RENDER`, `VERCEL`, etc.). |
| **Error Handling & Logging** | **PARTIAL** | *(Repo-verified)* `server.js:63–65` handles startup errors cleanly, but `server.js` has **no central Express error-handling middleware** `(err, req, res, next)` for unhandled route errors. |
| **Deployment Configuration** | **NOT VERIFIED** | *(Repo-verified)* `vercel.json` sets `maxDuration: 60` and `/api/(.*)` `Cache-Control: private, no-store`, but `current-state.md:86` explicitly states **no standalone Papers production deployment has been verified**. |
| **HTTPS & Security Headers** | **PARTIAL** | *(Repo-verified)* `server.js:18` sets `app.set('trust proxy', trustProxy)` for ingress HTTPS termination, and `server.js:25` uses permissive `app.use(cors())` (`*`). **`helmet` (`package.json:16`) is NOT imported or mounted in `server.js`.** |
| **Health Checks & Smoke Tests** | **PARTIAL** | *(Repo-verified)* `server.js:50–55` exposes `GET /api/health` returning static JSON; it does **not** check MongoDB connection health, and no post-deploy smoke test suite exists. |
| **Operational Recovery & Monitoring** | **NOT IMPLEMENTED** | *(Repo-verified)* No APM, structured metrics, alerting, or standalone recovery runbooks exist in the repository. |

---

## 6. Parent Integration Status (Authorization Boundaries Preserved)

- **Preserved baselines:** Accepted Parent Identity Assertion architecture (`AC-01`–`AC-08`), approved `OD-01`–`OD-03` & `OD-25`–`OD-28`, and the 224-vector corpus (59 positive, 165 negative) remain unchanged.
- **Tasks 1–3 completed (non-production/governance only):**
  - Task 1: `snapshotValidator.js` + `prototype-snapshot-v1.test.js` (`14/14` passing).
  - Task 2: `prototypes/revocation-snapshot-v1/reviews/task-2-owner-decision-evidence.md`.
  - Task 3: `prototypes/revocation-snapshot-v1/reviews/task-3-owner-approval-package.md`.
- **Blocked & Unimplemented:** `OD-04`–`OD-13` remain unapproved (`REV-SNAPSHOT-012` blocked); `OD-14`–`OD-24`, `OD-29`, and `TI-*` remain unapproved; ES256/JWKS verification, `ownerId` string migration (`TI-09`), and 224-vector conformance tests are **NOT IMPLEMENTED**.

---

## 7. Corrections to Original Report (`PAPERS-APP-END-TO-END-COMPLETION-AUDIT.md`)

1. **False `helmet` claim removed:** Original §4 and §8 claimed `helmet` security headers are implemented. Verification of `server.js:1–66` proves `helmet` is **not** required or mounted (only listed in `package.json:16`).
2. **Missing `body-parser` High vulnerability added:** Original §4 reported only `mongoose` and `qs`. `npm audit --omit=dev --json` confirms **`body-parser@1.20.8` (`GHSA-27r3-jxmh-p828`, High)** is also present.
3. **Permissive CORS & missing central error middleware added:** `server.js:25` mounts `cors()` with default wildcard `*`, and `server.js` lacks an Express `(err, req, res, next)` error handler.
4. **Arbitrary percentage scores removed:** Replaced unweighted/subjective percentages (`88.25%`, `18.25%`, `53.25%`) with objective classification labels (`COMPLETE`, `PARTIAL`, `NOT IMPLEMENTED`, `NOT VERIFIED`, `BLOCKED`).

---

## 8. Prioritized Standalone Roadmap

1. **P0 — Immediate Standalone Hardening (no Parent/Gate A dependency):**
   - Remediate `mongoose` (`>=8.24.7`), `body-parser` (`>=1.20.9`), and `qs` (`>6.16.0`) vulnerabilities.
   - Mount `helmet()` in `server.js` and restrict `cors()` origin configuration.
   - Fix CRLF/LF portability in `tests/paper-edit-policy.test.js:395` (`/\r?\n/`) so all `631/631` tests pass on Windows.
2. **P1 — Standalone Production Readiness:**
   - Add central Express error-handling middleware and MongoDB-aware `/api/health` readiness check.
   - Decouple `classificationHandoff.js` signing key from `SESSION_SECRET`.
   - Document/implement shared rate-limit store if multi-instance deployment is planned; execute live MongoDB + staging smoke tests.
3. **P2 — Governance Gate (Parallel):**
   - Supply external evidence for `OD-05`–`OD-08` and obtain owner decisions for `OD-04`–`OD-13` (per `task-3-owner-approval-package.md`).

---

## 9. Explicitly Deferred Work

- `OD-14` (digest text encoding), `OD-15` (timestamp-attestation envelope), `OD-16` (heartbeat/lease envelope), `OD-17`–`OD-24`, `OD-29`, `TI-01`–`TI-11`.
- `UserPaper.pdfReference` long-term disposition (`current-state.md:150`).
- `TI-09` legacy identity reconciliation and `ObjectId` → `ownerId` migration.
- Contract freeze and Phase 2.4H.

---

## 10. Evidence Limitations and Unresolved Questions

- **No live runtime/DB/E2E execution:** All observed test results are from offline mocked/fixture runs (`node --test tests/*.test.js`).
- **External operational evidence absent:** KMS `kid` inventory (`OD-07`), `issuerNamespace` inventory (`OD-08`), lifetime tombstone/byte projections (`OD-05`, `OD-06`), and standalone MongoDB backup/restore runbooks do not exist in the repository.
- **Formal Node.js/npm support range:** Still undecided (`current-state.md:144`).
