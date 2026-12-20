# CogniShelf Papers — Final N-1, N-2 and N-3 Remediation Report

**Date:** 2026-12-20  
**Repository:** `C:\Users\arung\Documents\Papers-Extraction`  
**Source Verification:** `docs/reports/PAPERS-FINAL-INDEPENDENT-RELEASE-VERIFICATION.md`  
**Scope:** Final standalone-release remediation for **N-1**, **N-2**, and **N-3** (Parent integration remains deferred and fail-closed)

---

## 1. Executive Verdict

**Verdict: B. Standalone release acceptable subject only to named external conditions.**  
*(Parent integration remains **deferred and NOT ready**.)*

---

## 2. Implemented Remediations

### **N-1 — Paginated Library Search Consistency (Resolved)**
- **Root cause:** In server-paginated mode, `server/controllers/paperController.js` searches `title`, `author`, `journal`, and `tags`, while `public/js/pages/library.js:getFilteredPapers()` re-filtered the returned page by `title` and `author` only — hiding valid journal/tag search matches.
- **Fix (`public/js/pages/library.js`):** When `serverPaginated === true`, `getFilteredPapers()` now returns `allPapers` directly, trusting the authoritative server-filtered result set without discarding journal or tag hits. Non-paginated legacy client-side filtering remains preserved when `serverPaginated === false`. Server search semantics were not narrowed, and the full library is not downloaded into the browser.

### **N-2 — Monotonic Revision Concurrency Token for Metadata Overrides (Resolved)**
- **Root cause:** Using only millisecond-resolution `updatedAt` permitted two concurrent metadata override operations arriving in the exact same millisecond to both match and overwrite each other.
- **Fix:**
  - `server/models/UserPaper.js`: Added `metadataOverrideVersion: { type: Number, default: 0, min: 0 }`.
  - `server/controllers/paperController.js`:
    - `shapeEntry(..., { includeCanonical: true })` emits `metadataOverrideVersion` (defaulting safely to `0` for legacy records lacking the field).
    - Added `currentOverrideVersion()` and `buildAtomicOverrideFilter()`.
    - Both `updatePaperMetadataOverrides` (`PATCH`) and `resetPaperMetadataOverrides` (`DELETE`) accept optional `expectedOverrideVersion` (non-negative safe integer; invalid values return `400 INVALID_METADATA_OVERRIDE`) while retaining optional `expectedUpdatedAt` backward compatibility.
    - Atomic conditional `UserPaper.findOneAndUpdate(filter, updateOp, { new: true, runValidators: true })` matches `_id`, `userId: subjectId`, and expected revision (for expected `0`, matches `{ $or: [{ metadataOverrideVersion: 0 }, { metadataOverrideVersion: { $exists: false } }] }` so legacy records work seamlessly), and atomically increments `{ $inc: { metadataOverrideVersion: 1 } }` in the **same** operation on every successful `PATCH` and `DELETE`.
    - When `findOneAndUpdate` returns `null`, re-reads scoped by `{ _id, userId: subjectId }`: missing/cross-user returns identical `404 { error: 'Paper not found in your library.' }`; existing returns `409 METADATA_EDIT_CONFLICT` with `latest`.
  - `public/js/pages/paperDetails.js`: Sends both `expectedOverrideVersion` and `expectedUpdatedAt` on `PATCH` and `DELETE`, and handles `409 METADATA_EDIT_CONFLICT` (including on `DELETE`) by reloading `data.latest` into `originalData`, hero/form, and editor.
- **Scope note:** This monotonic token governs metadata override `PATCH` and `DELETE` operations only; unrelated writes (`PUT /api/papers/:id`) do not participate in `metadataOverrideVersion`.

### **N-3 — Conditional, Ownership-Scoped Category Rename Compensation (Resolved)**
- **Root cause:** If `UserPaper.updateMany()` failed after `existing.save()`, the previous `existing.save()` rollback unconditionally overwrote any concurrent rename or icon update.
- **Fix (`server/controllers/categoryController.js`):** Replaced unconditional `existing.save()` with atomic conditional `Category.findOneAndUpdate({ _id: existing._id, userId: subjectId, name: newName, icon: finalIcon }, { $set: { name: previousName, icon: previousIcon } }, { new: true, runValidators: true })`. If the conditional restore matches zero records (concurrent rename or icon change occurred), the concurrent state is preserved untouched and the endpoint returns HTTP `500` with `{ code: 'CATEGORY_RENAME_PARTIAL_FAILURE', error: 'Could not finish updating papers for this category. Please refresh your categories and verify before retrying.' }`. Existing validation, case-insensitive uniqueness, user scoping, and `deleteCategory` hardening remain intact.
- **Scope note:** Multi-process non-transactional category delete/rename races (`M-1` / `F-16`) remain explicitly documented as requiring MongoDB transactions or distributed locking for full cross-process atomicity.

---

## 3. Deterministic Tests Added & Verification Results

- **New deterministic suite (`tests/final-n1-n2-n3-remediation.test.js`):** **6 / 6 passing**
  1. `N-1`: Paginated `library.js` preserves server-matched `"nature"` (journal) and `"transformers"` (tag) results; legacy non-paginated mode still filters locally.
  2. `N-2`: Two simultaneous `PATCH` requests with identical revision in the **same millisecond** (`fixedTimestampMs` unchanged) → `[200, 409]`, version increments once (`1 → 2`).
  3. `N-2`: Two simultaneous `DELETE` requests with identical revision → `[200, 409]`, version increments once (`3 → 4`).
  4. `N-2`: Simultaneous `PATCH` + `DELETE` with identical revision in the **same millisecond** → `[200, 409]`, version increments once (`0 → 1`).
  5. `N-2`: Legacy record (`metadataOverrideVersion: undefined`) accepts `expectedOverrideVersion: 0` → bumps to `1`; stale `0` returns `409`; invalid revisions (`-1`, `1.5`, `'1'`, `null`) return `400`; cross-user returns non-disclosing `404`.
  6. `N-3`: Rename success leaves other user untouched; failed `updateMany` conditionally restores original state; failed `updateMany` after concurrent icon change preserves `'star'` and returns `CATEGORY_RENAME_PARTIAL_FAILURE`; failed `updateMany` after concurrent rename preserves `'Quantum'` and returns `CATEGORY_RENAME_PARTIAL_FAILURE`.
- **Updated mock (`tests/consolidated-remediation.test.js`):** Updated `Category.findOneAndUpdate` mock in `F-05` test to simulate conditional `_id`/`userId`/`name`/`icon` restore matching.
- **Full offline test suite (`node --test tests/*.test.js`):** **683 / 683 passing** (`0` fail, `0` cancelled, `0` skipped, `3972.46ms`; `5` pre-existing Mongoose 9 `validateSync()` deprecation warnings).
- **Headless Chrome E2E (`scratch/e2e-final-n123.mjs` vs mocked Express matching exact `server.js` `imgSrc`):** **4 / 4 passing** (`library.html?q=nature` renders `1` card, `library.html?q=transformers` renders `1` card, `PATCH` sends `expectedOverrideVersion=0` → increments to `1`, `DELETE` sends `expectedOverrideVersion=1` → increments to `2`; `0` console errors, `0` page errors). *(Mocked backend — NOT live MongoDB/OAuth verification.)*
- **Syntax checks (`node --check`):** All 5 modified source JS files passed (`ALL_SYNTAX_OK`).
- **Audits:**
  - `npm audit --omit=dev`: **`found 0 vulnerabilities`**.
  - `npm audit`: **`3 moderate severity vulnerabilities`** (all dev-only: `minimatch` via `nodemon`, and `semver`).
- **Diff hygiene:** `git diff --check` exit code `0`.

---

## 4. Changed Files, Byte Counts & SHA-256 Hashes

| File | Bytes | SHA-256 |
|---|---:|---|
| `server/models/UserPaper.js` | 1656 | `2C3EDA7102BD18EC0B68BAF5DEF2BEBD6A574952A3D502908B3B53D00FD488AB` |
| `server/controllers/paperController.js` | 35745 | `39D3F7F52ACCEAD40A8382E670EB1A454F99504CE7F1BBB6F8720234BCB845DC` |
| `server/controllers/categoryController.js` | 11164 | `EEE04480FE3FE050BD44BD3338ABD81E07222FE54FBF452B5A30858E0F754645` |
| `public/js/pages/library.js` | 18545 | `A3EE348F790E4FD5D73273CB01220FE04D71B7F65B359F539DD0983A090068C8` |
| `public/js/pages/paperDetails.js` | 33081 | `4AFCC7753FF2DB68E69857C3E26ECEF28F2004963C8018DA3DBFD3AF982B803A` |
| `tests/consolidated-remediation.test.js` | 16545 | `47781CE015CBA8E16582243E0DE858386D28D29ABE4CB41D4D2B62430B2D0911` |
| `tests/final-n1-n2-n3-remediation.test.js` | 16429 | `CB133081B54BE09C2F437BBB7DF432EA94DBF3531FD43041C26DF63A5FB41708` |

---

## 5. External Release Gates & Git Confirmation

- **External gates (unverified locally):** Node.js `22.x` execution, live MongoDB Atlas & `MongoStore` (including `$inc` / `$or` on real legacy documents and `removeLibraryPaper` transactions), live Google OAuth & two-account isolation, live Step 6B CSP browser audit (including real `*.googleusercontent.com` avatars), and multi-instance transactional coordination where required.
- **Git state:** `49` modified tracked files, `24` untracked entries (adds `tests/final-n1-n2-n3-remediation.test.js`, plus these two new reports inside existing untracked `docs/reports/`). **Zero staging, commits, resets, cleans, or deletions of existing files performed.**
