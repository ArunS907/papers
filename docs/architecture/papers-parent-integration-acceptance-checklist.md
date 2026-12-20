# CogniShelf Papers — Parent Integration Acceptance Checklist

**Date:** 2026-12-20  
**Status:** Standalone release candidate verified offline (`671/671` tests, `13/13` headless Chrome E2E) — **Parent mode remains fail-closed and must NOT be enabled until all items below are satisfied**  
**Reference Contracts:**
- `docs/architecture/papers-parent-integration-contract.md`
- `docs/architecture/papers-storage-adapter-contract.md`
- `docs/architecture/parent-identity-assertion-contract-readiness.md`

---

## Legend
- **Defined and implemented in Papers:** Code/tests already exist in this repository.
- **Contractually defined, awaiting Parent:** Contract is specified; implementation depends on future CogniShelf Parent and/or authorized Papers integration work.
- **Deferred pending owner decision:** Requires explicit owner authorization or operational value selection before implementation.

---

## Integration Acceptance Checklist

| # | Area | Acceptance Criterion | Current Status |
|---|---|---|---|
| 1 | **Identity Assertion Issuance & Verification** | Parent issues compact ES256/P-256 JWT/JWS (`typ=at+jwt`, `iss`, `aud: 'papers'`, `sub`, `client_id`, `jti`, `iat` `S=30s`, `exp` `L=300s`); Papers verifies cryptographically and sets `verified: true` only after verification | **Contractually defined, awaiting Parent** |
| 2 | **Key Rotation & Revocation** | Parent hosts separate JWKS endpoint (`<=15m` refresh, `<=24h` stale cap); permanent `kid` tombstones and emergency revocation state enforced fail-closed | **Contractually defined, awaiting Parent** *(D4, D11, D12, D13, CONS-004)* |
| 3 | **Trusted Ingress / In-Process Boundary** | Private ingress + ordinary mTLS / `WORKLOAD_AUTH` or documented trusted in-process BFF boundary; arbitrary headers never trusted | **Contractually defined, awaiting Parent** *(D1, D6, D14)* |
| 4 | **Canonical Subject Identifier** | Opaque, stable ASCII string (`1..128` chars, lowercase UUIDv4 preferred); fail-closed validation and zero mixing with standalone `ObjectId` | **Defined and implemented in Papers** *(UUIDv4 + ObjectId in `moduleAuthorization.js`)*; **Deferred pending owner decision** *(schema migration & Decision 17 reconciliation)* |
| 5 | **Entitlement & Account Lifecycle** | `evaluateModuleAccess()` enforces `accountStatus === 'active'` and `'papers:access'` entitlement; no Parent admin bypass; legacy record retention/propagation policy defined | **Defined and implemented in Papers** *(in `moduleAuthorization.js`, pending controller wiring)*; **Deferred pending owner decision** *(D16 lifecycle timings)* |
| 6 | **Database Ownership & Isolation** | Parent owns primary `MONGODB_URI` / `Connection` + shutdown; Papers uses isolated logical DB (`connection.useDb(...)` or isolated URI) via `storageAdapter.js` without opening a second pool; real Mongoose + `MongoStore` integration test passes | **Defined and implemented in Papers** *(adapter boundary in `storageAdapter.js`)*; **Contractually defined, awaiting Parent** *(real Mongoose `useDb` wiring & integration test)* |
| 7 | **Session & CSRF Ownership** | Clear boundary between Parent BFF browser sessions/CSRF and Papers `/api` CSRF (`csrf.js`); no broken `req.session` assumptions | **Defined and implemented in Papers** *(standalone `session.js` + `csrf.js`)*; **Contractually defined, awaiting Parent** |
| 8 | **Rate-Limit Storage** | `externalRateLimit.js` updated to accept canonical `ownerId` (not 24-hex ObjectId only), decouple from `req.session` if needed, and use a shared atomic store if scaled >1 instance | **Contractually defined, awaiting Parent** |
| 9 | **Handoff-Token Signing** | `CLASSIFICATION_HANDOFF_SECRET` mandatory in `parent` mode (`SESSION_SECRET` fallback retired under Phase C only when authorized) and bound to canonical `ownerId` | **Defined and implemented in Papers** *(Step 4 dual-verify)*; **Deferred pending owner decision** *(Phase C fallback retirement)* |
| 10 | **Health / Readiness Integration** | `/api/health` (`200` liveness) and `/api/health/ready` (`readyState === 1` -> `200`, else `503`) integrated with Parent/orchestrator | **Defined and implemented in Papers** *(Step 5 `server.js` + `storageAdapter.getReadinessStatus()`)*; **Contractually defined, awaiting Parent** |
| 11 | **Browser Security & CSP** | Helmet headers & CSP directives reconciled between Parent shell and Papers (`reportOnly: true` audited live before enforcement) | **Defined and implemented in Papers** *(Step 6A `reportOnly: true`)*; **Deferred pending owner decision** *(CSP enforcement)* |
| 12 | **Integration & Cross-User Isolation Tests** | All 224 Parent Identity Assertion vectors + cross-user `UserPaper`/`Category`/`Reminder` isolation + `storageAdapter` real Mongoose test pass in staging | **Contractually defined, awaiting Parent** *(standalone unit/mocked isolation tests pass: `671/671` incl. `metadata-overrides` and `reminders/reopen`)* |

---

## Standalone Release Note (2026-12-20)
Standalone Papers now includes Option C `UserPaper.metadataOverrides` (`PATCH`/`DELETE /api/papers/:id/metadata-overrides`), opt-in server-side library pagination (`GET /api/papers?page=&limit=`), OpenAlex search pagination headers, reminder history/reopen/overdue note edits (`PATCH /api/reminders/:id/reopen`), `dateRead` clearing on leaving `completed`, and standardized `401` handling — all strictly owner-scoped via `getResearchSubjectId(req)` and protected by central `/api` CSRF middleware. See `docs/reports/PAPERS-FINAL-PARENT-INTEGRATION-READINESS.md` for full source integrity hashes and external gates.
