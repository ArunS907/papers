# CogniShelf Papers — Parent Integration Contract

**Date:** 2026-12-04  
**Status:** Standalone boundaries implemented; **Parent provider integration is a PROPOSED CONTRACT only (not yet implemented)**  
**Companion Storage Contract:** `docs/architecture/papers-storage-adapter-contract.md`  
**Acceptance Checklist:** `docs/architecture/papers-parent-integration-acceptance-checklist.md`

---

## 1. Purpose & Current Boundary

CogniShelf Parent has not yet been implemented. This document defines the **canonical identity**, **trust boundary**, and **module authorization** contracts Papers expects so standalone functionality (`passport` and `development`) remains intact today while Parent integration can be plugged in later without rewriting domain controllers.

---

## 2. Canonical Identity Contract & Identifier Strategy

### 2.1 Implemented Standalone Identifiers (Operational Today)
- **`User._id`, `UserPaper.userId`, `Category.userId`, `Reminder.user`:** Store 24-hex MongoDB `ObjectId` values (`server/models/*.js`).
- **`identityContext.js`:** Accepts only 24-hex `ObjectId` for `passport` (`req.user._id`) and `development` (`DEVELOPMENT_IDENTITY_USER_ID`).
- **`externalRateLimit.js` & `classificationHandoff.js`:** Currently bind to the 24-hex `subjectId` (`req.session` / `getResearchSubjectId(req)`).

### 2.2 Canonical Future Subject Identifier Decision
Evaluated options:
- **Option A — UUIDv4 only:** Matches `docs/architecture/parent-identity-assertion-contract-readiness.md` (Phase 2.4D-R1 JWT profile), but couples Papers to a specific ID generator if Parent evolves.
- **Option B — Opaque, stable, non-empty string with documented format & length limits *(Recommended)*:** An opaque, stable, printable ASCII string (`1..128` chars, no whitespace/control chars), with **lowercase UUIDv4 as the preferred concrete profile** if Parent adopts Phase 2.4D-R1.
- **Option C — MongoDB `ObjectId`:** Rejected for Parent integration because it leaks internal database primary-key structure/timestamps and couples Papers to Parent's MongoDB `_id` lifecycle.

**Recommendation & Implementation Alignment:**
- **Contract:** Adopt **Option B** (opaque, stable, non-empty ASCII string, `1..128` chars, lowercase UUIDv4 preferred).
- **Current Code Note:** `server/services/authorization/moduleAuthorization.js` (`normalizeOwnerIdentifier`, `buildOwnershipQuery`) currently accepts 24-hex `ObjectId` and canonical lowercase UUIDv4 (`UUID_V4_RE`). If the future Parent uses a non-UUIDv4 opaque string format, those two regex/validator helpers must be updated during the Parent integration phase.
- **Indexing, Collisions & Migration Implications (Deferred):**
  - String `ownerId` fields require dedicated single/compound indexes (`{ ownerId: 1, paperId: 1 }`, `{ ownerId: 1, name: 1 }`, `{ ownerId: 1, completedAt: 1, scheduledFor: 1 }`).
  - Standalone `ObjectId` and Parent `ownerId` must **never** be mixed in queries without an explicit adapter; existing `User` records link to Parent identities only via owner-approved reconciliation governance (Decision 17), never by unverified email matching.
  - **No schema or data migration is authorized or performed here.**

---

## 3. Identity Trust Boundary (Four Non-Interchangeable Layers)

These four layers are strictly separate and **must never be treated as interchangeable**:

1. **Cryptographic Assertion Verification *(Proposed — Not Yet Implemented)*:**
   - Future Parent assertion verifier validates ES256/P-256 compact JWT/JWS (`typ=at+jwt`), exact HTTPS `iss`, `aud: 'papers'`, `sub`, `client_id` + mTLS/workload binding, `jti`, `iat` (`S=30s`), `exp` (`L=300s`), JWKS `kid` + permanent tombstones, and emergency revocation state.
   - **Only** cryptographic assertion verification (or Passport session deserialization / server-only `development` config) may establish `verified: true`.
   - Arbitrary request headers (`X-User-Id`, `X-Forwarded-User`, query/body fields) can **never** establish identity or `verified: true`.
2. **Trusted Identity-Context Construction (`server/middleware/identityContext.js`):**
   - Stores a frozen, non-enumerable `Symbol('papers.identityContext')` object on `req`.
   - `createIdentityResolver({ identityProvider: 'parent' })` and `validateEnvironment({ IDENTITY_PROVIDER: 'parent' })` **fail closed** until Layer 1 exists.
3. **Papers Module Authorization (`server/services/authorization/moduleAuthorization.js` — `evaluateModuleAccess`):**
   - For `parent` contexts, strictly requires: `identity.verified === true` (boolean), non-empty `issuer`, `accountStatus === 'active'`, `'papers:access'` in `entitlements`, finite `issuedAt`, and finite `expiresAt > Date.now()`.
   - For `passport` / `development`, rejects any non-boolean `verified` other than `undefined` (`verified !== undefined && verified !== true`).
4. **Record-Level Ownership Authorization (`assertRecordOwnership` / `buildOwnershipQuery` + Controllers):**
   - Scopes every `UserPaper`, `Category`, and `Reminder` read, write, update, and delete to the verified `subjectId` (`ownerId`).

---

## 4. Module Authorization Contract

| Concept | Authority | Meaning & Enforcement |
|---|---|---|
| **1. Parent Authentication** | CogniShelf Parent | Proves user identity (`sub`, `iss`, `verified: true`). **Never** grants access to any Papers record by itself. |
| **2. `papers:access` Entitlement** | CogniShelf Parent | Grants module entry only; missing entitlement fails closed (`403`). |
| **3. Active Account Status** | CogniShelf Parent | `accountStatus === 'active'` required; suspended/disabled/deleted accounts fail closed (`401`/`403`). |
| **4. Papers Record Ownership** | **Papers** | Per-record ownership (`UserPaper.userId`, `Category.userId`, `Reminder.user`, or future `ownerId`). |
| **5. Papers Admin Permissions** | **Papers (None Today)** | Papers has no admin bypass. **Parent administrative users receive zero cross-user record privileges.** |

**Expected Failure Behavior (Fail-Closed):**
- **Missing / malformed / expired / revoked identity:** `401` (or `403` for invalid entitlement/revoked assertion); never falls back to `development` or `passport`.
- **Inactive account / missing `papers:access`:** Denied before any controller query executes.
- **Invalid ownership / cross-user reference (e.g., creating a `Reminder` for another user's `UserPaper`):** Denied (`404`/`403`); never reveals whether the other user's record exists.
- **Bulk operations (e.g., `Category` rename `UserPaper.updateMany`, `removeLibraryPaper` cascade delete):** Must always include the verified `subjectId` (`ownerId`) in the filter.
