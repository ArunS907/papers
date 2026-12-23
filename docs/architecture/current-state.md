# Current architecture

This document separates the code that exists today from the approved target architecture. Target statements are plans, not implemented capabilities.

## Current implementation

Papers is a single Node.js/Express application serving both JSON APIs and a static HTML/CSS/vanilla JavaScript frontend. Startup loads `.env`, validates required configuration, connects Mongoose to MongoDB, initializes the MongoDB-backed session store, installs middleware and routes, and then listens on the configured port.

```mermaid
flowchart LR
    B[Browser: static HTML/CSS/JS] -->|same-origin HTTP| E[Express application]
    E --> A{Configured identity provider}
    A --> P[Passport + Google OAuth]
    A --> L[Local development identity]
    E --> S[Express session + CSRF]
    P --> U[(User)]
    S --> M[(MongoDB sessions)]
    E --> R[Paper/category/reminder routes]
    R --> D[(Paper, UserPaper, Category, Reminder)]
    R --> O[OpenAlex]
    R --> C[Crossref]
```

### Request flow

1. Express parses JSON and URL-encoded bodies.
2. `express-session` restores a session from MongoDB.
3. In Passport mode, Passport restores the local `User` into `req.user`. Development mode does not authenticate a Passport account.
4. Identity middleware derives a frozen `{ provider, subjectId }` context from either the authenticated Passport user or validated server-only development configuration. The private request context cannot be selected or overridden through client input.
5. Central `/api` CSRF middleware permits safe methods and requires authenticated, session-bound tokens for unsafe methods.
6. Paper, category, and reminder routers require provider-appropriate research access and a valid research identity context.
7. Controllers scope database operations with the context's current ObjectId `subjectId` and return user-safe response objects.

The static frontend calls relative same-origin `/api` endpoints. It reads current authentication state from `/api/auth/me` and obtains a CSRF token from `/api/auth/csrf-token` before mutations.

### Research data ownership

- `Paper` is shared academic metadata such as title, authors, DOI, abstract, source, citation data, and optional OpenAlex classification.
- `UserPaper` links one user to one `Paper` and owns personal reading status, category, tags, dates, notes, and the currently undefined `pdfReference` field.
- `Category` stores a user-scoped category name and icon.
- `Reminder` is user-owned and refers to a `UserPaper`.
- `User` currently stores Google identity/profile fields and supplies the MongoDB ObjectId used by ownership queries.

Papers controllers enforce research authorization after authentication. A paper-library entry, category, or reminder is not authorized merely because the request has an authenticated user; its query must also match the normalized identity context's subject ID.

### Identity context — implemented in Phase 2.2

`server/middleware/identityContext.js` is the boundary between provider authentication/configuration and research-domain authorization. In Passport mode it executes after `passport.session()` and accepts only authenticated `req.user._id`. In development mode it accepts only the already validated server configuration. Missing or malformed identities do not produce a context, and protected research routers fail with the existing 401 response.

The current `subjectId` remains a MongoDB ObjectId. No schema, index, ownership migration, or fallback identity was introduced. Profile and account endpoints still require Passport because they remain part of the transitional Passport/User implementation.

### Development identity — implemented in Phase 2.3

`IDENTITY_PROVIDER` explicitly selects `passport` or `development`; no mode is inferred and there is no fallback. Development mode requires `NODE_ENV=development` or `test`, a valid `DEVELOPMENT_IDENTITY_USER_ID`, and absence of every enforced hosted/deployment marker. The configured value is converted once to a Mongoose ObjectId and reused as the immutable request subject.

Development identity grants research-route access only. It is not account authentication: profile and logout remain protected by Passport, while `/api/auth/me` returns a minimal frontend-compatibility response without exposing the configured ObjectId. CSRF remains session-bound and mandatory for unsafe research requests. The provider creates neither a `User` document nor research records; current research operations do not require a corresponding User document.

### Authentication and sessions

In Passport mode, Google OAuth remains the authentication authority. The strategy finds or creates a local `User` by `googleId`, serializes its ObjectId into an Express session, and reloads it on later requests. Development mode is trusted local configuration rather than authentication and never falls back from a failed Passport flow.

Sessions use `connect-mongo`, the existing Mongoose client/database, a `sessions` collection, native TTL removal, and a seven-day cookie lifetime. Cookies are HTTP-only, SameSite Lax, and secure when `NODE_ENV=production`.

This local User/account flow is transitional. It must not be interpreted as the permanent CogniShelf identity authority.

### CSRF protection

All unsafe methods beneath `/api` require authentication and a 64-character session token supplied only in the `X-CSRF-Token` header. The server compares the header and stored session value with a timing-safe comparison. Token responses disable caching.

CSRF protection remains an architectural responsibility after Parent integration. Its eventual implementation depends on the selected authentication/session transport.

### External providers

- OpenAlex supplies discovery results and academic classification. An API key is optional. Requests have an eight-second deadline, redirect rejection, bounded result counts, and a 2 MiB decoded-response ceiling.
- Crossref verifies DOI metadata. It does not require an application API key. Requests have an eight-second deadline, redirect rejection, and a 1 MiB decoded-response ceiling.
- Per-user provider rate limits are held in process memory. They reset per process and are not global across multiple instances.

Search classification handoffs support `CLASSIFICATION_HANDOFF_SECRET` with transitional dual-verification fallback to `SESSION_SECRET` (Step 4). Step 4 Phase C fallback retirement remains deferred until separately authorized.

### Operational hardening and CSP status (Steps 5–6A)

- `GET /api/health` is an unconditional `200` liveness endpoint; `GET /api/health/ready` returns `200` when `connection.readyState === 1` and `503` otherwise (Step 5).
- A central four-argument Express error handler sanitizes API errors without leaking stack traces or secrets (Step 5).
- Helmet configures `Content-Security-Policy-Report-Only` (`reportOnly: true`) with inline scripts extracted to `public/js/utils/settingsPopover.js` and `@tabler/icons-webfont@3.31.0` pinned (Step 6A). CSP enforcement remains deferred.

### Environment dependencies

Startup always requires `MONGODB_URI`, `SESSION_SECRET`, and `IDENTITY_PROVIDER`. Passport mode additionally requires `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Development mode instead requires `DEVELOPMENT_IDENTITY_USER_ID` and an exact local/test `NODE_ENV`. `OPENALEX_API_KEY` is optional and `PORT` defaults to 3000.

Development identity is rejected when any of these keys is present: `RENDER`, `VERCEL`, `VERCEL_ENV`, `NETLIFY`, `DEPLOY_PRIME_URL`, `AWS_LAMBDA_FUNCTION_NAME`, `AWS_EXECUTION_ENV`, `K_SERVICE`, `DYNO`, `RAILWAY_ENVIRONMENT`, `FLY_APP_NAME`, or `WEBSITE_INSTANCE_ID`.

No standalone Papers production deployment has been verified. Existing Render/Vercel documents describe inherited deployment configuration and planning rather than an approved final deployment. Under the selected **Model C — Hybrid Transition** architecture, **standalone MongoDB Atlas and Render staging provisioning are deferred** unless independently justified later.

### Manual maintenance boundary

`scripts/backfillAcademicClassification.js` is an explicit database maintenance command. Its default dry-run still connects and reads data; `--apply` writes classifications. It is not invoked by package installation, application startup, testing, build, or deployment and must remain manually authorized.

## Transitional components

- Google OAuth and Passport.
- Google-specific fields and profile/account behavior in `User`.
- MongoDB ObjectId ownership supplied by the normalized Passport or development identity context.
- MongoDB-backed application sessions and their CSRF state.
- `/api/auth/me`, profile editing, login, and logout flows.
- `SESSION_SECRET` serving both session and classification-handoff responsibilities.
- CogniShelf product references and inherited deployment documentation.

These components remain necessary for the current runnable application. Removing them before replacement would break authentication, ownership, sessions, CSRF, and frontend navigation.

## Selected integration architecture — Model C (Hybrid Transition)

**CogniShelf Parent has not yet been implemented.** The selected architecture is **Model C — Hybrid Transition**:

- Standalone Papers development (`IDENTITY_PROVIDER=development`, `passport`) and regression testing (`646/646` offline tests, `0` production `npm audit` vulnerabilities) remain fully supported.
- Parent-owned authentication and database storage are the intended future integration model (`docs/reports/PAPERS-PARENT-INTEGRATED-STAGING-ARCHITECTURE-REVIEW.md`).
- **Standalone Atlas and Render staging provisioning are deferred** unless independently justified later.

```mermaid
flowchart LR
    P[CogniShelf Parent - not yet implemented] -->|verified ES256 assertion| I[Papers identity & module auth boundary]
    X[Standalone passport / development] -->|currently operational| I
    I --> Z[Canonical opaque ownerId]
    Z --> Q[Papers research authorization]
    Q --> DB[(Parent-injected or standalone DB)]
```

### Finalized integration contracts & implemented boundaries

- **Identity & Module Authorization Contract (`docs/architecture/papers-parent-integration-contract.md`):**
  - `server/middleware/identityContext.js` exports `IDENTITY_CONTRACT` and **fails closed** if `identityProvider === 'parent'` (`Parent identity provider adapter is not implemented; fail-closed`); `server/config/environment.js` rejects `IDENTITY_PROVIDER=parent` as an operational env mode.
  - `server/services/authorization/moduleAuthorization.js` enforces fail-closed `evaluateModuleAccess()` (`verified === true`, non-empty `issuer`, `accountStatus === 'active'`, `'papers:access'`, finite `issuedAt`, unexpired `expiresAt` for future `parent` contexts) plus `assertRecordOwnership()` and `buildOwnershipQuery()`.
  - `moduleAuthorization.js` currently supports 24-hex `ObjectId` and canonical lowercase `UUIDv4`; adopting a non-UUIDv4 format under the broader opaque string contract (`1..128` printable ASCII chars) requires future implementation compatibility work.
- **Storage Adapter Contract (`docs/architecture/papers-storage-adapter-contract.md`):**
  - `server/config/storageAdapter.js` separates connection ownership (`'standalone'` vs `'parent-injected'`), logical `dbName`, readiness, `ensureIndexes()`, and `getSessionOptions()` without opening a second pool in `parent-injected` mode.
  - **Current limitation:** `parent-injected` connection support is **not yet wired into `server.js` startup**, and real Mongoose `useDb()` / `connect-mongo` session-store integration testing remains pending.
- **Acceptance Checklist:** `docs/architecture/papers-parent-integration-acceptance-checklist.md`.

### CogniShelf Parent responsibility (future)

- Authentication, account lifecycle/status, ecosystem entitlement (`papers:access`), and verified ES256/P-256 identity assertions.
- Primary MongoDB Atlas cluster, connection lifecycle/shutdown, backup/PITR, and network allowlisting.

### Papers responsibility (preserved)

- Paper, UserPaper, Category, and Reminder domain behavior, validation, and provider integrations.
- Fail-closed identity verification, module authorization, and **record-level ownership enforcement** (`Parent` authentication never grants ownership of Papers records).

### Ownership transition

The canonical future owner representation is an opaque, stable, non-empty ASCII string `ownerId` (`1..128` chars, lowercase UUIDv4 preferred). Current persisted fields are ObjectIds, so implementation requires a coordinated schema, query, index, validation, compatibility, and Decision 17 reconciliation strategy. No production or staging data migration is authorized.

### Account boundary

Papers is not intended to add standalone registration, login, or account-management functionality. Google-specific fields and local account dependencies can be removed only after Parent identity, ownership compatibility, and all dependent tests are complete.

## Integration roadmap

1. Continue standalone Papers development and regression testing.
2. Preserve the finalized parent integration contracts.
3. When Parent development begins, establish its identity and storage implementation.
4. Freeze the concrete assertion and subject identifier profile.
5. Implement and test the Papers parent identity adapter.
6. Integrate parent-owned storage using a verified Mongoose connection strategy (`useDb()` / isolated DB).
7. Validate session, CSRF, rate limiting, and record ownership.
8. Run parent-integrated security and cross-user isolation tests.
9. Only then consider live staging verification and deferred security enforcement work.

## Unresolved decisions (deferred)

- `CONS-004` snapshot schema and envelope profile.
- Operational identity assertion values (Decisions 4, 6, 11, 13, 16).
- Decision 17 legacy identifier reconciliation governance.
- Future `ObjectId`-to-`ownerId` schema/data migration.
- Step 4 Phase C (`SESSION_SECRET` verification fallback retirement).
- CSP enforcement and Step 6B live staging verification (with standalone Atlas and Render staging provisioning deferred unless independently justified later).
- Formal Node.js/npm support range, shared atomic rate-limit store for multi-instance scaling, and long-term disposition of `pdfReference`.

## Gate 4 Phase 4.1 — Child-Side Parent Integration (`feat/gate4-phase41-parent-integration`, 2026-12-23)

Implemented against published Parent baseline `baf13d68a21bd12377a372e5b4e2d7a315249c6f` (standalone `passport` and `development` modes preserved unchanged; no schema or data migration executed):

- **Parent assertion verifier (`server/services/identity/parentAssertionVerifier.js`):** Implements `AMD-2.18-02` ES256 verification (`at+jwt` → `papers-api` `<= 300s`; `cognishelf-claim-auth+jwt` → `cognishelf-supervisor` `<= 60s` `oca_<uuidv4>`; `cognishelf-op-auth+jwt` → `papers-write-authority` `<= 60s` `opa_<uuidv4>`), `30s` clock skew, `nbf` bounds, fatal strict UTF-8 & BOM rejection, duplicate-key JSON rejection, permanent revocation tombstones / fail-closed `503` unready state, RFC 8785 JCS `canonicalRequestHash` constant-time verification, and Contract `§5.1–§5.2` / `§7.1` lookup-context header validation.
- **Identity & auth middleware (`server/middleware/identityContext.js`, `server/middleware/authMiddleware.js`):** Wires `IDENTITY_PROVIDER=parent` to `createParentIdentityResolver()`, strips untrusted ambient identity headers (`x-user-id`, `x-owner-id`, `x-identity-provider`, `x-forwarded-user`, `x-authenticated-user`, `x-parent-sub`), never falls back to browser/Passport sessions, freezes verified identity context, and fails closed with `401` (or `503` on revocation/JWKS unavailability) before any storage operation.
- **Storage adapter (`server/config/storageAdapter.js`):** Hard-blocks `parent-injected` database connection mode when `IDENTITY_PROVIDER=parent` (`AMD-2.18-02 §1`).
- **Environment & startup (`server/config/environment.js`, `server.js`):** `IDENTITY_PROVIDER=parent` requires `PARENT_ISSUER_URL`, `PARENT_GATEWAY_CLIENT_ID`, and valid `PARENT_JWKS_JSON`, forbids `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`/`DEVELOPMENT_IDENTITY_USER_ID`, preserves exact standalone return shape for `passport`/`development`, and skips `express-session`/Passport mounting in `parent` mode.
- **Independent verification & remediation (2026-12-23):** Hardened `parseStrictJson` (control chars, `__proto__`/`constructor`/`prototype`, truncated escapes, finite numbers), aligned `canonicalizeJcs` with Parent `src/identity/jcs.js`, validated JWK `x`/`y` and wrapped `createPublicKey` as `503 INVALID_JWKS`, guarded `passport` require and `req.isAuthenticated()` in `server/routes/authRoutes.js` for `parent` mode, and validated `PARENT_ISSUER_URL` as an `http:`/`https:` URL in `server/config/environment.js`. Note: `validateLookupContextHeaders()` is implemented as a standalone validator pending the Phase 4.2/4.5 `/api/parent/v1/papers` facade and `operation_logs`.
- **Validation (Linux x64, Node.js `v22.23.5`):** `node --test tests/*.test.js` → **`689/689` passed (`0` failed, `0` skipped)**; `npm audit --omit=dev` → **`0` vulnerabilities**. *(All Phase 4.1 tests are local/simulated cryptographic and middleware tests; no live MongoDB replica set, Windows Named Pipe IPC, or live Parent-to-Papers HTTP run was performed.)*
- **Rollback:** Revert branch `feat/gate4-phase41-parent-integration` (standalone `IDENTITY_PROVIDER=passport` / `development` remains unchanged; zero DB migrations).
- **Remaining prerequisites:** `/api/parent/v1/papers` facade & 9-site `{ session }` transactions, `owner_mappings` & `operation_logs`, Windows Named Pipe Write Authority & Supervisor, MongoDB replica set (`OD-1`–`OD-3`), and live Parent-to-Papers integration testing.

## Gate 4 Phase 4.2 — D24 14-Collection Manifest, Custom RBAC & Disposable Replica-Set Verification (`feat/gate4-phase42-d24-integration`, 2026-12-23)

Branched from published Phase 4.1 HEAD `450992a8c80a8079de61647f6c5e9373e9738907` (standalone modes unchanged; no production database touched; zero new npm dependencies):

- **D24 manifest & preflight evaluator (`server/services/d24/d24Manifest.js`):** Byte-for-byte parity with Parent `src/integrations/d24Manifest.js` (`D24_TX_OPTIONS`, 14 unsharded `D24_COLLECTIONS`, mandatory unique/partial indexes, optional `audit_checkpoint_outbox` `{ status: 1, checkpointOrdinal: 1 }` index, 6 `D24_ROLE_NAMES`), `buildCustomRoleDefinitions(dbName)`, `normalizeRoleGrantsFromRolesInfo()` (hardened to preserve any unexpected non-DDL or collection-level privilege on `papers_ddl_admin` even when `includeDdlAdmin: false`), and fail-closed `evaluateD24Preflight()`.
- **Idempotent provisioner & read-only verifier (`server/services/d24/d24Provisioner.js`):** Provisions all 14 unsharded collections, exact unique/partial indexes, singleton documents (`audit_checkpoint`, `admission_gate`, `fence`), and 6 custom MongoDB roles (`papers_ctrl_epoch`, `papers_wa_runtime`, `offline_od2`, `checkpoint_publisher`, `offline_key_tool`, `papers_ddl_admin`), and runs read-only `verifyD24Database()` (`hello`, `config.collections`, `listIndexes()`, `rolesInfo`, aborted majority transaction probe).
- **Unit & live MongoDB 7.0.50 replica-set tests (`tests/gate4-phase42-d24-mongo.test.js`):** Verified idempotent double-provisioning, live `200 D24_PREFLIGHT_OK`, live negative RBAC (`Unauthorized` code `13`) across all 5 runtime/offline roles, majority transaction commit/abort rollback under `D24_TX_OPTIONS`, duplicate `idempotencyKey` `E11000`, and fail-closed `503` on missing mandatory index or forbidden TTL index.
- **Validation (Linux x64, Node.js `v22.23.5`, disposable Docker `mongo:7` `7.0.50` auth-enabled replica set `rs0`):** `GATE4_MONGO_URI=... node --test tests/*.test.js` → **`691/691` passed (`0` failed, `0` skipped)**; `npm audit --omit=dev` → **`0` vulnerabilities**.
- **Rollback:** Revert branch `feat/gate4-phase42-d24-integration` and drop isolated synthetic test database only.
- **High-severity RBAC remediation (2026-12-23, awaiting fresh independent verification):** Remediated **H-1** (`normalizeRoleGrantsFromRolesInfo()` checks non-empty `doc.roles` and both `doc.privileges`/`doc.inheritedPrivileges`, deduplicating only MongoDB's exact mirror entries), **H-2** (cross-DB, empty-db, cluster-wide, wildcard, and malformed resources are preserved rather than skipped across all 6 roles), and **H-3** (exact `papers_wa_runtime` `RUNTIME_DOMAIN_ACTIONS` allowlist, wildcard/unknown/extra/missing/duplicate rejection). Re-validated on fresh disposable auth-enabled Docker MongoDB `7.0.50` replica set `rs0`: `node --test tests/*.test.js` → **`692/692` passed (`0` failed, `0` skipped)**; `npm audit --omit=dev` → **`0` vulnerabilities**.

## Gate 4 Phase 4.3 — D23 Atomic `omac_` Consumption & Mapping Lifecycle (`feat/gate4-phase42-d24-integration`, 2026-12-23)

- **Published Phase 4.2 baseline:** `75fd383a6c5fe4daa05bedccb5e4304376bee296` published on `origin/feat/gate4-phase42-d24-integration` (independently verified prior to push).
- **Added (`server/services/d24/od2Consumption.js`):** Offline operator transaction helper (no HTTP endpoints) executing D23 atomic single-use `omac_` consumption, `owner_mappings`, `owner_mapping_events` (`previousEventDigest` chain), and `owner_mapping_tx_fence` updates under `D24_TX_OPTIONS` for `created`, `revoked` (terminal), and `recovered` (strictly new `mappingId` + two distinct approvals).
- **Tests (`tests/gate4-phase43-od2-mongo.test.js`):** Live disposable auth-enabled Docker MongoDB `7.0.50` replica-set `rs0` suite proving concurrent approval race (`1` success, `1` `E11000`, zero partial rows), creation-approval reuse rejection on `revoked`, `mappingId` reuse rejection on `recovered`, distinct origin/action enforcement, and chained `eventDigest` verification.
- **Validation (Linux x64, Node.js `v22.23.5`):** `GATE4_MONGO_URI=... node --test tests/*.test.js` → **`693/693` passed (`0` failed, `0` skipped)**; `npm audit --omit=dev` → **`0` vulnerabilities**. *(Local commit only — not pushed; awaiting separate independent review.)*
- **Consolidated security remediation (2026-12-23, awaiting fresh independent verification):** Remediated **H-1** (independent child-side exact 15-field D22 `approvalPayload` validation, non-circular digest recomputation, dual-approver `v1` / policy-gated `v1-single-person-exception`, owner/mapping/prior-mapping binding checks, and `matchedCount === 1 && modifiedCount === 1` on revocation / `matchedCount === 1` on fence), **M-2** (in-transaction `verifyPriorEventChain()` recomputing stored `eventDigest` and verifying `resultingMappingRecordDigest`), and **M-3** (strict `omac_<uuidv4>` grammar and owner-pair continuity on recovery). Re-validated on fresh disposable auth-enabled Docker MongoDB `7.0.50` replica set `rs0`: `GATE4_MONGO_URI=... node --test tests/*.test.js` → **`694/694` passed (`0` failed, `0` skipped)**; `npm audit --omit=dev` → **`0` vulnerabilities**.




