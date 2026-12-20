# CogniShelf Papers — Independent Release Candidate Audit

**Date:** 2026-12-20  
**Workspace:** `C:\Users\arung\Documents\Papers-Extraction`  
**Role:** Independent read-only security, functional, architecture, test-quality, UX/a11y, dependency, and integrity auditor  
**Mode:** Strict READ-ONLY (no code, test, config, dependency, report, or Git mutations; only this new report was created)

---

## 1. Executive Verdict

**Verdict: B. Acceptable after specific remediation** *(for standalone release acceptance)*

**Standalone release vs. Parent integration:**
- **Standalone release:** Fundamentally sound architecture with **0 Critical** and **0 High** defects, **671 / 671** offline tests passing, and **0 production dependency vulnerabilities**. However, **6 Medium** functional/validation/consistency defects (plus **9 Low** items, notably `server.js` `imgSrc` missing `https://*.googleusercontent.com` and the mocked E2E script masking it) should be fixed in one focused remediation pass before formal release acceptance. External live verification gates (Node `22.x`, live MongoDB Atlas, live Google OAuth + two-account isolation, Step 6B CSP audit) remain outstanding.
- **Parent integration readiness:** **NOT YET READY** (by design). CogniShelf Parent does not yet exist, `IDENTITY_PROVIDER=parent` correctly fails closed, `moduleAuthorization.js` is not yet wired into controllers, `externalRateLimit.js` still enforces 24-hex ObjectId keys, and `storageAdapter.js` `Object.create(conn)` behavior is unverified against a real Mongoose 9 `Connection`.

### Finding Counts
| Severity | Count | Blocks Standalone Release? | Blocks Parent Integration? |
|---|---:|---|---|
| **Critical** | **0** | — | — |
| **High** | **0** | — | — |
| **Medium** | **6** | Yes (remediate M-1..M-6 in one pass) | M-3, M-5 also relevant |
| **Low** | **9** | Recommended (esp. L-1 before Step 6B) | L-9 minor |
| **Informational** | **5** | No (document/track) | I-1, I-2, I-3 apply |

---

## 2. Audit Methodology & Scope Inspected

All claims from the implementation reports were independently verified directly against disk source files, tests, and read-only CLI executions:

- **Server / Config / Middleware:** `server.js`, `server/config/environment.js`, `server/config/session.js`, `server/config/db.js`, `server/config/passport.js`, `server/config/storageAdapter.js`, `server/middleware/identityContext.js`, `server/middleware/authMiddleware.js`, `server/middleware/csrf.js`, `server/middleware/externalRateLimit.js`.
- **Models / Routes / Controllers / Services:** `Paper.js`, `UserPaper.js`, `Category.js`, `Reminder.js`; `authRoutes.js`, `paperRoutes.js`, `categoryRoutes.js`, `reminderRoutes.js`; `paperController.js`, `categoryController.js`, `reminderController.js`, `paperVerificationController.js`, `profileController.js`; `moduleAuthorization.js`, `classificationHandoff.js`, `openAlexService.js`, `crossrefService.js`, `academicSearchService.js`, `paperIdentity.js`, `boundedJson.js`, `reminderCleanup.js`.
- **Frontend:** `public/js/utils/api.js`, `public/js/utils/reminders.js`, `public/js/pages/paperDetails.js`, `public/js/pages/library.js`, `public/js/pages/dashboard.js` (plus pattern scan across all `public/js/**/*.js`).
- **Tests:** `tests/release-readiness-features.test.js`, `tests/operational-hardening.test.js`, `tests/security-headers-cors.test.js`, `tests/handoff-secret-separation.test.js`, `tests/parent-integration-readiness.test.js`, `tests/paper-edit-policy.test.js`, and independent execution of `node --test tests/*.test.js`.
- **Runtime / Dependencies / Git:** `package.json`, `node_modules/*/package.json` engine fields, `npm ls`, `npm audit --omit=dev`, `npm audit`, `git status --short`, `git diff`, `.env*` scan, and SHA-256 spot verification of 8 core files.

---

## 3. Verified Claims & Strengths

1. **Test suite claim verified:** `node --test tests/*.test.js` independently returned **671 / 671 pass** (`0` fail, `0` cancelled, `0` skipped, `3989.26ms`).
2. **Production dependency audit verified:** `npm audit --omit=dev` independently returned **`found 0 vulnerabilities`**. Installed tree: `mongoose@9.13.6`, `connect-mongo@6.0.0`, single deduped `mongodb@7.9.1`.
3. **Full audit verified:** `npm audit` returned **`3 moderate`** dev-only advisories (`minimatch` via `nodemon`, and `semver`).
4. **Canonical `Paper` isolation verified:** Neither `PUT /api/papers/:id`, `PATCH /api/papers/:id/metadata-overrides`, nor `DELETE /api/papers/:id/metadata-overrides` touches the `Paper` model. `paper-edit-policy.test.js` and `release-readiness-features.test.js` enforce this with a throwing `Proxy`.
5. **Cross-user isolation verified in standalone controllers:** All `UserPaper`, `Category`, and `Reminder` lookups/mutations reviewed are scoped by `getResearchSubjectId(req)` (never trusting client-supplied `userId`).
6. **CSRF protection verified:** Central `app.use('/api', csrfProtection)` (`server.js:54`) runs before all API routers and covers `POST`, `PUT`, `PATCH`, and `DELETE` with 256-bit hex tokens compared via `crypto.timingSafeEqual`.
7. **No header-based identity spoofing:** Pattern scan confirmed zero reads of `x-user*`, `x-auth*`, `x-identity*`, or `x-forwarded-user` headers anywhere in `server/` or `server.js`.
8. **Parent mode fails closed:** Both `validateEnvironment()` (`environment.js:19-21`) and `createIdentityResolver()` (`identityContext.js:53-55`) reject `IDENTITY_PROVIDER=parent`; no fake JWT/JWKS verifier exists.
9. **SSRF & upstream bounds verified:** `openAlexService.js` and `crossrefService.js` hardcode fixed HTTPS origins and route through `fetchBoundedJson()` with `redirect: 'error'`, byte caps, and deadlines.
10. **No XSS sinks in frontend JS:** Pattern scan found zero `dangerouslySetInnerHTML`, `eval(`, `new Function`, or `child_process`. All `innerHTML` assignments are empty clears or hardcoded static icon markup / static `<option value="all">All years</option>`.
11. **Session & secrets hygiene verified:** `passport@0.7.0` regenerates sessions by default on login; `session.js` uses `httpOnly: true`, `sameSite: 'lax'`, `secure: env.NODE_ENV === 'production'`, and shares Mongoose's MongoClient; only `.env.example` exists (no real `.env` file present).
12. **SHA-256 spot verification:** All 8 independently re-hashed files matched `PAPERS-FINAL-PARENT-INTEGRATION-READINESS.md` byte-for-byte.

---

## 4. Detailed Findings

### Medium Severity (6)

#### **F-01 (Medium) — `PUT /api/papers/:id` drops `updatedAt` and `canonicalMetadata` from client state**
- **Location:** `server/controllers/paperController.js:464`; `public/js/pages/paperDetails.js:660,763-765`
- **Explanation:** `getPaperById` and override endpoints call `shapeEntry(entry, entry.paperId, { includeCanonical: true })`, whereas `updatePaper` (`PUT /api/papers/:id`) omits `{ includeCanonical: true }`. After saving personal fields (category/status/tags/notes), `paperDetails.js` assigns `originalData = data`, permanently dropping `updatedAt` and `canonicalMetadata` until reload.
- **Evidence / Repro:** Load Paper Details -> click "Edit your details" -> save notes -> click "Edit paper info" -> edit title & save. `originalData.updatedAt` is `undefined`, so `expectedUpdatedAt` is omitted (bypassing optimistic concurrency), and clicking "Reset to original" on any field displays the overridden text rather than canonical.
- **Impact:** Silent loss of optimistic concurrency protection and broken canonical preview after a personal-details edit in the same view session.
- **Exploitability:** Functional/concurrency defect (reproducible in normal single-user multi-tab workflow).
- **Recommended Remediation:** Pass `{ includeCanonical: true }` in `updatePaper` line 464 (and check `tests/paper-edit-policy.test.js` / `tests/academic-classification.test.js` remain green).
- **Blocks Standalone Release?** Yes. **Blocks Parent Integration?** Yes (concurrency consistency).

#### **F-02 (Medium) — `canonicalMetadata.author` (singular) vs `canonicalValueFor(..., 'authors')` (plural) breaks Author reset preview**
- **Location:** `server/controllers/paperController.js:136`; `public/js/pages/paperDetails.js:353-362`
- **Explanation:** `shapeEntry()` sets `canonical.author` (singular string), while `paperDetails.js` checks `Object.prototype.hasOwnProperty.call(canonical, 'authors')` (plural) and otherwise falls back to `data.author` (the **overridden** value).
- **Evidence / Repro:** Edit Author(s) locally and save. Re-open "Edit paper info" and click "Reset to original" on Author(s). Input stays populated with the overridden author string instead of the canonical author string (server reset still succeeds on submit via `patch.authors = null`).
- **Impact:** Misleading UI state during Author(s) override reset.
- **Exploitability:** Functional bug (deterministic).
- **Recommended Remediation:** Check `canonical.authors` OR `canonical.author` in `canonicalValueFor` (or align DTO key across server and client).
- **Blocks Standalone Release?** Yes. **Blocks Parent Integration?** No.

#### **F-03 (Medium) — `expectedUpdatedAt` is optional and check-then-save on metadata override mutations**
- **Location:** `server/controllers/paperController.js:491-505,534-545` (also `PUT /api/papers/:id` has no version guard)
- **Explanation:** `if (expectedUpdatedAt && entry.updatedAt && ...)` silently skips conflict detection when `expectedUpdatedAt` is omitted. Even when supplied, the check occurs after `findOne` and before `entry.save()`, leaving a narrow TOCTOU race window between two simultaneous requests.
- **Evidence / Repro:** Two concurrent `PATCH /api/papers/:id/metadata-overrides` calls omitting `expectedUpdatedAt` (or reading the same `updatedAt` before either saves) result in last-write-wins overwrite rather than `409 METADATA_EDIT_CONFLICT`.
- **Impact:** Conflicting edits can silently overwrite newer personal metadata overrides.
- **Exploitability:** Achievable via omitted field, stale client bug, or concurrent API writes.
- **Recommended Remediation:** Make `expectedUpdatedAt` required (or opt-out via explicit documented flag) on override `PATCH`/`DELETE`, and use an atomic conditional update (`findOneAndUpdate({ _id, userId, updatedAt: new Date(expectedUpdatedAt) }, ...)`) or Mongoose `__v` optimistic concurrency.
- **Blocks Standalone Release?** Yes (explicitly required by R2/Master Execution spec). **Blocks Parent Integration?** Yes (multi-client safety).

#### **F-04 (Medium) — `deletePaper` lacks ObjectId validation before querying MongoDB**
- **Location:** `server/controllers/paperController.js:552-564`; `server/services/reminderCleanup.js:4-18`
- **Explanation:** Unlike `getPaperById`, `updatePaper`, `updatePaperMetadataOverrides`, and `resetPaperMetadataOverrides`, `deletePaper` does not validate `/^[a-fA-F0-9]{24}$/.test(req.params.id)` before calling `removeLibraryPaper()`.
- **Evidence / Repro:** `DELETE /api/papers/not-an-object-id` hits `UserPaper.findOneAndDelete({ _id: 'not-an-object-id', ... })` inside a transaction, throwing a `CastError` caught on line 560 and returning HTTP `500` instead of `404`.
- **Impact:** Inconsistent API contract and avoidable transaction startup + error logging on malformed IDs.
- **Exploitability:** Directly reproducible with any authenticated `DELETE` using a malformed `:id`.
- **Recommended Remediation:** Guard with the same 24-hex check at line 553 returning `404 { error: 'Paper not found in your library.' }`.
- **Blocks Standalone Release?** Yes. **Blocks Parent Integration?** No.

#### **F-05 (Medium) — `saveCategory` and `updateCategory` lack type/length/case-insensitive validation and atomicity**
- **Location:** `server/controllers/categoryController.js:15-81`
- **Explanation:** Unlike `deleteCategory` (lines 85-189), `saveCategory` and `updateCategory`:
  1. Call `name.trim()` / `icon.trim()` without verifying `typeof === 'string'` (non-string JSON causes `TypeError` -> `500`).
  2. Do not enforce `MAX_CATEGORY_LENGTH` (`80`) or reject control characters.
  3. Match names case-sensitively (`{ userId, name }`), permitting duplicate `"Biology"` and `"biology"` categories while `deleteCategory` matches case-insensitively.
  4. In `updateCategory`, `existing.save()` executes before `UserPaper.updateMany()` without a transaction or compensation; a failure in `updateMany` orphans papers on the old category name.
- **Evidence / Repro:** `POST /api/categories` with `{ "name": 123 }` returns `500`; `POST` with `"Biology"` then `"biology"` creates both.
- **Impact:** Avoidable `500` errors, duplicate case-variant categories, and partial-failure drift on rename.
- **Exploitability:** Directly reproducible via API.
- **Recommended Remediation:** Extract shared category-name/icon validation helper used by all three handlers, normalize/deduplicate case-insensitively, add `runValidators: true`, and handle `updateMany` failure safely (or use MongoDB transactions where supported).
- **Blocks Standalone Release?** Yes. **Blocks Parent Integration?** Minor (data hygiene).

#### **F-06 (Medium) — `library.js` server-side pagination conflicts with `SHELF_CAP = 4` and page-scoped filter dropdowns**
- **Location:** `public/js/pages/library.js:1-2,15-37,116-129,270-338,386-391`
- **Explanation:** `library.js` requests 24 papers per page (`LIBRARY_PAGE_SIZE = 24`), but still applies `SHELF_CAP = 4` per category shelf when not actively searching/filtering. Additionally, `populateAcademicFilters()` derives domain/field/subfield options strictly from `allPapers` (the **current page** only), hiding taxonomy options present only on page 2+.
- **Evidence / Repro:** With 24 papers in one category across 30 total, page 1 fetches 24 records, displays only 4 cards, and prints `"4 of 30 matching papers shown"` alongside `Page 1 of 2 (30 papers)`.
- **Impact:** Confusing pagination UX and unreachable academic filter options on libraries >24 papers.
- **Exploitability:** Deterministic functional/UX defect for >24-paper libraries.
- **Recommended Remediation:** Disable `SHELF_CAP` when `serverPaginated` is true (or paginate within a flat grid / category view), and return user-level distinct taxonomy facet options from the server (or include them in a lightweight facet endpoint).
- **Blocks Standalone Release?** Yes (for usable >24-paper pagination). **Blocks Parent Integration?** No.

---

### Low Severity (9)

- **F-07 (Low) — `server.js` `imgSrc` excludes `https://*.googleusercontent.com` (masked by mock E2E script):** `server.js:33` sets `imgSrc: ["'self'", "data:"]`, whereas Google OAuth profile images load from `*.googleusercontent.com`. The previous headless Chrome scratch script hardcoded `https://*.googleusercontent.com` instead of mirroring `server.js`, masking this mismatch. *Fix before Step 6B CSP browser audit.*
- **F-08 (Low) — Validation limit/message mismatch on metadata overrides:** `server/controllers/paperController.js:86` enforces `title: 500`, `abstract: 15000`, while error messages on lines `210` & `243` and `server/models/UserPaper.js:7,12` still read `2000` / `50000`.
- **F-09 (Low) — Empty `PATCH /api/papers/:id/metadata-overrides` saves no-op:** `server/controllers/paperController.js:186-248,480-507` allows `{}` or `{ expectedUpdatedAt }` with zero override keys, triggering `entry.save()` and bumping `updatedAt` unnecessarily.
- **F-10 (Low) — Single-line override fields allow `\n`/`\r`:** `server/controllers/paperController.js:209,227,232` uses `CONTROL_CHARS` rather than `SINGLE_LINE_CONTROL` (defined on line 88 but only used inside `isValidHttpUrl`).
- **F-11 (Low) — `POST /api/papers` does not validate `url` scheme:** `server/controllers/paperController.js:256,266` and `paperIdentity.js:20-22` allow arbitrary strings such as `javascript:alert(1)` to be stored in `Paper.url` (neutralized on render by `savedUrlLink`, so not exploitable for XSS today).
- **F-12 (Low) — Incomplete/inconsistent `401` handling & lost return URL:** `public/js/utils/reminders.js:143-147` never calls `handleUnauthorized(response)`. `public/js/utils/api.js:31-38` redirects immediately to `'/'` (flashing the notice too briefly to read and discarding the current URL/query). `library.js`, `category.js`, `manageCategories.js`, and `paperDetails.js` inconsistently redirect to `'index.html'` vs `'/'` and call `res.json()` on `/api/auth/me` without checking `res.ok`.
- **F-13 (Low) — Accessibility & UX gaps on Paper Details dialogs/forms:** `#delete-confirm-modal` (`paperDetails.js:857-873`) lacks Escape handling, focus trapping, initial focus placement, and focus restoration (unlike `manageCategories.js`). `"Edit your details"` (`detailsForm`, lines 605-616) lacks unsaved-change protection and focus management. `"Reset all to original"` (`paperDetails.js:813-842`) executes immediately with no confirmation dialog.
- **F-14 (Low) — OpenAlex `"Load more"` does not deduplicate across pages:** `public/js/pages/dashboard.js:390` appends page 2+ results without checking for already-rendered IDs/DOIs (ranking shifts can show duplicate rows). `normalizeDoiForMatch` also skips `decodeURIComponent` for percent-encoded DOIs.
- **F-15 (Low) — Unused `cors` dependency & missing `engines` field:** `package.json:12` still declares `"cors": "^2.8.5"` (`cors@2.8.6` installed) even though permissive CORS was removed in Step 3. `package.json` omits `"engines": { "node": ">=20.19.0" }` required by `mongoose@9.13.6` and `mongodb@7.9.1`.

---

### Informational (5)

- **F-16 (Info) — Category deletion non-transactional race (`M-1`):** `categoryController.js:98-175` remains non-transactional (`countDocuments` -> `updateMany` -> `findOneAndDelete`). Note that `server/services/reminderCleanup.js:5-14` *already* assumes MongoDB replica-set transactions (`startSession` / `withTransaction`) for paper deletion, so Atlas/replica-set deployments can likely reuse transactions for category deletion/rename if desired.
- **F-17 (Info) — `storageAdapter.js` `Object.create(conn, { name })` unverified on real Mongoose 9 `Connection`:** `server/config/storageAdapter.js:78-80` wraps `conn` via `Object.create`. Real Mongoose `Connection` instances rely on internal state and methods (e.g., `useDb()`, `getClient()`), so this wrapper must be tested against a live Mongoose 9 connection before Parent integration.
- **F-18 (Info) — Parent authorization helpers not yet wired into controllers:** `moduleAuthorization.js` is tested in isolation (`tests/parent-integration-readiness.test.js`) but not called by controllers; `externalRateLimit.js:26` remains 24-hex ObjectId only. Expected for standalone-only release, **mandatory** before enabling Parent mode.
- **F-19 (Info) — Non-blocking deprecation warnings & dev-only advisories:** `5` pre-existing Mongoose 9 `Document.prototype.validateSync()` deprecation warnings occur during offline tests; `3` moderate dev-only advisories (`minimatch` via `nodemon`, `semver`) exist under `npm audit`.
- **F-20 (Info) — Test & mocked E2E coverage gaps:**
  - `tests/release-readiness-features.test.js` runs controllers in `vm` with in-memory mocks rather than through Express + real CSRF + central error handler + Mongoose schemas/indexes.
  - The earlier `13` headless Chrome checks ran against a **mocked Express server** whose CSP header diverged from `server.js` (`imgSrc`), and did not exercise real MongoDB, live Google OAuth, `409` conflict recovery in the browser, reminders modal keyboard/reopen flows, or two-account isolation.
  - `tests/operational-hardening.test.js:156,210` invokes `errorLayer.handle(...)` directly for 500/`headersSent` checks rather than triggering a real Express route error through `app.handle`.

---

## 5. Architecture & Parent Integration Assessment (Model C)

- **Preserved correctly:** Standalone `passport` and `development` modes remain usable; `parent` mode fails closed; zero headers are trusted for identity; module authorization (`moduleAuthorization.js`) is cleanly decoupled from `getResearchSubjectId(req)` / record ownership.
- **Hidden coupling to resolve before Parent integration:**
  1. `externalRateLimit.js:26` assumes 24-hex ObjectId and `req.session` object.
  2. `classificationHandoff.js:9` assumes 24-hex ObjectId `userKey`.
  3. `storageAdapter.js` is not yet wired into `server.js` or Mongoose models, and uses `Object.create(conn)` instead of `connection.useDb(dbName, { useCache: true })`.
  4. `paperController.js` `getMyPapers` filters and paginates in memory after fetching all populated user records — acceptable for small personal libraries, should move to aggregation/indexed queries for scale.
  5. `reminders.js:236` fetches unpaginated `/api/papers` inside the reminders modal.

---

## 6. Runtime, Dependency & Git Integrity

- **Local runtime:** Node `v26.15.0` / npm `11.21.3` (`C:\Program Files\nodejs\node.exe`).
- **Engine requirements:** `mongoose@9.13.6` (`>=20.19.0`), `connect-mongo@6.0.0` (`>=20.8.0`), `mongodb@7.9.1` (`>=20.19.0`), `helmet@7.2.0` (`>=16.0.0`), `express@4.22.3` (`>=0.10.0`). Node `22.x` satisfies all engines, **but has not been executed locally**.
- **Git integrity:** `49` modified tracked files, `22` untracked entries, `0` deleted files, no `.env` files present, no unauthorized edits or weakened security tests detected. Pre-existing user work and prior reports remain intact.

---

## 7. Unverified External Gates (Mandatory Before Production)

1. **Node.js `22.x` execution** of the full test suite and server startup.
2. **Live MongoDB Atlas** connection, `MongoStore` TTL cleanup, Mongoose 9 CRUD/transactions (`removeLibraryPaper`), `/api/health/ready` disconnect/recovery, and `storageAdapter.js` real-connection behavior.
3. **Live Google OAuth** login/callback, session cookie (`Secure`, `HttpOnly`, `SameSite=Lax`), logout, and **two-account isolation** across papers, overrides, categories, and reminders.
4. **Live Step 6B CSP browser audit** against exact `server.js` headers (including `*.googleusercontent.com` avatars and deciding on `upgrade-insecure-requests` in report-only mode).

---

## 8. Consolidated Remediation Backlog

### Release Blockers (fix together in one pass before standalone acceptance)
1. **F-01:** Return `{ includeCanonical: true }` from `PUT /api/papers/:id` (`paperController.js:464`).
2. **F-02:** Fix `canonicalMetadata.author` vs `authors` lookup in `paperDetails.js:353-362`.
3. **F-03:** Require/enforce atomic `expectedUpdatedAt` conflict protection on metadata override `PATCH`/`DELETE`.
4. **F-04:** Validate 24-hex ObjectId in `deletePaper` before calling `removeLibraryPaper`.
5. **F-05:** Add shared string/length/control-char/case-insensitive validation to `saveCategory` and `updateCategory`.
6. **F-06:** Resolve `library.js` `SHELF_CAP = 4` vs pagination interaction and page-scoped filter dropdowns.

### Recommended Standalone Cleanup (bundle with the same pass)
- **F-07** (`server.js` `imgSrc` for `*.googleusercontent.com` + mirror real `server.js` headers in E2E), **F-08** (limit/message alignment), **F-09** (reject empty override `PATCH`), **F-10** (`SINGLE_LINE_CONTROL`), **F-11** (`POST /api/papers` `url` scheme validation), **F-12** (`reminders.js` `401` handling + return URL + consistent `'/'`), **F-13** (`#delete-confirm-modal` a11y + `detailsForm` dirty check + reset-all confirm), **F-14** (OpenAlex load-more deduplication), **F-15** (remove unused `cors` dep + add `engines`).

### Parent Integration Blockers (defer until Parent exists)
- Wire `moduleAuthorization.js` into controllers and implement real cryptographic Parent identity assertion verification + JWKS/revocation.
- Replace `Object.create(conn)` in `storageAdapter.js` with verified `connection.useDb()` wiring into `server.js` & session store.
- Update `externalRateLimit.js` and `classificationHandoff.js` for opaque non-ObjectId `ownerId` and shared multi-instance rate-limit storage.
- Resolve `D1–D16`, `CONS-004`, Decision 17 legacy ID reconciliation, and execute the 224 assertion vectors + live cross-user isolation tests.
- Complete Step 4 Phase C (`SESSION_SECRET` fallback retirement) only when separately authorized.
