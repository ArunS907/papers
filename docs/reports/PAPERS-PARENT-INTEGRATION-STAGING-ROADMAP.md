# CogniShelf Papers — Parent Integration & Staging Roadmap

**Date:** 2026-12-04  
**Repository:** `C:\Users\arung\Documents\Papers-Extraction`  
**Companion Review:** `docs/reports/PAPERS-PARENT-INTEGRATED-STAGING-ARCHITECTURE-REVIEW.md`  
**Status:** Proposed sequence — **Planning only; no implementation or provisioning authorized yet**

---

## 1. Guiding Principles

1. **Preserve standalone stability** (`643/643` offline tests, `0` prod `npm audit` vulnerabilities, `IDENTITY_PROVIDER=development` and `passport` modes) until Parent integration is verified end-to-end.
2. **Do not provision disposable standalone Atlas/OAuth infrastructure** unless the owner explicitly decides to run standalone Step 6B first.
3. **Never weaken Parent Identity Assertion or module-level record ownership**; Parent authentication grants entry (`papers:access`) only, while Papers continues enforcing `ownerId` isolation on every `UserPaper`, `Category`, and `Reminder` operation.

---

## 2. Proposed Implementation Sequence

### Phase A — Owner Decision & Parent Repository Discovery *(Proposed Next Task)*
1. **Owner Architecture Decision:** Confirm **Model C (Hybrid Transition)** and formally defer standalone Atlas `M0` provisioning.
2. **Parent Repository Inspection (Read-Only):** Inspect the CogniShelf Parent repository (not currently local) to verify:
   - Module hosting topology (in-process Express mount vs. Parent BFF proxy to private Papers service).
   - Parent staging environment existence, MongoDB Atlas staging cluster, and database/collection isolation conventions.
   - Parent IdP/session/CSRF transport and how Parent BFF forwards requests to Papers.
   - Parent ES256/P-256 KMS signing, issuer/JWKS endpoints, workload auth/mTLS, and emergency revocation infrastructure.

### Phase B — Freeze Parent Identity Assertion Contract
1. Complete independent review of `docs/architecture/parent-identity-assertion-contract-readiness.md` (Phase 2.4D-R1/2.4E).
2. Resolve remaining freeze blockers:
   - `CONS-004`: exact `SNAPSHOT_SCHEMA`, set semantics, digest encoding, and envelope authentication profile.
   - Owner-approved operational values: Decision 4 (staging/prod issuer & JWKS URLs), Decision 13 (revocation thresholds/transport/storage/SLO), Decision 16 (account lifecycle timing), Decision 17 (legacy ObjectId reconciliation governance).
   - Infrastructure evidence: Decision 6 (`WORKLOAD_AUTH`) and Decision 11 (managed non-exportable P-256 signing).

### Phase C — Papers Integration Implementation (Code & Tests, Offline)
*(Preserve `development` mode and existing standalone behavior behind explicit `IDENTITY_PROVIDER` selection until cutover.)*
1. **Environment & Config (`server/config/environment.js`):** Add `IDENTITY_PROVIDER=parent` validation (require Parent issuer/JWKS/audience/client/workload config and mandatory `CLASSIFICATION_HANDOFF_SECRET`; reject standalone Google OAuth & `DEVELOPMENT_IDENTITY_USER_ID` in `parent` mode).
2. **Parent Assertion Verifier (`server/middleware/identityContext.js`):** Implement fail-closed ES256 JWT/JWS verification, JWKS caching/rotation/tombstone/revocation checks, and canonical lowercase UUIDv4 `ownerId` extraction.
3. **Schema & Ownership Compatibility:** Introduce UUIDv4 `ownerId` fields/indexes/queries on `UserPaper`, `Category`, and `Reminder` (plus Decision 17 legacy reconciliation adapter if existing ObjectId data must be preserved).
4. **Handoff, Rate Limiter & CSRF Alignment:**
   - `classificationHandoff.js`: Require `CLASSIFICATION_HANDOFF_SECRET` in `parent` mode and bind to `ownerId`.
   - `externalRateLimit.js`: Accept UUIDv4 `ownerId` keys (removing the 24-hex ObjectId-only check), decouple from `req.session` if Parent owns sessions, and adopt an atomic shared store if running >1 instance.
   - `csrf.js` / `authRoutes.js`: Align CSRF/session boundary with Parent BFF transport.
5. **Test Suite:** Implement and pass all 224 Parent Identity Assertion security test vectors (`docs/architecture/parent-identity-assertion-security-test-vectors.md`) alongside existing offline tests.

### Phase D — Parent-Owned Staging Deployment & Integration Verification
1. **Configure Parent Staging DB & Secrets:** Provision a logical database/namespace and least-privilege DB user for Papers inside Parent's staging Atlas cluster; configure Parent + Papers staging env vars privately.
2. **Deploy Parent + Papers to Staging:** Roll out Parent BFF + Papers module (with Helmet CSP still in `reportOnly: true`).
3. **Execute Parent-Integrated Staging Smoke Tests:**
   - Liveness (`/api/health` -> `200`) and DB readiness (`/api/health/ready` -> `200`, `503` on DB disconnect, `200` on recovery).
   - End-to-end Parent login -> BFF -> ES256 assertion -> Papers `ownerId` CRUD (`Paper`, `UserPaper`, `Category`, `Reminder`).
   - Cross-user isolation (Account A vs Account B -> `403`/`404`) and missing/invalid/expired/revoked Parent assertion rejection (`401`/`403`).
   - Classification handoff signing/verification under `CLASSIFICATION_HANDOFF_SECRET` (no `SESSION_SECRET` fallback in `parent` mode).
   - Rate-limit enforcement and live browser `Content-Security-Policy-Report-Only` console audit across Parent shell + Papers pages.

### Phase E — Transitional Cleanup & CSP Enforcement (Separately Authorized Only)
1. Retire standalone Passport/Google OAuth/`User` transitional code and Step 4 `SESSION_SECRET` fallback **only** after Parent-integrated staging is accepted and separately authorized.
2. Promote CSP from `reportOnly: true` to enforced **only** after live browser report-only logs are clean and separately authorized.

---

## 3. Rollback Strategy

- **Integration Failure in Staging:** Disable/unmount the Papers module route in Parent staging or roll back the Parent/Papers staging release; standalone Papers (`development` and `passport` modes) remains unaffected in this repository.
- **CSP Regressions:** Keep `reportOnly: true` until all Parent shell + Papers asset directives are verified.
- **Database Isolation:** Keeping Papers in a dedicated logical database/namespace within Parent's staging Atlas cluster allows dropping/resetting staging Papers collections without touching Parent's own staging collections.
