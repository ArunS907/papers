# CogniShelf Papers — Category Deletion Hardening Report

**Date:** 2026-12-04  
**Repository:** `C:\Users\arung\Documents\Papers-Extraction`  
**Source Review:** `docs/reports/PAPERS-CATEGORY-DELETION-ADVERSARIAL-REVIEW.md`  
**Scope:** Remediate deterministic Medium findings (`M-2`, `M-3`) and Low accessibility finding (`L-1`), improve partial failure cleanup, and document the remaining `M-1` concurrency boundary.

---

## 1. Findings Addressed & Before/After Behavior

### M-2 — Replacement Category Validation & Case Normalization
- **Before:** `categoryController.js` compared `replacementName === name` case-sensitively, allowed unbounded string lengths, omitted `runValidators: true` on upsert, and could create duplicate case-variant categories (e.g., `"general"` alongside `"General"`). `manageCategories.js` only checked `replacementCategory === deleteTargetName` case-sensitively.
- **After:**
  - `server/controllers/categoryController.js` (`deleteCategory`) enforces `MAX_CATEGORY_LENGTH = 80`, rejects non-string, empty/whitespace-only, over-80-char, and case-insensitive self-replacement (`trimmedReplacement.toLowerCase() === name.toLowerCase()`) inputs with `400 INVALID_REPLACEMENT_CATEGORY` (while omitted/`null` replacement still returns `409 CATEGORY_IN_USE`).
  - Checks existing user categories case-insensitively and reuses the existing canonical name if matched; otherwise upserts with `runValidators: true`.
  - `public/manage-categories.html` (`maxlength="80"`) and `public/js/pages/manageCategories.js` enforce matching supplementary client validation.

### Partial Database Failure Handling
- **Before:** If `UserPaper.updateMany` failed after `Category.findOneAndUpdate` created a brand-new replacement category, that newly created empty category remained behind.
- **After:** If `createdReplacement` is `true` and `UserPaper.updateMany` throws, `deleteCategory` checks `UserPaper.countDocuments({ userId: subjectId, category: replacementName })` and cleans up the newly created category **only** when `usedNow === 0` (never deleting a pre-existing or in-use category). If `Category.findOneAndDelete` fails after reassignment, `500` is returned honestly and retrying `DELETE` is safe and idempotent.

### M-1 — Concurrency Finding (Remaining Architectural Limitation)
- **Investigation:** The application has no existing multi-instance coordination mechanism across category write paths (`paperController.createPaper`, `paperController.updatePaper`, `categoryController.saveCategory`, `categoryController.updateCategory`, `categoryController.deleteCategory`). Introducing an in-memory mutex would not protect multi-instance deployments, and changing all category write paths to require MongoDB transactions is out of scope.
- **Status:** **M-1 remains unresolved as a documented architectural race condition** between `countDocuments`/`updateMany` and `findOneAndDelete` under concurrent writes. Full resolution requires coordinating all category write paths under MongoDB multi-document transactions (replica-set) or an external distributed lock.

### M-3 — Expanded Regression Tests
- Extended `tests/categories-api.test.js` (`4` test suites, `0` failures) covering: exact-match, case-only, empty/whitespace, non-string, and `80`/`81`-char validation; case-insensitive existing replacement reuse; `409 CATEGORY_IN_USE`; repeated `DELETE` (`404`); cross-user isolation; `syncCategoriesFromPapers` non-recreation; replacement upsert failure; `updateMany` failure cleanup (both newly created and pre-existing replacement); `findOneAndDelete` failure + retry; and `saveCategory`/`updateCategory` regression.
- **Mock Limitation & Remaining Frontend Gap:** Mocked tests do not establish real MongoDB unique-index enforcement or concurrent write interleaving; `manageCategories.js` modal DOM behavior (`409` → replacement picker, `Tab` focus trap) remains verified by inspection rather than headless browser/Playwright tests.

### L-1 — Delete Modal Keyboard Accessibility
- Updated `public/js/pages/manageCategories.js` (`openDeleteConfirm`, `closeDeleteModal`, `deleteModal` `keydown` handler) to focus `#confirm-delete-category-btn` on open, trap `Tab`/`Shift+Tab` inside visible modal controls, handle `Escape` consistently with `editModal` (blocked while `disabled`), and restore focus to `deleteDialogTrigger` on close.

---

## 2. Files Changed, Verification & Git Status

- **Focused category tests (`node --test tests/categories-api.test.js`):** **`4 / 4` passed** (`0` failed).
- **Full offline test suite (`node --test tests/*.test.js`):** **`650 / 650` passed** (`0` failed, `0` skipped — up from `649 / 649`).
- **Production dependency audit (`npm audit --omit=dev`):** `found 0 vulnerabilities`.

*(Byte counts, SHA-256 hashes, and Git status verified in final command output.)*
