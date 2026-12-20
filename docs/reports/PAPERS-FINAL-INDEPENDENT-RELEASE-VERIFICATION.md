# CogniShelf Papers — Final Independent Post-Remediation Verification

**Date:** 2026-12-20  
**Repository:** `C:\Users\arung\Documents\Papers-Extraction`  
**Role:** Strict READ-ONLY independent verifier  
**Prior Reports Inspected:**
- `docs/reports/PAPERS-INDEPENDENT-RELEASE-AUDIT.md`
- `docs/reports/PAPERS-CONSOLIDATED-REMEDIATION-REPORT.md`
- `docs/reports/PAPERS-POST-REMEDIATION-SECURITY-AND-QUALITY-REVIEW.md`

**Read-Only Confirmation:** Zero application, test, configuration, dependency, documentation, or existing report files were modified. No Git staging, committing, resetting, cleaning, or infrastructure provisioning occurred. Only this new report was created.

---

## 1. Executive Verdict

**Verdict: C. Further code remediation required** *(narrow, single-function defect **N-1** in paginated Library search; security and ownership controls are sound)*

**Summary:**
- **Zero Critical or High** defects identified.
- **F-01, F-02, F-04, F-07:** **Verified resolved.**
- **F-03, F-05, F-06:** **Partially resolved** — core fixes work, with exact residual edge cases documented below. In particular, independent verification discovered **N-1 (Medium)** in `public/js/pages/library.js:274-283`, where client-side re-filtering silently discards valid server-matched **journal** and **tag** search hits in paginated Library mode and displays `"No papers match here."`.
- **Parent integration:** Remains **deferred and NOT ready** (`IDENTITY_PROVIDER=parent` remains fail-closed).

---

## 2. Classification of F-01 through F-07

| Finding | Classification | Exact Evidence (File & Lines) |
|---|---|---|
| **F-01** (`PUT /api/papers/:id` drops `updatedAt` & `canonicalMetadata`) | **Verified resolved** | `server/controllers/paperController.js:528` now calls `shapeEntry(entry, entry.paperId, { includeCanonical: true })`. `PUT` response includes both `updatedAt` and `canonicalMetadata`, preventing `paperDetails.js` from losing its concurrency token or canonical preview after personal-details edits. |
| **F-02** (Author(s) reset reads wrong canonical key) | **Verified resolved** | `public/js/pages/paperDetails.js:353-364` checks `Array.isArray(canonical.authors)` then `typeof canonical.author === 'string'` and returns `''` when missing — never falling back to the overridden `data.author`. Matches `paperController.js:136` (`canonical.author`). |
| **F-03** (`expectedUpdatedAt` concurrency & atomicity) | **Partially resolved** | `paperController.js:572-593` (`PATCH`) and `642-660` (`DELETE`) enforce atomic conditional `UserPaper.findOneAndUpdate({ _id, userId: subjectId, updatedAt: new Date(expectedUpdatedAt) }, ...)`, return non-disclosing `404` when missing/cross-user and `409 METADATA_EDIT_CONFLICT` with `latest` on mismatch, and validate `expectedUpdatedAt` format on `DELETE` (line 617). **Empirical probe results:** `PATCH+PATCH (1ms)` → `[200, 409]`; `PATCH+DELETE (1ms)` → `[200, 409]`. **Residual caveats (non-blocking Low):** (a) **`PATCH+PATCH (0ms same-ms)`** → `[200, 200]` because MongoDB `Date` precision is 1ms (`new Date()`); (b) omitting `expectedUpdatedAt` remains allowed by backward-compatible design decision and bypasses conflict detection even on timestamped documents. |
| **F-04** (`deletePaper` malformed ID guard) | **Verified resolved** | `paperController.js:671-675` validates `/^[a-fA-F0-9]{24}$/.test(req.params.id)` before `require('../services/reminderCleanup')` / DB access and returns identical `404 { error: 'Paper not found in your library.' }`. |
| **F-05** (`saveCategory` / `updateCategory` validation & integrity) | **Partially resolved** | `categoryController.js:5-41,53-161` enforces string type, non-empty trim, `MAX_CATEGORY_LENGTH = 80`, no control chars, icon bounds, `runValidators: true`, case-insensitive reuse on create, and case-insensitive `409` conflict on rename. `deleteCategory` hardening preserved. **Residual caveats:** (a) compensating rollback at lines `149-151` (`existing.name = previousName; existing.icon = previousIcon; await existing.save().catch(() => {})`) is **unconditional** — if another process concurrently modified the renamed category before `updateMany` failed, rollback overwrites that concurrent update; (b) known non-transactional multi-instance race (`M-1` / `F-16`) remains **unresolved** (and `saveCategory`/`updateCategory` check-then-write can still race on case variants without a case-insensitive unique collation index). |
| **F-06** (Library pagination, `SHELF_CAP`, and facets) | **Partially resolved** | `paperController.js:315-363` computes `facets` strictly from `UserPaper.find({ userId: subjectId })` before filtering/slicing, so later-page categories/domains/fields/subfields remain available without downloading the full library. `library.js:343,354` disables `SHELF_CAP = 4` when `serverPaginated` is true, and `paperController.js:422` clamps out-of-range page numbers. **Gap found:** see **N-1** below (`library.js:274-283` re-filters server search hits by `title`/`author` only). |
| **F-07** (CSP `img-src` for Google avatars) | **Verified resolved** | `server.js:25-41` emits `Content-Security-Policy-Report-Only` (`reportOnly: true`) with `imgSrc: ["'self'", "data:", "https://*.googleusercontent.com"]` — no `*`, no bare `https:`, no enforcement enabled. `tests/security-headers-cors.test.js:139-163` loads actual `server.js` and asserts the real emitted header directly (not a hardcoded proxy). Matches `passport.js:20` / `profile.js:122` avatar rendering. |

---

## 3. Newly Identified Findings

### **N-1 (Medium) — Paginated Library client-side re-filter drops server-matched journal & tag searches**
- **Location:** `public/js/pages/library.js:274-286` vs `server/controllers/paperController.js:390-398`
- **Technical Explanation:** When `serverPaginated === true`, `server/controllers/paperController.js:390-398` filters `q` against `title`, `author`, **`journal`**, and **`tags`**. Immediately after receiving those matched items, `library.js:render()` calls `getFilteredPapers()`, which checks only `p.title` and `p.author` (lines 277–279).
- **Reproduction Conditions:** Have a paper with `journal: "Nature"` or `tags: ["transformers"]` (where neither string appears in `title` or `author`). Search `"Nature"` or `"transformers"` on `library.html`.
- **Actual Impact:** Server returns the matching papers (`total > 0`), but `library.js` strips them out client-side and renders `"No papers match here."` (`0 of N matching papers shown`).
- **Recommended Remediation:** In `getFilteredPapers()`, skip client-side filtering (return `allPapers`) when `serverPaginated === true` — because the server response is already authoritatively filtered — or align the client predicate to also match `journal` and `tags`.
- **Blocks Standalone Release?** **Yes** (small deterministic functional bug in Library search).

### **N-2 (Low) — Sub-millisecond `updatedAt` equality allows concurrent `PATCH`/`PATCH` overwrite**
- **Location:** `server/controllers/paperController.js:577,644`
- **Technical Explanation:** Because MongoDB `Date` timestamps have 1ms resolution, two concurrent writes arriving within the exact same millisecond can both match `updatedAt: new Date(expectedUpdatedAt)` if Mongoose `{ timestamps: true }` writes the same millisecond value.
- **Empirical Evidence:** In-memory concurrency probe showed `PATCH+PATCH (1ms)` → `[200, 409]`, `PATCH+DELETE (1ms)` → `[200, 409]`, `PATCH+PATCH (0ms)` → `[200, 200]`.
- **Recommended Remediation:** Acceptable for standalone release; for strict sub-ms optimistic concurrency later, use an integer monotonic version field (`__v` / `overrideVersion`) in `findOneAndUpdate`.
- **Blocks Standalone Release?** No.

### **N-3 (Low) — Unconditional compensating restore in `updateCategory` can clobber concurrent writes**
- **Location:** `server/controllers/categoryController.js:149-151`
- **Technical Explanation:** On `UserPaper.updateMany` failure, `existing.save()` unconditionally writes `previousName` / `previousIcon` without verifying the document still matches `newName` / `finalIcon`.
- **Recommended Remediation:** Use a conditional `Category.findOneAndUpdate({ _id: existing._id, userId: subjectId, name: newName, icon: finalIcon }, { $set: { name: previousName, icon: previousIcon } })` (or a MongoDB transaction where supported).
- **Blocks Standalone Release?** No (narrow failure + concurrency overlap; documented alongside `M-1` / `F-16`).

---

## 4. Regression & Ownership Check

- **Auth, Session & CSRF:** Intact (`passport@0.7.0`, `httpOnly`, `sameSite: 'lax'`, `secure: production`, central `app.use('/api', csrfProtection)` before all routers).
- **Cross-User Isolation:** All `UserPaper`, `Category`, and `Reminder` queries verified scoped by `getResearchSubjectId(req)`. Atomic `findOneAndUpdate` calls include `userId: subjectId`; re-read on `null` also scopes by `userId: subjectId`.
- **Canonical Immutability:** `Paper` documents remain untouched during edits and overrides.
- **Error Sanitization:** Central 4-arg error handler and malformed-ID guards return sanitized JSON.
- **Parent Fail-Closed:** `IDENTITY_PROVIDER=parent` remains rejected in `environment.js` and `identityContext.js`.
- **Prior Unresolved Low/Info Items:** `F-08`..`F-15` (override error message/schema limit text, empty override `PATCH` no-op, `CONTROL_CHARS` vs `SINGLE_LINE_CONTROL`, `POST /api/papers` `url` scheme check, `reminders.js` `401` handling & return URL, `#delete-confirm-modal` Escape/focus trap, OpenAlex load-more dedup, unused `cors` dep & missing `engines`) remain unchanged.

---

## 5. Independent Verification Integrity Results

| Check | Independent Result |
|---|---|
| Full offline suite (`node --test tests/*.test.js`) | **677 / 677 pass** (`0` fail, `0` cancelled, `0` skipped, `4123.94ms`; `5` pre-existing Mongoose 9 `validateSync()` deprecation warnings) |
| Production audit (`npm audit --omit=dev`) | **`found 0 vulnerabilities`** |
| Full audit (`npm audit`) | **`3 moderate severity vulnerabilities`** (still present, all dev-only: `minimatch` via `nodemon`, and `semver`) |
| Syntax checks (`node --check` on 6 modified JS files) | **`ALL_SYNTAX_OK`** |
| Diff hygiene (`git diff --check`) | **`DIFF_CHECK_EXIT=0`** |
| Remediation SHA-256 verification (8 / 8 files) | **All 8 matched byte-for-byte** (`server.js`, `paperController.js`, `categoryController.js`, `paperDetails.js`, `library.js`, `manageCategories.js`, `security-headers-cors.test.js`, `consolidated-remediation.test.js`) |
| Git counts | **`49` modified tracked files**, **`23` untracked entries** (no staging/commits/resets) |

*(Note: All browser E2E checks reported in prior runs executed against a local mocked Express server — they are **not** live MongoDB or live Google OAuth verification.)*

---

## 6. External Release Gates (Unverified Locally)

1. **Node.js `22.x` execution** (local runtime is `v26.15.0`).
2. **Live MongoDB Atlas & `MongoStore`** (TTL cleanup, `/api/health/ready` disconnect/recovery, atomic conditional `findOneAndUpdate` on real `updatedAt` fields, and `removeLibraryPaper` transactions).
3. **Live Google OAuth & two-account isolation** across papers, overrides, categories, and reminders.
4. **Live Step 6B CSP browser audit** (including real `*.googleusercontent.com` avatars and Helmet's `upgrade-insecure-requests` report-only notice).
5. **Multi-instance transaction/coordination support** if category delete/rename cross-process atomicity is required.
