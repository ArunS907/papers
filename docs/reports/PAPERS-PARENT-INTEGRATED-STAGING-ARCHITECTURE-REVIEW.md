# CogniShelf Papers — Parent-Integrated Staging Architecture Review

**Date:** 2026-12-04  
**Repository:** `C:\Users\arung\Documents\Papers-Extraction`  
**Project:** CogniShelf Papers  
**Status:** Read-only architecture reassessment & planning — **NO infrastructure provisioned, NO code modified**

---

## 1. Executive Summary & Recommendation

**Recommended Deployment Model:** **Model C — Hybrid Transition** (retaining standalone Papers offline/dev regression capability while targeting **parent-integrated staging** on parent-owned database and authentication infrastructure once the Parent Identity Assertion integration contract is frozen and implemented).

- **Why Separate MongoDB Atlas Provisioning Is Not Necessary Right Now:** Provisioning a separate standalone MongoDB Atlas staging cluster and standalone Google OAuth client is unnecessary if CogniShelf Parent will own primary database storage and authentication in staging and production. Deferring standalone Atlas provisioning avoids duplicating database clusters, credentials, IP allowlists, and OAuth apps that would be superseded upon parent integration.
- **Why Direct Model B (Immediate Parent-Integrated Staging) Is Not Runnable Today:** Papers currently implements only `passport` (Google OAuth + local `User` ObjectId) and `development` identity modes (`server/middleware/identityContext.js`, `server/config/environment.js`). The Parent Identity Assertion contract (`docs/architecture/parent-identity-assertion-contract-readiness.md`) is at Phase 2.4D-R1/2.4E (not yet frozen or implemented), and the CogniShelf Parent repository is not present locally.

---

## 2. Phase 1 — Current Architecture Audit (Verified Facts vs. Unavailable Parent Details)

### 2.1 Verified Implementation Facts in This Repository

| Component | Verified Current State | Source |
|---|---|---|
| **Runtime & Entrypoint** | Single Node.js/Express app (`server.js`); loads `.env`, validates env, connects Mongoose, initializes `connect-mongo` session store, installs Helmet/CSRF/Passport/routes, then listens | `server.js:1–119`, `docs/architecture/current-state.md:7` |
| **Database & Pool** | `connectDB()` connects Mongoose via `MONGODB_URI`; `sessionOptions(connection)` reuses `connection.getClient()` and `connection.name` for `sessions` collection with native TTL (`7` days) | `server/config/db.js:3–7`, `server/config/session.js:5–16` |
| **Identity Context** | `identityContext.js` supports only `passport` (`req.user._id` 24-hex ObjectId) and `development` (validated 24-hex `DEVELOPMENT_IDENTITY_USER_ID` when no hosted env markers exist). **No `parent` provider exists yet** | `server/middleware/identityContext.js:17–47`, `server/config/environment.js:19–53` |
| **Authorization & Data Ownership** | `Paper` (shared), `UserPaper`, `Category`, `Reminder` (user-scoped by ObjectId `subjectId`). Controllers enforce ownership queries after authentication | `docs/architecture/current-state.md:36–45` |
| **CSRF Protection** | Central `/api` middleware checks `req.session.csrfToken` vs `X-CSRF-Token` using `timingSafeEqual` (or bypasses Passport check in `development` mode while still requiring session token) | `server/middleware/csrf.js:5–33` |
| **External Rate Limiting** | `externalRateLimit.js` uses an in-memory per-process `Map`, requires `req.session`, and validates a 24-hex ObjectId key from `getResearchSubjectId(req)` | `server/middleware/externalRateLimit.js:10–59` |
| **Handoff Signing (Step 4)** | `classificationHandoff.js` signs with `CLASSIFICATION_HANDOFF_SECRET` when set (falling back to `SESSION_SECRET`) and dual-verifies `[CLASSIFICATION_HANDOFF_SECRET, SESSION_SECRET]` (`TTL_MS = 30m`). Phase C fallback removal deferred | `docs/reports/PAPERS-STEP-4-HANDOFF-SECRET-RESULTS.md:12–15, 60–66` |
| **Health & Error Handling (Step 5)** | `GET /api/health` returns `200`; `GET /api/health/ready` returns `200` only when `connection.readyState === 1` (else `503`); 4-arg central error handler sanitizes errors | `server.js:65–108`, `docs/reports/PAPERS-STEP-5-OPERATIONAL-HARDENING-RESULTS.md:12–21` |
| **CSP & Runbooks (Step 6A)** | Helmet CSP configured in `reportOnly: true` (`script-src 'self'`, inline scripts extracted to `settingsPopover.js`, Tabler Icons pinned to `3.31.0`). Standalone staging/backup runbooks exist | `server.js:25–41`, `docs/reports/PAPERS-STEP-6A-CSP-RUNBOOKS-RESULTS.md:14–49` |
| **Parent Contract Readiness** | Phase 2.4D-R1/2.4E assessment: 11 freeze-ready, 3 conditional, 4 needing operational values (D4, D13, D16, D17), 2 needing infra evidence (D6, D11), 1 deferred (D19); `CONS-004` snapshot schema open | `docs/architecture/parent-identity-assertion-contract-readiness.md:1–66` |

### 2.2 Unavailable Information (Parent Repository Not Local)

Because the CogniShelf Parent repository is not available in `C:\Users\arung\Documents\Papers-Extraction`, the following **cannot be verified** and are **not assumed**:
1. Parent application tech stack, process model, and module-mounting/gateway topology (BFF proxy to separate Papers service vs. in-process Express sub-router).
2. Whether a Parent staging environment, Atlas staging cluster, or staging Google/IdP configuration already exists.
3. Parent's session/cookie/CSRF architecture and how browser requests reach Papers endpoints.
4. Parent's MongoDB database/collection naming, connection-sharing API, or multi-tenant isolation conventions.
5. Parent's issuer/JWKS endpoints, ES256/P-256 KMS signing setup, mTLS/workload-auth mechanism, and emergency revocation transport/storage.
6. Mapping/reconciliation status between Parent canonical UUIDv4 `ownerId` and any legacy MongoDB ObjectIds.

---

## 3. Phase 2 — Deployment Model Comparison

| Dimension | Model A: Standalone Papers Staging | Model B: Parent-Integrated Staging | Model C: Hybrid Transition *(Recommended)* |
|---|---|---|---|
| **Security & Identity Isolation** | Tests standalone Google OAuth + `passport` ObjectId; does **not** test Parent Identity Assertion or UUIDv4 `ownerId` | Tests real Parent BFF + JWT/JWS + Papers module authorization; **blocked today** (contract unfrozen, `parent` provider unimplemented) | Preserves standalone `development` & `passport` offline tests while building Parent-integrated staging against frozen contract |
| **Database Ownership & Data Separation** | Requires new dedicated Atlas `M0` project/cluster (`staging-infrastructure-readiness.md`) | Reuses Parent's staging Atlas cluster with isolated Papers DB/collections | Avoids provisioning a separate standalone Atlas cluster now; reuses Parent staging DB once integration contract is ready |
| **Session Handling** | Standalone `express-session` + `connect-mongo` + `SESSION_SECRET` | Delegated to Parent BFF/session (or module-scoped after CSRF/handoff migration) | Standalone session retained for offline/regression until Parent BFF transport is verified |
| **Operational Complexity** | Medium (separate Render service, Atlas project, OAuth client, CIDR allowlist) | High initially (requires Parent + Papers + JWKS/revocation staging); low long-term | Phased: zero new infra today; Parent staging provisioned once integration prerequisites are met |
| **Cost** | `$0–$7/mo` (Render Free/Starter + Atlas `M0`) | Shared with Parent staging infrastructure (`$0` incremental DB if reusing Parent Atlas staging) | `$0` now; avoids wasted standalone Atlas/OAuth setup |
| **Deployment Complexity** | Simple single-service deploy, but throws away standalone OAuth/DB setup later | High until Parent integration contract is implemented | Controlled two-track transition without breaking existing runnable app |
| **Regression Testing** | Full standalone regression (`643/643` offline + live standalone Step 6B) | Tests integrated flows only; risks breaking standalone dev if transitional code is removed prematurely | Retains `643/643` offline + `development` mode + adds Parent integration contract vectors (`224` vectors) |
| **Rollback** | Roll back Render service / unset `CLASSIFICATION_HANDOFF_SECRET` | Roll back Parent/module deployment together | Independent: standalone Papers remains intact while Parent-integrated staging is validated |
| **Future Maintainability** | Diverges from target Parent-owned ecosystem | Matches target architecture | Best path to target architecture without premature deletion |

### Recommendation Rationale
**Select Model C (Hybrid Transition):**
1. **No unnecessary Atlas cluster:** Since Parent owns database storage and authentication, provisioning a standalone Atlas `M0` cluster and standalone Google OAuth client right now creates disposable infrastructure.
2. **Respects current code reality:** Model B cannot be deployed today without first freezing the Parent Identity Assertion contract, implementing `parent` identity resolution and `ownerId` support in Papers, and verifying the Parent repository's integration surface.
3. **Preserves accepted work:** Steps 1–6A (`643/643` offline tests, `0` prod vulnerabilities) and standalone `development` mode remain intact as a regression safety net.

---

## 4. Phase 3 — Security & Compatibility Assessment

| # | Area | Remain in Papers | Delegate to Parent | Integration-Specific Changes Required |
|---|---|---|---|---|
| 1 | **Parent Identity Assertion Enforcement** | Fail-closed assertion verification, strict JWT/JWS bounds (`L=300`, `S=30`), `aud`/`iss`/`client_id`/workload binding, emergency revocation check | Signing, issuer/JWKS hosting, account-state authority | Implement `parent` provider in `identityContext.js` & `environment.js`; freeze `CONS-004` + D4/D6/D11/D13/D16 |
| 2 | **User Ownership & Cross-User Isolation** | **Must remain in Papers** (`UserPaper`, `Category`, `Reminder` scoped to verified `subjectId`/`ownerId`) | Ecosystem-level `<module>:access` entitlement only | Migrate ownership fields/queries/indexes from 24-hex ObjectId to opaque canonical UUIDv4 `ownerId` (with Decision 17 legacy reconciliation if needed) |
| 3 | **Authentication & Session Boundaries** | Reject unauthenticated/malformed requests (`401`); no fallback to `development` | Google/IdP login, user lifecycle, browser session termination | Define Parent BFF -> Papers request transport; deprecate Passport/`User` routes only after Parent integration is verified |
| 4 | **Database Connection Ownership** | Domain Mongoose schemas (`Paper`, `UserPaper`, `Category`, `Reminder`) and collection-level invariants | Primary `MONGODB_URI` / cluster / backup & PITR operations | Support injected or parent-configured DB connection / isolated Papers DB name within Parent's Atlas cluster |
| 5 | **Session Store Compatibility** | If Papers keeps module sessions temporarily, `connect-mongo` shares Mongoose's `MongoClient` | Browser session store (`sessions` collection) if Parent BFF owns sessions | Decouple `csrf.js`, `externalRateLimit.js`, and `classificationHandoff.js` from `req.session` if Parent owns browser sessions |
| 6 | **Env Vars & Secret Ownership** | `CLASSIFICATION_HANDOFF_SECRET`, `OPENALEX_API_KEY`, `IDENTITY_PROVIDER`, Parent verifier config | `MONGODB_URI` (or DB handle), IdP/OAuth secrets, Parent signing keys, `SESSION_SECRET` | Update `environment.js` for `IDENTITY_PROVIDER=parent` (rejecting standalone Google OAuth vars in `parent` mode) |
| 7 | **Handoff-Token Signing & Verification** | `classificationHandoff.js` HMAC signing & 30m TTL binding | None (module-internal academic search handoff) | Make `CLASSIFICATION_HANDOFF_SECRET` **mandatory** in `parent` mode (no `SESSION_SECRET` fallback); bind to UUIDv4 `ownerId` |
| 8 | **Rate Limiting & Process Scaling** | Per-user OpenAlex/Crossref/DOI limits (`30/min`, `10/min`) | Global/edge rate limiting at Parent gateway | Update `externalRateLimit.js` to accept UUIDv4 `ownerId` (not only 24-hex ObjectId), remove `req.session` hard dependency, and use a shared atomic store if scaled >1 instance |
| 9 | **CSP & Browser Security Behavior** | Helmet security headers & `script-src 'self'` discipline | Top-level origin/BFF CSP headers if Parent serves the unified shell | Reconcile Parent + Papers CSP directives (`img-src`, `style-src`, `font-src`, `connect-src`, `frame-ancestors`) in `reportOnly` before enforcement |
| 10 | **Health & Readiness Checks** | `/api/health` (liveness) & `/api/health/ready` (`readyState === 1`) | Platform orchestrator health routing & Parent aggregate readiness | Expose Papers module readiness to Parent (either HTTP `/api/health/ready` or in-process readiness hook) |

---

## 5. Phase 4 — Revised Parent-Integrated Staging Architecture Proposal

*(Clearly distinguishing **Existing Capabilities** vs. **Proposed Future Work**)*

### 5.1 Architecture Overview
- **Existing Capabilities (Today):** Papers Express app with Helmet (`reportOnly` CSP), CSRF protection, `CLASSIFICATION_HANDOFF_SECRET` dual-verify, `/api/health` + `/api/health/ready`, sanitized central error handler, `identityContext.js` (`passport` / `development`), and `643/643` offline tests.
- **Proposed Future Work (Integration):**
  1. **Parent Staging Environment:** Parent BFF/gateway deployed to staging with Parent-owned MongoDB Atlas staging cluster and Parent-owned IdP/authentication.
  2. **Database Isolation in Parent Atlas:** Either a dedicated logical database (e.g., `cognishelf_papers_staging`) or dedicated collection namespace within Parent's staging Atlas cluster, with least-privilege DB credentials for Papers if running as a separate service.
  3. **Identity & Authorization Boundary:** Parent BFF verifies user browser session + CSRF and sends short-lived ES256 Parent Identity Assertions (`L=300`, `S=30`, `aud=papers`) over private ingress/mTLS to Papers; Papers `identityContext.js` verifies the assertion + revocation state and enforces record-level `ownerId` isolation on every query.
  4. **Deployment & Rollback:** Deploy Parent staging + Papers module together behind feature/route gating; rollback reverts the Parent/Papers staging release while leaving standalone Papers (`development` + `passport` modes) intact.
  5. **Cost & Dependencies:** Incremental staging cost is **\$0** for Atlas/OAuth if Parent staging already has an Atlas cluster and IdP; any compute cost depends on whether Papers runs in-process inside Parent or as a separate private Render/cloud service (`\$0–\$7/mo` on Render Free/Starter, indicative).

### 5.2 Proposed Revisions to Existing Staging Readiness Documentation
*(Not applied in this read-only task; listed for owner decision.)*
- `docs/operations/staging-infrastructure-readiness.md`: Mark standalone Atlas `M0` + standalone Google OAuth provisioning as **deferred/optional** (needed only if the owner still wants a standalone Step 6B smoke test before Parent integration); add a reference to Model C (Hybrid Transition) and `PAPERS-PARENT-INTEGRATED-STAGING-ARCHITECTURE-REVIEW.md`.
- `docs/operations/staging-deployment-smoke-runbook.md`: Keep as the standalone Step 6B runbook; add a separate future Parent-integrated smoke checklist once the integration contract is implemented.
- Accepted security reports (`PAPERS-STEP-4-*`, `PAPERS-STEP-5-*`, `PAPERS-STEP-6A-*`): **Do not rewrite.**
