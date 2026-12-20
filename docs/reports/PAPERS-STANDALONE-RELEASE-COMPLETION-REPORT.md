# CogniShelf Papers — Standalone Release Completion Report

**Date:** 2026-12-20  
**Project:** CogniShelf Papers (`C:\Users\arung\Documents\Papers-Extraction`)  
**Status:** Standalone release candidate ready for consolidated independent review (external live gates pending)

---

## 1. Executive Summary

All agreed P1 and P2 standalone product functionality, previously hardened security controls, and MongoDB dependency remediations are implemented and verified offline (`671/671` automated tests passing; `0` production dependency vulnerabilities) and in real headless Chrome (`13/13` checks passing, `0` console/page errors, `0px` mobile horizontal overflow at `390x844`).

No external infrastructure was provisioned, no secrets/OAuth settings were altered, CSP remains `reportOnly: true`, `SESSION_SECRET` verification fallback remains preserved, `IDENTITY_PROVIDER=parent` remains fail-closed, and no Git staging/committing/resetting occurred.

---

## 2. Completed Product Scope

### A. Bibliographic Metadata Editing (Option C — Personal Overrides)
- **Model (`server/models/UserPaper.js`):** Added `metadataOverridesSchema` (`title`, `authors`, `publicationDate`, `journal`, `url`, `abstract`; `_id: false`) and `{ timestamps: true }`. Shared canonical `Paper` records are never mutated.
- **API (`server/controllers/paperController.js`, `server/routes/paperRoutes.js`):**
  - `PATCH /api/papers/:id/metadata-overrides` — strict allowlist, ObjectId guard before DB query, ownership scoping via `getResearchSubjectId(req)`, central `/api` CSRF protection, safe HTTP/HTTPS URL checks, calendar date validation, control-character stripping, max-length enforcement (`title: 500`, `authors: 50 × 200`, `publicationDate: 64`, `journal: 1000`, `url: 2048`, `abstract: 15000`), per-field `null` reset, and optimistic concurrency via `expectedUpdatedAt` returning `409 METADATA_EDIT_CONFLICT` with the latest record snapshot.
  - `DELETE /api/papers/:id/metadata-overrides` — owner-scoped reset-all with optional `expectedUpdatedAt` conflict guard.
  - Provider-managed and identity fields (`doi`, `citationCount`, `source`, `externalId`, `academicClassification`, `userId`, `_id`, `__proto__`) remain strictly read-only.
  - `shapeEntry()` merges overrides over canonical values, emits `overriddenFields`/`metadataOverrides` when non-empty, and includes `canonicalMetadata` + `updatedAt` on `getPaperById` and override mutations.
- **UI (`public/paper-details.html`, `public/js/pages/paperDetails.js`, `public/css/paper-details.css`):**
  - Displays read-only canonical `journal` and `citationCount` rows (hidden when absent/null).
  - Separate `"Edit paper info"` panel (`#metadata-overrides-panel`) preserving the existing `"Edit your details"` (`PUT /api/papers/:id`) contract intact.
  - Per-field `"Edited locally"` badges, `"Reset to original"` buttons, `"Reset all to original"`, inline dirty-state discard confirmation on Cancel/Escape, `beforeunload` unsaved-change protection, accessible `role="alert"` / `role="status"` messaging, `409` reload-and-review handling, and `>=44px` mobile touch targets.

### B. Server-Side Library Pagination
- **API (`server/controllers/paperController.js`):** `GET /api/papers` accepts optional `page` and `limit` (`1..100`, default `24`) plus `category`, `status`, `q`, `domain`, `field`, and `subfield` filters with deterministic `sort({ dateAdded: -1, _id: -1 })`, returning `{ items, total, page, limit, totalPages, hasMore }`. Preserves legacy array response when neither `page` nor `limit` is supplied.
- **UI (`public/library.html`, `public/js/pages/library.js`, `public/css/style.css`):** Uses `/api/papers?page=&limit=24&...` with debounced search and `#pagination-nav` (`Previous`, `Page X of Y (N papers)`, `Next`), falling back cleanly when a test mock returns a plain array.

### C. Reading Reminders Enhancements
- **API (`server/controllers/reminderController.js`, `server/routes/reminderRoutes.js`):**
  - Allows note-only updates on overdue reminders when `scheduledFor` is unchanged (`allowPastDate: unchangedSchedule`).
  - Adds `?includeCompleted=true` history filtering on `GET /api/reminders` (default still active-only `completedAt: null`).
  - Adds `PATCH /api/reminders/:id/reopen` scoped to `user: subjectId` and `completedAt: { $ne: null }`.
- **UI (`public/js/utils/reminders.js`, `public/css/style.css`):**
  - `"Show completed"` / `"Hide completed"` toggle, clickable `<a href="paper-details.html?id=...">` paper links (`P3-3`), `"Undo"` button to reopen completed reminders, and `+1 day` / `+1 week` snooze presets.

### D. OpenAlex Search Pagination & Duplicate Detection
- **Service & API (`server/services/academic/openAlexService.js`, `server/services/academic/academicSearchService.js`, `server/controllers/paperController.js`):** Added `searchOpenAlexPage(query, { limit, page })` (bounded `1..50`) and emitted `X-Search-Page`, `X-Search-Has-More`, and `X-Search-Total-Count` headers while preserving the JSON array body.
- **UI (`public/dashboard.html`, `public/js/pages/dashboard.js`, `public/css/style.css`):** `"Load more results"` button appends subsequent pages; normalized DOI matching marks already-saved papers with an `"In your library"` badge and disables duplicate addition.

### E. Reading Status & URL Filter Fixes
- `updatePaper` clears `entry.dateRead = undefined` when transitioning away from `'completed'` (`dnf`, `dropped`, `in-progress`, `to-read`).
- `library.js` restores all 5 statuses (`to-read`, `in-progress`, `completed`, `dnf`, `dropped`) from `?status=`.

### F. Standardized 401 Session Expiry & Accessible Inline Notices
- `public/js/utils/api.js` provides `handleUnauthorized(response)` and `showAppNotice(message, { type })` (`#app-status-banner` with dynamic `role="alert"`/`"status"` and `aria-live`), replacing native `alert()` in `api.js` and `dashboard.js` save/error handlers.
- Wired `handleUnauthorized(res)` into `paperDetails.js`, `library.js`, `dashboard.js`, `category.js`, and `manageCategories.js`.

### G. Previously Hardened Features Preserved
- Category deletion integrity & hardening (`tests/categories-api.test.js`). Note: non-transactional race `M-1` remains documented until multi-document transactions/distributed locking are available.
- Malformed paper ID guard (`tests/paper-get-by-id.test.js`).
- `journal` and `citationCount` preservation (`tests/bibliographic-metadata-preservation.test.js`).
- MongoDB dependency remediation: `mongoose@9.13.6`, `connect-mongo@6.0.0`, single deduped `mongodb@7.9.1`.

---

## 3. Verification Summary

| Check | Result | Notes |
|---|---|---|
| Full offline suite (`node --test tests/*.test.js`) | **671 / 671 pass** | 0 fail, 0 skipped, ~4.06s (5 pre-existing Mongoose 9 `validateSync()` deprecation warnings remain non-blocking) |
| Release readiness tests (`tests/release-readiness-features.test.js`) | **9 / 9 pass** | Option C, conflict 409, forbidden fields, pagination, `dateRead` clear, search headers, reminder overdue/history/reopen |
| Headless Chrome E2E (`chrome.exe` CDP vs mocked Express server) | **13 / 13 pass** | 0 console errors, 0 page errors, 0px overflow at `390x844` on 4 pages |
| Production dependency audit (`npm audit --omit=dev`) | **0 vulnerabilities** | Verified on `mongoose@9.13.6`, `connect-mongo@6.0.0`, `mongodb@7.9.1` |
| Full dependency audit (`npm audit`) | **3 moderate (dev-only)** | `minimatch` (via `nodemon`) and `semver`; untouched to avoid unrelated dev churn |
| `npm run build` | N/A | `package.json` defines only `start` and `dev` |

---

## 4. External Verification Gates (Not Claimed Passed)

These require external infrastructure or runtimes unavailable in this offline environment:
1. **Node.js `22.x` runtime execution:** Verified locally on Node `v26.15.0` / npm `11.21.3`; target deployment runtime `22.x` must be executed in CI/staging.
2. **Live MongoDB Atlas connectivity & session persistence:** `mongod` is not installed locally; `MongoStore` TTL, reconnection, `/api/health/ready`, and Mongoose 9 runtime queries must be verified against a live database.
3. **Live Google OAuth login/callback & two-account isolation:** Requires real OAuth client and test accounts.
4. **Live Step 6B CSP browser audit (incl. `*.googleusercontent.com` avatars):** Mocked headless Chrome reported only the expected `upgrade-insecure-requests` report-only notice (no resource violations on mocked pages).

---

## 5. Deferred Post-Release Backlog (P3)

Kept intentionally outside this release candidate:
- Favorites / archive workflows
- Reading progress percentage / page tracker
- Multi-category assignment per paper
- BibTeX / CSV / RIS export
- Full Parent application & operational `IDENTITY_PROVIDER=parent` adapter
- Step 4 Phase C (`SESSION_SECRET` fallback retirement)
- Enforced CSP (transition from `reportOnly: true`)
- Standalone Atlas/Render staging provisioning (deferred per Model C hybrid transition)
