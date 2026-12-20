# CogniShelf Papers — Consolidated Standalone Release Remediation Report

**Date:** 2026-12-20  
**Workspace:** `C:\Users\arung\Documents\Papers-Extraction`  
**Source Audit:** `docs/reports/PAPERS-INDEPENDENT-RELEASE-AUDIT.md`  
**Scope:** Findings **F-01 through F-07** (standalone release only; Parent integration remains deferred and fail-closed)

---

## 1. Finding-by-Finding Disposition

| ID | Status | Summary of Root Cause & Fix | Files Changed |
|---|---|---|---|
| **F-01** | **Confirmed & Remediated** | `PUT /api/papers/:id` called `shapeEntry(entry, entry.paperId)` without `{ includeCanonical: true }`, dropping `updatedAt` and `canonicalMetadata` from `originalData` after editing personal fields. Updated to pass `{ includeCanonical: true }`. | `server/controllers/paperController.js` |
| **F-02** | **Confirmed & Remediated** | `shapeEntry()` returned `canonicalMetadata.author` (singular string), while `paperDetails.js:canonicalValueFor(..., 'authors')` checked `canonical.authors` (plural) and fell back to overridden `data.author`. Updated `canonicalValueFor()` to check `canonical.authors` or `canonical.author` and return `''` when absent — never falling back to overridden values. | `public/js/pages/paperDetails.js` |
| **F-03** | **Confirmed (Design-Contextualized) & Remediated** | Per `PAPERS-METADATA-EDITING-DESIGN.md:141,164,217`, `expectedUpdatedAt` was intentionally optional at the API boundary for legacy pre-timestamp documents. Kept that backward-compatible API policy while enforcing atomic conditional updates via `UserPaper.findOneAndUpdate({ _id, userId, updatedAt: new Date(expectedUpdatedAt) }, ...)` on both `PATCH` and `DELETE` whenever `expectedUpdatedAt` is supplied (re-reading on `null` to return `409 METADATA_EDIT_CONFLICT` with `latest` or `404`), validating ISO-8601 `expectedUpdatedAt` format on `DELETE`, and guaranteeing the UI always sends the latest `updatedAt` (enabled by F-01). | `server/controllers/paperController.js` |
| **F-04** | **Confirmed & Remediated** | `deletePaper` called `removeLibraryPaper()` without validating `:id`, causing `CastError` -> HTTP `500` on malformed IDs. Added the identical 24-hex ObjectId guard before importing/calling `removeLibraryPaper()`, returning non-disclosing `404 { error: 'Paper not found in your library.' }`. | `server/controllers/paperController.js` |
| **F-05** | **Confirmed & Remediated** | Existing `deleteCategory` hardening was preserved intact. Added shared `validateCategoryName()` / `validateCategoryIcon()` helpers (`typeof === 'string'`, non-empty trim, `MAX_CATEGORY_LENGTH = 80`, no control chars, icon bounds), case-insensitive reuse in `saveCategory`, case-insensitive duplicate conflict (`409`) in `updateCategory` (allowing case-only rename of the same category), `runValidators: true`, and best-effort compensating restore if `UserPaper.updateMany` fails after `existing.save()`. Matched length/control-char/case-insensitive checks in `manageCategories.js`. | `server/controllers/categoryController.js`, `public/js/pages/manageCategories.js` |
| **F-06** | **Confirmed & Remediated** | Paginated `GET /api/papers?page=&limit=` now returns compact, user-scoped `facets` (`categories`, `domains`, `fields`, `subfields`, `hasUnclassified`) derived before filtering/slicing so dropdowns stay complete across all pages without downloading the full library. In `library.js`, `populateAcademicFilters()` and `populateCategoryDropdown()` consume `serverFacets`, and `SHELF_CAP = 4` is disabled when `serverPaginated` is true so every record in the loaded page is rendered. | `server/controllers/paperController.js`, `public/js/pages/library.js` |
| **F-07** | **Confirmed & Remediated** | Verified in `public/js/utils/profile.js:122` and `server/config/passport.js:20` that Google profile photos (`profile.photos?.[0]?.value`) are rendered in `#user-avatar` and would generate `img-src` reports under `'self' data:`. Added the narrowest required origin (`https://*.googleusercontent.com`) to `server.js:33` while keeping CSP strictly `reportOnly: true`. Updated `tests/security-headers-cors.test.js` and enforced exact `server.js` parity in the headless Chrome E2E script. Live browser verification with real Google accounts remains an external gate. | `server.js`, `tests/security-headers-cors.test.js` |

---

## 2. Concurrency Policy Decision (F-03)
- **API boundary:** `expectedUpdatedAt` remains **optional** to stay backwards-compatible with legacy pre-timestamp `UserPaper` records and non-UI API clients, as approved in `docs/reports/PAPERS-METADATA-EDITING-DESIGN.md:141,217`.
- **When supplied:** Server validates ISO-8601 format (`400` if invalid) and performs an **atomic single-document conditional `findOneAndUpdate({ _id, userId, updatedAt: new Date(expectedUpdatedAt) }, ...)`**. Zero transactions or external locks required. On race/mismatch, returns `409 METADATA_EDIT_CONFLICT` with the latest record snapshot (or `404` if deleted).
- **Frontend (`paperDetails.js`):** Always sends `originalData.updatedAt` on both `PATCH` and `DELETE` (now preserved continuously across personal-details `PUT` edits by F-01).

---

## 3. Tests Added & Results

- **New regression suite (`tests/consolidated-remediation.test.js`):** **6 / 6 passing**
  - F-01: `GET` -> `PUT` personal details -> confirms `updatedAt` changes & `canonicalMetadata` preserved -> subsequent `PATCH` uses new `updatedAt` via atomic `findOneAndUpdate` scoped to `userId`.
  - F-02: `canonicalValueFor(fixture, 'authors')` reads singular `canonicalMetadata.author`, never falls back to overridden `author`, and handles missing canonical metadata safely (`''`).
  - F-03: Simulates concurrent race on atomic `findOneAndUpdate` -> verifies `409 METADATA_EDIT_CONFLICT` with `latest`; verifies `400` on invalid `DELETE` `expectedUpdatedAt` and atomic `DELETE` on valid timestamp.
  - F-04: Malformed IDs never call `removeLibraryPaper` and return identical `404` as cross-user; owner deletion succeeds.
  - F-05: Non-string, empty, over-80-char, control-char name/icon rejected (`400`); case-insensitive duplicate reuses `"Biology"`; rename case collision returns `409`; failed `UserPaper.updateMany` restores previous category name/icon and returns `500`.
  - F-06: 30 papers across 3 pages (`limit=10`) returns complete `facets` including page-3-only category/domain/subfield.
- **Updated test (`tests/security-headers-cors.test.js`):** Asserts `img-src 'self' data: https://*.googleusercontent.com` while confirming enforced `Content-Security-Policy` remains absent.
- **Focused suite (`consolidated-remediation`, `categories-api`, `security-headers-cors`, `paper-edit-policy`, `release-readiness-features`, `ui-refinement`):** **124 / 124 passing**.
- **Full offline suite (`node --test tests/*.test.js`):** **677 / 677 passing** (`0` fail, `0` cancelled, `0` skipped, `3845.60ms`).
- **Headless Chrome E2E (`scratch/e2e-remediation.mjs` vs mocked Express matching `server.js` `imgSrc`):** **6 / 6 passing** (55 papers / 3 pages, 24/24 cards rendered on page 1, page-3 domain facet visible & filtering to 7 cards, `PUT`->`PATCH` `expectedUpdatedAt`, Author reset without reload, `0px` overflow at `390x844`, `0` console errors, `0` page errors).
- **Syntax checks (`node --check`):** All 6 modified JS files clean (`ALL_SYNTAX_OK`).
- **Git hygiene:** `git diff --check` exit code `0`.

---

## 4. Remaining Limitations (Honest Disclosure)
- **Category deletion / rename multi-instance concurrency (`M-1`):** Best-effort compensating rollback handles single-failure cases on rename and newly created replacement cleanup on delete, but does not eliminate concurrent cross-process write races without MongoDB transactions or distributed locking.
- **Pre-existing low/informational audit items outside F-01..F-07 scope:** `F-08`..`F-15` and `F-16`..`F-20` (e.g., error message `2000`/`50000` vs `500`/`15000`, `CONTROL_CHARS` vs `SINGLE_LINE_CONTROL`, `POST /api/papers` `url` scheme validation, `reminders.js` `401` handling, `#delete-confirm-modal` Escape/focus trap, OpenAlex load-more dedup, unused `cors` dep, missing `engines` field, `5` Mongoose 9 `validateSync()` deprecation warnings, `3` moderate dev-only `npm audit` advisories) remain documented for optional follow-up polish.
- **External live gates unchanged:** Node.js `22.x`, live MongoDB Atlas, live Google OAuth + two-account isolation, and live Step 6B CSP browser audit remain unverified locally.

---

## 5. Changed Files, Byte Counts & SHA-256 Hashes

| File | Bytes | SHA-256 |
|---|---:|---|
| `server.js` | 4273 | `E70553B674F1B18DC0EEEC467DF984FC5F744679868098EF8BBC4869C17FBDE7` |
| `server/controllers/paperController.js` | 31830 | `7E21F8ABC1B3B5B8D3D082ED5959D2E24FCDFBE2AD3DB045D8CD3D63E915351D` |
| `server/controllers/categoryController.js` | 10412 | `795178AC2689A81161FA05A8B658AECD90F1642DA8BE2E206379ACC544764260` |
| `public/js/pages/paperDetails.js` | 32041 | `ECFF415C12D9ABB97C17155344788C4A3078A16EAE8FA1AB05E893906D6CCE71` |
| `public/js/pages/library.js` | 18343 | `0B277E3273B39198279FE8238C4885FF743EE37863708A6258E99A509955B0C6` |
| `public/js/pages/manageCategories.js` | 17731 | `32D52E41B265E45195BE474D61B9786D7C0004BC26DFAABCC6A66532FBE184D8` |
| `tests/security-headers-cors.test.js` | 9350 | `6A63D2A52F085C9AA5D70278BF5BFFFFFC8B73C6B4322CF9BAA427275FE5E984` |
| `tests/consolidated-remediation.test.js` | 16208 | `8EC8E41FFAE834B3C27AD86051358D1EDB00A3F2861BCF2DFBC18C91BD6A65C0` |
