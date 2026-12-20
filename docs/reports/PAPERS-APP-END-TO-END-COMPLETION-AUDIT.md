# Papers App — End-to-End Project Completion Audit

**Audit Date:** 2026-12-03  
**Repository:** `C:\Users\arung\Documents\Papers-Extraction` (extracted `research-tracker` / Papers module)  
**Runtime Inspected:** Node.js `v22.23.2`, Express `4.22.3`, Mongoose `^8.5.0`  
**Audit Scope:** Read-only end-to-end assessment of standalone functionality, security/deployment readiness, and AI Parent (CogniShelf) integration readiness. No application code, tests, architecture contracts, or security decisions were modified.

---

## 1. Executive Summary

Papers is **functionally near-complete as a standalone local research-library application (~88% standalone readiness)**, with 630 of 631 offline tests passing, complete CRUD/discovery/DOI/classification/reminder workflows, and a responsive vanilla JS frontend. However, it is **not yet independently production-deployed or hardened** (3 production `npm audit` vulnerabilities, in-memory rate limiting, overloaded `SESSION_SECRET`, and 1 Windows CRLF test portability failure), and it is **early-stage for AI Parent (CogniShelf) integration (~18% integration readiness)**.

| Dimension | Weighted Completion | Status |
|---|---:|---|
| **1. Standalone Application Functionality** | **88.25% (~88%)** | Core features complete locally; pending dependency/rate-limit hardening, CRLF test fix, and verified production deployment |
| **2. AI Parent (CogniShelf) Integration Readiness** | **18.25% (~18%)** | Architecture & 224-vector corpus defined; Task 1–3 revocation snapshot docs/prototype done; **BLOCKED** on Gate A approvals (`OD-04`–`OD-24`, `OD-29`, `TI-04A`, `TI-05A`) and external evidence (`OD-05`–`OD-08`) |
| **Overall Combined Project Completion** *(50/50 weighting)* | **53.25% (~53%)** | Standalone usable locally; Parent integration and production deployment remain unbuilt |

---

## 2. Weighting Methodology

Percentages are calculated strictly from observed repository evidence using two separate 100% tracks, averaged 50/50 for the combined score:

- **Track A (Standalone Application — 100%):**
  - Core Research Library & CRUD (25%)
  - Academic Discovery, Classification & Verification (20%)
  - Frontend UI & Responsive Experience (20%)
  - Transitional Auth, Sessions, CSRF & Identity Boundary (15%)
  - Offline Test Suite & Verification (10%)
  - Security Hardening & Production Deployment (10%)
- **Track B (AI Parent Integration — 100%):**
  - Architecture & Contract Specification (25%)
  - Revocation Snapshot & Control-Plane Implementation (25%)
  - Parent JWT/JWS Verification, JWKS Cache & Workload Auth (20%)
  - Opaque String `ownerId` & Legacy Identity Migration (15%)
  - Operational Readiness (Gate B/C) & Conformance Evidence (15%)

---

## 3. Feature-by-Feature Completion Matrix

### 3.1 Track A — Standalone Application Features

| Area | Repository Evidence | Weight | Score | Weighted | Gaps / Notes |
|---|---|---:|---:|---:|---|
| **Core Research Library & CRUD** | `server/models/` (`Paper.js`, `UserPaper.js`, `Category.js`, `Reminder.js`), `server/controllers/` (`paperController.js`, `categoryController.js`, `reminderController.js`), `server/routes/` (`paperRoutes.js`, `categoryRoutes.js`, `reminderRoutes.js`) | 25% | 95% | 23.75% | All ownership-scoped CRUD endpoints implemented & tested; `UserPaper.pdfReference` long-term disposition undecided (`current-state.md:150`). |
| **Academic Discovery, Classification & Verification** | `server/services/academic/` (`openAlexService.js`, `crossrefService.js`, `boundedJson.js`, `doi.js`, `academicClassification.js`, `classificationHandoff.js`, `metadataComparison.js`, `classificationBackfill.js`), `paperVerificationController.js`, `scripts/backfillAcademicClassification.js` | 20% | 95% | 19.00% | Bounded 8s timeout & 1–2 MiB fetch caps implemented; `classificationHandoff.js` shares `SESSION_SECRET` with Express sessions (transitional coupling). |
| **Frontend UI & Responsive Experience** | `public/` (9 HTML pages, `css/style.css`, `css/paper-details.css`, `js/components/paperShelf.js`, 6 page scripts, 7 utility scripts) | 20% | 95% | 19.00% | Responsive desktop/mobile UI, SVG academic visuals, reminders, and CSRF-aware `api.js` implemented; `paper-details.css` uses CRLF causing 1 Windows test failure. |
| **Transitional Auth, Sessions, CSRF & Identity** | `server/config/passport.js`, `session.js`, `environment.js`, `server/middleware/` (`identityContext.js`, `authMiddleware.js`, `csrf.js`), `authRoutes.js`, `profileController.js` | 15% | 90% | 13.50% | Explicit `IDENTITY_PROVIDER` (`passport` \| `development`), hosted-marker fail-closed guard, timing-safe 64-char CSRF, MongoDB sessions. Google OAuth/User model is transitional. |
| **Offline Test Suite & Verification** | `tests/*.test.js` (14 test files) | 10% | 95% | 9.50% | `630 / 631` tests pass offline (`node --test tests/*.test.js`); 1 CRLF regex failure in `tests/paper-edit-policy.test.js:378`; no live MongoDB/browser E2E run. |
| **Security Hardening & Deployment** | `server.js` (`helmet`, `cors`, `express.json()`), `externalRateLimit.js`, `vercel.json`, `docs/render-deployment.md`, `docs/vercel-migration.md` | 10% | 35% | 3.50% | `npm audit --omit=dev` reports **3 vulnerabilities (2 high in `mongoose`, 1 moderate in `qs`)**; rate limiter is in-process memory only; **no standalone production deployment verified**. |
| **Track A Subtotal** | | **100%** | | **88.25%** | |

### 3.2 Track B — AI Parent (CogniShelf) Integration Features

| Area | Repository Evidence | Weight | Score | Weighted | Gaps / Notes |
|---|---|---:|---:|---:|---|
| **Architecture & Contract Specification** | `docs/architecture/` (`interface.md`, `owner-decisions.md`, `contract-readiness.md`, `security-test-vectors.md`), `phase-2.4g-r3-f1` package | 25% | 60% | 15.00% | `AC-01`–`AC-08`, `OD-01`–`OD-03`, `OD-25`–`OD-28`, and 224-vector corpus (59 pos / 165 neg) exist. Contract **NOT frozen**: `OD-04`–`OD-24`, `OD-29`, `TI-04A`, `TI-05A` unapproved; `REV-SNAPSHOT-012` blocked. |
| **Revocation Snapshot & Control Plane** | `prototypes/revocation-snapshot-v1/snapshotValidator.js`, `tests/prototype-snapshot-v1.test.js` (14 tests), `reviews/task-2-owner-decision-evidence.md`, `reviews/task-3-owner-approval-package.md` | 25% | 10% | 2.50% | Only non-production Task 1 structural validator + Task 2–3 governance docs exist. `OD-04`–`OD-13` implementation **BLOCKED**; no JCS/SHA-256, attestation, heartbeat/lease, durable store, or transport. |
| **Parent JWT/JWS, JWKS Cache & Workload Auth** | Not present in `server/` | 20% | 0% | 0.00% | No ES256 assertion verification, JWKS 15m/24h cache, mTLS/workload auth, or private-ingress enforcement implemented. |
| **Opaque String `ownerId` & Migration** | `server/middleware/identityContext.js` (boundary only) | 15% | 5% | 0.75% | `identityContext.js` isolates `subjectId`, but all models/queries still use MongoDB `ObjectId`; `TI-09` legacy reconciliation/migration is unauthorized. |
| **Operational Readiness (Gate B/C) & Conformance** | `phase-2.4g-r3-owner-decision-register.md` | 15% | 0% | 0.00% | `OD-17`–`OD-22`, `OD-23A`–`23E`, `TI-01`–`TI-03`, `TI-04B`, `TI-05B`, `TI-06`–`TI-11` unapproved/unbuilt; no executable conformance suite for the 224 vectors. |
| **Track B Subtotal** | | **100%** | | **18.25%** | |

---

## 4. Architecture and Security Status

- **Implemented security controls (standalone):**
  - `helmet` security headers and session-bound timing-safe `X-CSRF-Token` validation (`server/middleware/csrf.js`).
  - Explicit `IDENTITY_PROVIDER` selection with fail-closed hosted-marker rejection for `development` mode (`server/config/environment.js`).
  - Ownership-scoped MongoDB queries via frozen `{ provider, subjectId }` context (`server/middleware/identityContext.js`).
  - Bounded external fetches (8s timeout, redirect rejection, 1–2 MiB caps in `boundedJson.js`).
- **Open security & operational gaps:**
  - **Dependency vulnerabilities (`npm audit --omit=dev`):** 3 vulnerabilities — 2 High (`mongoose`: GHSA-8332-j7wj-wjw4, GHSA-6972-9mcm-vhwj) and 1 Moderate (`qs`: GHSA-6pq8-jhm2-2vcw).
  - **In-memory rate limiting:** `externalRateLimit.js` resets per process and is not shared across instances.
  - **`SESSION_SECRET` coupling:** Used for both Express sessions and `classificationHandoff.js` HMAC signing.
  - **No `TODO`/`FIXME` debt in code:** Search across `server.js`, `server/`, `public/`, and `scripts/` found zero `TODO`/`FIXME`/`HACK` markers.

---

## 5. Test Results

- **Full offline suite (`node --test tests/*.test.js`):**
  - **Total:** `631` tests | **Passed:** `630` | **Failed:** `1` | **Skipped:** `0`
  - **Single failure:** `tests/paper-edit-policy.test.js:378` (`short and missing abstracts do not show a disclosure control`) — regex expects LF (`\n`) in `public/css/paper-details.css` while Windows checkout has CRLF (`\r\n`). Known test-portability issue, not an application defect.
  - **Prototype subset (`tests/prototype-snapshot-v1.test.js`):** `14 / 14` pass (included in the 631 total).
- **Missing test coverage:** Live MongoDB integration tests, browser E2E tests, and executable conformance tests for the 224-vector Parent assertion corpus.

---

## 6. Revocation Snapshot Status (Tasks 1–3)

- **Task 1 (Completed — R1-F2):** Isolated non-production structural validator `prototypes/revocation-snapshot-v1/snapshotValidator.js` + 14 unit tests in `tests/prototype-snapshot-v1.test.js` covering **only** `OD-01`–`OD-03` and `OD-25`–`OD-28` (`declaredCompletenessMeaning` only; `fresh: false`, `authoritative: false`, `safeToApply: false`).
- **Task 2 (Completed):** Evidence dossier `prototypes/revocation-snapshot-v1/reviews/task-2-owner-decision-evidence.md` classifying `OD-04`–`OD-13` (`5` `EVIDENCE-SUPPORTED`, `4` `EXTERNAL-EVIDENCE-REQUIRED`, `1` `OWNER-DECISION-REQUIRED`).
- **Task 3 (Completed):** Owner approval package `prototypes/revocation-snapshot-v1/reviews/task-3-owner-approval-package.md` with consolidated decision matrix, external evidence requests (`OD-05`–`OD-08`), `OD-12` 4-alternative trade-off analysis, and unfilled sign-off sheet.
- **Current status:** `OD-04`–`OD-13` remain **unapproved**, `REV-SNAPSHOT-012` remains **blocked/parameterized**, `OD-14`–`OD-16` remain **deferred**, and implementation beyond Task 1 remains **BLOCKED**.

---

## 7. Prioritised Remaining Work & Dependency-Aware Roadmap

### Priority Breakdown
- **P0 (Critical — Security & Gate A Blockers):**
  1. Remediate `mongoose` (2 High) and `qs` (1 Moderate) advisories (`npm audit fix` / controlled upgrade + regression test).
  2. Fix Windows CRLF test portability in `tests/paper-edit-policy.test.js:378` (or `.gitattributes`).
  3. Collect external evidence for `OD-05`–`OD-08` and obtain owner approvals for `OD-04`–`OD-13` (including `OD-12` to unblock `REV-SNAPSHOT-012`).
  4. Resolve remaining Gate A decisions (`OD-14`–`OD-16`, `OD-24`, `OD-29`, `TI-04A`, `TI-05A`) and freeze the normative contract.
- **P1 (High — Standalone Production & Core Parent Integration):**
  5. Separate `SESSION_SECRET` from `classificationHandoff.js` signing key; decide shared store for `externalRateLimit.js`.
  6. Implement & verify standalone production deployment (MongoDB Atlas/managed DB, HTTPS, env validation, smoke tests).
  7. Implement raw snapshot parser, JCS/SHA-256 canonicalizer, attestation/heartbeat verifiers, and durable anti-rollback store (conditional on Gate A freeze + Gate B `TI-01`–`TI-08`, `OD-17`–`OD-21`).
  8. Implement Parent ES256 JWT/JWS verification, JWKS 15m/24h cache, and workload authentication.
- **P2 (Medium — Ownership Transition & Conformance):**
  9. Transition `UserPaper`/`Category`/`Reminder` ownership from MongoDB `ObjectId` to opaque string `ownerId` and execute `TI-09` legacy migration (only after explicit migration authorization).
  10. Build executable conformance suite covering all 224+ security test vectors.
- **P3 (Low — Cleanup & Deferred Features):**
  11. Resolve `UserPaper.pdfReference` disposition; remove transitional Passport/Google OAuth code after Parent cutover; address Gate C retention policies (`OD-23A`–`23E`).

### Recommended Execution Order
1. **Milestone 1 (Standalone Hardening):** Fix P0 dependency advisories (`mongoose`/`qs`), fix CRLF test portability, decouple handoff signing key, and verify standalone deployment.
2. **Milestone 2 (Gate A Closure):** Supply `OD-05`–`OD-08` evidence → approve `OD-04`–`OD-13` → approve `OD-14`–`OD-16`, `OD-24`, `OD-29`, `TI-04A`, `TI-05A` → **Freeze Contract**.
3. **Milestone 3 (Parent Integration & Gate B):** Implement snapshot/revocation pipeline, ES256/JWKS verifier, `ownerId` transition, and 224-vector conformance suite.
4. **Milestone 4 (Cutover & Gate C):** Authorize & execute `TI-09` migration, retire transitional Google OAuth/User fields, and finalise `OD-23C` Papers retention policy.

---

## 8. Definition of Done

1. **Standalone Complete & Deployable:** `631/631` offline tests pass, `0` High/Critical `npm audit` vulnerabilities in production dependencies, `SESSION_SECRET` decoupled from handoff signing, rate-limiting strategy documented/implemented, and a verified staging/production deployment passes health and smoke checks.
2. **AI Parent Integration Ready:** Gate A contract frozen; Gate B operational values & infrastructure (`TI-01`–`TI-08`, `TI-10`–`TI-11`, `OD-17`–`OD-22`) approved; 224-vector conformance suite passing; `ownerId` string ownership and authorized `TI-09` migration complete; transitional Google OAuth/Passport removed.

---

## 9. Recommended Next Implementation Milestone

**Milestone 1 — Standalone Dependency & Test-Portability Hardening** (can proceed immediately without waiting on Gate A):
- Upgrade/patch `mongoose` and `qs` to resolve the 3 production `npm audit` advisories and re-run `node --test tests/*.test.js`.
- Fix the CRLF/LF regex portability issue in `tests/paper-edit-policy.test.js:378` so all `631/631` tests pass on Windows.
- In parallel, submit the Task 3 approval package (`task-3-owner-approval-package.md`) to the Project Owner and KMS/Security/Platform operators to unblock `OD-04`–`OD-13`.
