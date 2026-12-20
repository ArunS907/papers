# CogniShelf Papers — Product Functional Completeness Audit

**Date:** 2026-12-04  
**Repository:** `C:\Users\arung\Documents\Papers-Extraction`  
**Audit Type:** Read-Only Product & UX Completeness Evaluation  
**Baseline:** `646 / 646` offline tests passing, `0` production `npm audit` vulnerabilities, Model C (Hybrid Transition) architecture documented in `docs/architecture/current-state.md`.

---

## 1. Executive Assessment

CogniShelf Papers delivers a cohesive core research-paper tracker with strong security fundamentals (fail-closed identity, CSRF, rate-limited OpenAlex/Crossref integration, DOI conflict verification, and responsive desktop/mobile shells). However, as a standalone user-facing product, it has **4 important workflow blockers (P1)**, **5 meaningful usability/reliability gaps (P2)**, and **3 enhancement opportunities (P3)**. No P0 data-loss or security-bypass defects were found.

---

## 2. Feature Completeness Matrix

| Area | Implemented Today | Gaps / Missing Capabilities |
|---|---|---|
| **Paper Lifecycle** | OpenAlex search + manual accession, Crossref DOI verification, `to-read`/`in-progress`/`completed`/`dnf`/`dropped` status, tags, notes, `paper-details` view, transactional delete | Shared metadata (`title`, `authors`, `url`, `abstract`, `journal`, `doi`) uneditable after save; `journal` dropped on save; no favorites/bookmarks, archive, reading progress %, or `pdfReference` UI |
| **Category Management** | Seed + custom categories, icon picker (41 Tabler icons), rename with cascading `UserPaper.updateMany`, search/sort on `manage-categories.html` | Deleting a category only removes its `Category` icon doc and leaves `UserPaper.category` intact (`syncCategoriesFromPapers` recreates it on next Dashboard load); single-category only |
| **Reminder Workflows** | Server-backed create/edit/complete/delete, overdue badge + 60s poll, searchable paper picker, IANA time zone capture | Overdue reminders cannot have notes edited without changing date; no completed-reminder history or undo; reminder title does not link to `paper-details.html`; no snooze shortcuts |
| **Search & Discovery** | OpenAlex search (up to 10 results), client-side filtering (title/author/tags/year/status/academic hierarchy) & sorting on Library/Category | No OpenAlex pagination ("Load more"); no "Already in library" indicator in search results; Library/Category load entire library unpaginated |
| **UX & Accessibility** | Keyboard-accessible popovers, Escape/Tab modal traps, `aria-live`/status notes, mobile shell & responsive cover art | Native `alert()` used on save/delete/signout errors; inconsistent `/` vs `index.html` unauthenticated redirects; `dnf`/`dropped` missing from URL `?status=` restore |
| **Reliability** | Sanitized central error handler, AbortController on DOI check, CSRF token caching | `getPaperById` returns `500` `CastError` on malformed `id`; no API pagination for large libraries; mid-session `401` not handled uniformly |
| **Testing Coverage** | `646` offline `node:test` checks (security, UI fixtures, mobile shell, academic visuals, reminders) | Zero Playwright real-browser E2E tests; zero real MongoDB integration tests; no dedicated tests for `manageCategories.js` / `categoryController.js` |

---

## 3. Prioritized Findings (Workflows, UX, Reliability & Tests)

### P0 — Critical Functionality or Data-Loss Issues
*None identified.*

### P1 — Important Workflow Blockers

#### P1-1: Shared paper metadata is permanently uneditable and `journal` is dropped on non-Crossref save
- **User Impact:** Users cannot fix typos, add a missing PDF/paper URL, or add an abstract after saving a paper without deleting it (which also destroys associated reminders and reading dates). Additionally, OpenAlex search results display `journal` (`dashboard.js:365`), but `createPaper` (`paperController.js:112`) omits `journal` and `citationCount` when calling `findOrCreatePaper`.
- **Evidence:** `server/controllers/paperController.js:112, 204–212`; `public/js/pages/paperDetails.js:27–32`.
- **Recommended Solution:** Pass `journal` (and validated `citationCount` / handoff fields) in `createPaper`, and allow editing personal/manual `Paper` metadata (with clear re-verification rules if `doi` is changed) or per-user metadata overrides.
- **Dependencies:** `paperController.js`, `paperIdentity.js`, `paperDetails.js`.
- **Complexity:** Medium.
- **Acceptance Criteria:** Saving an OpenAlex result preserves `journal`; users can edit `title`, `authors`, `url`, `abstract`, and `publicationDate` on `source: 'manual'` entries with full validation and regression tests.

#### P1-2: Category deletion leaves `UserPaper.category` orphaned and causes "deleted" categories to reappear
- **User Impact:** Clicking "Delete category" in `manage-categories.html` deletes only the `Category` icon document (`categoryController.js:87–90`), leaving all `UserPaper` documents with the old `category` string. On the next Dashboard visit, `syncCategoriesFromPapers(papers, categoryIconMap)` (`dashboard.js:632`) silently recreates the deleted category.
- **Evidence:** `server/controllers/categoryController.js:83–99`; `public/js/pages/manageCategories.js:131, 248–269`; `public/js/pages/dashboard.js:632`.
- **Recommended Solution:** Either (a) require choosing a target category (e.g., `"Uncategorized"`) when deleting a non-empty category and update `UserPaper` in a transaction, or (b) distinguish "Reset icon" from "Delete & reassign papers".
- **Dependencies:** `categoryController.js`, `manageCategories.js`, `UserPaper` model.
- **Complexity:** Small–Medium.
- **Acceptance Criteria:** Deleting a category with assigned papers either reassigns them atomically or blocks deletion until reassigned; deleted categories do not reappear on Dashboard reload.

#### P1-3: No pagination on `GET /api/papers` or Library/Category rendering
- **User Impact:** Every page load of Dashboard, Library, Category, or Add Reminder fetches the entire `UserPaper` collection populated with `Paper` documents (`paperController.js:155–163`) and renders all shelves/cards in the DOM. Large libraries (500+ papers) will suffer slow initial loads and memory pressure.
- **Evidence:** `server/controllers/paperController.js:153–168`; `public/js/pages/library.js`; `public/js/pages/category.js`; `public/js/utils/reminders.js:214`.
- **Recommended Solution:** Add optional `limit`/`cursor` (or `page`) pagination + server-side search/filter query params to `GET /api/papers`, keeping backwards compatibility for summary counts via a lightweight `/api/papers/stats` or metadata envelope.
- **Dependencies:** `paperController.js`, `UserPaper` indexes, `library.js`, `category.js`, `dashboard.js`.
- **Complexity:** Medium–Large.
- **Acceptance Criteria:** `GET /api/papers?limit=50&cursor=...` returns bounded pages; Library/Category support incremental loading without regressing academic/category filters.

#### P1-4: Overdue reminder note edits are rejected and completed reminders have no history/undo
- **User Impact:** If a reminder is overdue and the user edits only its note without changing the date, both client (`reminders.js:253`) and server (`reminderController.js:15`) reject the save because `scheduledFor <= Date.now()`. Furthermore, `GET /api/reminders` (`reminderController.js:46`) excludes `completedAt !== null`, so completed reminders disappear immediately with no history or undo.
- **Evidence:** `server/controllers/reminderController.js:15, 46, 70–85`; `public/js/utils/reminders.js:251–255, 275–276`.
- **Recommended Solution:** Allow updating `note` on an existing reminder without forcing a future `scheduledFor` change (or offer one-click snooze presets: `+1 day`, `+1 week`), and add `?includeCompleted=true` + an "Undo" / "Completed" toggle.
- **Dependencies:** `reminderController.js`, `reminders.js`.
- **Complexity:** Small–Medium.
- **Acceptance Criteria:** Users can edit notes on overdue reminders, snooze in one click, and view/reopen recently completed reminders.

---

### P2 — Meaningful Usability or Reliability Improvements

- **P2-1: `getPaperById` returns `500` instead of `404` on malformed `id`** (`server/controllers/paperController.js:170–186` vs `updatePaper` at `line 191`). Adding the `/^[a-fA-F0-9]{24}$/` guard before `UserPaper.findOne` eliminates noisy `500` `CastError` responses. *(Complexity: Small)*
- **P2-2: OpenAlex search capped at 10 results with no pagination or "Already in library" indicator** (`server/services/academic/openAlexService.js:7, 30–32`; `public/js/pages/dashboard.js:324–381`). Adding `page` support (`&page=N`) and marking results whose DOI/title already matches `papers` avoids wasted "Add to library" -> `409` round-trips. *(Complexity: Medium)*
- **P2-3: `dateRead` not cleared when leaving `completed` status & URL `?status=` ignores `dnf`/`dropped`** (`server/controllers/paperController.js:237–246`; `public/js/pages/library.js:100`). *(Complexity: Small)*
- **P2-4: Native `alert()` dialogs and inconsistent `401` session-expiry handling** (`dashboard.js:492, 506`, `manageCategories.js:257, 261, 288`, `api.js:38`). Replace `alert()` with accessible inline error banners and centralize `401` redirect/re-auth prompt in `api.js`. *(Complexity: Small–Medium)*
- **P2-5: Zero Playwright real-browser E2E tests and zero `manageCategories` tests** (`tests/`). Add Playwright E2E coverage for sign-in, OpenAlex search -> save, edit/delete, category rename/delete, and reminders, plus unit tests for `categoryController.js`. *(Complexity: Medium)*

---

### P3 — Enhancements & Polish

- **P3-1: Favorites/bookmarks, archive state, and reading progress** (`UserPaper.js` schema has unused `pdfReference` at line 20 and no `isFavorite`, `isArchived`, or `progressPercent`). *(Complexity: Medium)*
- **P3-2: Multi-category/collection support & BibTeX/RIS/CSV export** (`UserPaper.category` is a single string; researchers benefit from BibTeX/CSV export). *(Complexity: Medium)*
- **P3-3: Clickable paper link inside Reminders list** (`public/js/utils/reminders.js:173` renders `reminder.paperTitle` as plain `<h3>` instead of linking to `paper-details.html?id=${reminder.libraryEntryId}`). *(Complexity: Small)*

---

## 4. Prioritized Implementation Roadmap & Recommended First Task

1. **Task 1 (Recommended First Task): `P1-2` + `P2-1` + `P3-3` Quick-Win Reliability & Category Integrity Fix**
   - Fix category deletion/reassignment (`categoryController.js` + `manageCategories.js`) so deleted categories with papers do not silently reappear on Dashboard.
   - Add the 24-hex ObjectId guard to `getPaperById` (`paperController.js:170`) and link reminder titles to `paper-details.html` (`reminders.js:173`).
   - Add `tests/categories-api.test.js` covering category create/rename/delete/reassignment and `getPaperById` `404` handling.
2. **Task 2:** `P1-4` Reminder overdue note-edit, snooze presets, and completed-history support.
3. **Task 3:** `P1-1` + `P2-3` Preserve `journal` on creation, editable manual paper metadata, and `dateRead` reset on status rollback.
4. **Task 4:** `P2-2` + `P2-4` OpenAlex search pagination + "Already in library" indicator + inline error/session-expiry handling.
5. **Task 5:** `P1-3` + `P2-5` Paginated `GET /api/papers` + Playwright E2E suite.
6. **Task 6:** `P3-1` + `P3-2` Favorites/archive/progress and BibTeX/CSV export.

---

## 5. Boundaries & Verification

- **Read-Only Audit Confirmed:** No application code, tests, schemas, `.env`, secrets, OAuth, or infrastructure were modified, and no files were staged or committed in Git.
- **Report File:** `docs/reports/PAPERS-PRODUCT-FUNCTIONAL-COMPLETENESS-AUDIT.md` *(byte count, SHA-256, and Git status recorded in final command output)*.
