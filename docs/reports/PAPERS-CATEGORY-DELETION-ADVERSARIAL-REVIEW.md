# CogniShelf Papers — Adversarial Review of Category Deletion Integrity

**Date:** 2026-12-04  
**Repository:** `C:\Users\arung\Documents\Papers-Extraction`  
**Review Type:** Independent, READ-ONLY adversarial review  
**Implementation Reviewed:**
- `server/controllers/categoryController.js`
- `public/manage-categories.html`
- `public/js/pages/manageCategories.js`
- `tests/categories-api.test.js`
- `docs/reports/PAPERS-CATEGORY-DELETION-INTEGRITY-IMPLEMENTATION.md`

**Executive Verdict:** **ACCEPT WITH MINOR HARDENING RECOMMENDED** — No Critical or High security/data-loss defects were found. All database operations are strictly scoped to the authenticated user (`getResearchSubjectId(req)`), and sequential operation ordering prevents stale `UserPaper` references on `updateMany` failure. Three Medium and two Low findings are documented below for owner assessment.

---

## 1. Findings (Ranked by Severity)

### Critical
*None.*

### High
*None.*

### Medium

#### M-1: Non-atomic sequential execution allows a TOCTOU concurrency window and orphan replacement upsert on `updateMany` failure
- **References:** `server/controllers/categoryController.js:91–130`
- **Reproduction Scenario:**
  1. **Concurrent paper creation/update:** User A deletes an unused category `'Physics'` (`inUseCount === 0` at `line 96`). Before `Category.findOneAndDelete` (`line 124`) completes, a second tab saves a `UserPaper` with `category: 'Physics'`. `'Physics'` is deleted, leaving a `UserPaper` with `'Physics'` that `syncCategoriesFromPapers()` (`shared.js:151–161`) will recreate on the next Dashboard load.
  2. **Partial failure on `updateMany`:** `Category.findOneAndUpdate` (`line 113`) creates a new `replacementName` category, and `UserPaper.updateMany` (`line 118`) throws. `500` is returned and `'Physics'` + papers remain intact, but the newly upserted `replacementName` category remains behind as an empty side-effect.
- **Actual Impact:** Low probability in single-user interactive usage; retrying `DELETE` is idempotent and safe (`updateMany` failure preserves `'Physics'`, and `findOneAndDelete` failure leaves papers safely on `replacementName`).
- **Recommended Remediation:** Document as a known non-transactional limitation (transactions are not assumed), or optionally use a conditional MongoDB transaction when replica-set sessions are available.
- **Blocks Acceptance:** No (owner-assessable).

#### M-2: Case-only replacement bypass (`"Physics"` → `"physics"`), unbounded replacement length, and missing `runValidators` on upsert
- **References:** `server/controllers/categoryController.js:101–117`; `public/js/pages/manageCategories.js:307–316`; `public/js/utils/shared.js:129, 154`
- **Reproduction Scenario:**
  1. User deletes `"Physics"` and enters `"physics"` as `replacementCategory`.
  2. Both backend (`replacementName === name` at `line 102`) and frontend (`replacementCategory === deleteTargetName` at `line 310`) compare case-sensitively, so `"physics"` is accepted.
  3. `"physics"` is upserted alongside `shared.js`'s case-insensitive `categoryIconMap[c.name.toLowerCase()]`, or an oversized string (>100 chars) is accepted without length bounds (`line 113` lacks `runValidators: true` and `Category.js` lacks `maxlength`).
- **Actual Impact:** Confusing case-only replacement or oversized category name in DB. Does not leak cross-user data.
- **Recommended Remediation:** Reject `replacementName.toLowerCase() === name.toLowerCase()` when the intent is replacing with a distinct category, enforce a reasonable max length (e.g., `1..80` chars) on `name`/`replacementCategory`, and add `runValidators: true` to `findOneAndUpdate`.
- **Blocks Acceptance:** No, recommended follow-up hardening.

#### M-3: `tests/categories-api.test.js` omits several negative/concurrency/UI cases and relies on in-memory mocks
- **References:** `tests/categories-api.test.js:33–263`
- **Reproduction Scenario / Gaps:**
  - Tested: `409 CATEGORY_IN_USE`, `200` reassignment + metadata preservation, cross-user `Category`/`UserPaper` isolation, `syncCategoriesFromPapers` non-recreation, empty/missing (`200`/`404`), `updateMany` failure (`500`), and `saveCategory`/`updateCategory`.
  - **Missing tests:** (a) `replacementCategory === name` and case-only `"physics"` vs `"Physics"`; (b) malformed/non-string/whitespace-only `replacementCategory` (`"   "`, `123`, `{}`); (c) `Category.findOneAndUpdate` (upsert) failure and `Category.findOneAndDelete` failure; (d) concurrent/repeated `DELETE` requests (second returns `404`); (e) `manageCategories.js` DOM modal workflow (`409` → replacement picker → retry `DELETE`, `disabled` double-submit guard).
  - **Mock limitations:** Mocks cannot verify MongoDB's `{ userId: 1, name: 1 }` unique index behavior, Mongoose schema validation, real `express.json()` `DELETE` body parsing over HTTP, or concurrent MongoDB write interleaving.
- **Actual Impact:** Edge cases and browser/Mongoose integration remain unverified until expanded tests and live/local MongoDB integration runs.
- **Recommended Remediation:** Expand `tests/categories-api.test.js` with the missing negative/failure/UI cases and include HTTP `DELETE` with JSON body + real MongoDB verification during integration testing.
- **Blocks Acceptance:** No, recommended follow-up hardening.

### Low

#### L-1: `#delete-category-modal` lacks focus trap and focus restoration
- **References:** `public/js/pages/manageCategories.js:158–160, 246–260` (contrast with `editModal` at `lines 43–61`)
- **Reproduction Scenario:** Opening `#delete-category-modal` does not move focus into the modal, pressing `Tab` can leave the modal into the background page, and closing via `Escape` or Cancel does not restore focus to the triggering button.
- **Actual Impact:** Minor keyboard-accessibility friction.
- **Recommended Remediation:** Mirror `editModal`'s `Tab` focus trap and trigger-focus restoration on `#delete-category-modal`.
- **Blocks Acceptance:** No.

#### L-2: Two-step `409` round-trip before showing replacement picker
- **References:** `public/js/pages/manageCategories.js:324–335`
- **Reproduction Scenario:** Clicking Delete on an in-use category sends `DELETE` without a replacement first, receives `409 CATEGORY_IN_USE`, and then reveals `#delete-replacement-wrap`.
- **Actual Impact:** Safe and prevents accidental silent reassignment, though requires a second click on "Yes, remove it".
- **Recommended Remediation:** Acceptable as-is; optionally pre-fetch paper counts per category in a future UX pass.
- **Blocks Acceptance:** No.

### Informational

#### I-1: Authorization and ownership isolation verified across all 5 database queries
- **References:** `server/controllers/categoryController.js:86, 91, 96, 114, 119, 125`; `server/routes/categoryRoutes.js:7`; `server.js:54`
- **Result:** Every lookup, count, upsert, `updateMany`, and delete is scoped by `userId: getResearchSubjectId(req)` behind `ensureResearchAuthenticated`, `requireResearchIdentity`, and `csrfProtection`. No cross-user access path exists.

---

## 2. Verification & Boundaries

- **Read-Only Audit Confirmed:** No application code, tests, HTML/JS, schemas, `.env`, secrets, OAuth, or infrastructure were modified, and no files were staged or committed in Git.
- **Report File:** `docs/reports/PAPERS-CATEGORY-DELETION-ADVERSARIAL-REVIEW.md` *(byte count, SHA-256, and Git status verified in final command output)*.
