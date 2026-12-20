# CogniShelf Papers — Malformed Paper ID Handling Fix Report

**Date:** 2026-12-04  
**Repository:** `C:\Users\arung\Documents\Papers-Extraction`  
**Audit Reference:** `docs/reports/PAPERS-PRODUCT-FUNCTIONAL-COMPLETENESS-AUDIT.md` (Finding `P2-1`)  
**Scope:** Validate `req.params.id` in `GET /api/papers/:id` (`server/controllers/paperController.js`, `getPaperById`) before querying MongoDB.

---

## 1. Before vs. After API Behavior

- **Before:** `getPaperById` passed `req.params.id` directly into `UserPaper.findOne({ _id: req.params.id, userId: getResearchSubjectId(req) })`, causing Mongoose to throw a `CastError` on malformed IDs and return `500 { error: 'Could not load this paper. Please try again.' }`.
- **After:** `getPaperById` validates `typeof req.params?.id === 'string' && /^[a-fA-F0-9]{24}$/.test(req.params.id)` (matching `updatePaper` in `paperController.js:195`) **before** any MongoDB query. Malformed/empty IDs return `404 { error: 'Paper not found in your library.' }` — identical to valid non-existent or cross-user IDs — without calling `UserPaper.findOne` or exposing `CastError` details.

---

## 2. Files Changed & Test Results

- `server/controllers/paperController.js` — Added 24-hex ObjectId pre-query guard in `getPaperById`.
- `tests/paper-get-by-id.test.js` — Added 2 test suites verifying malformed/empty/missing IDs (`404` with `0` `UserPaper.findOne` calls), nonexistent valid ObjectId (`404`), cross-user valid ObjectId (`404`), and authenticated owner valid ObjectId (`200` DTO).
- `docs/reports/PAPERS-MALFORMED-PAPER-ID-FIX.md` — This report.

### Verification Results
- **Focused paper tests (`node --test tests/paper-get-by-id.test.js tests/paper-creation-identity.test.js tests/paper-edit-policy.test.js`):** **`38 / 38` passed** (`0` failed; includes `2 / 2` in `paper-get-by-id.test.js`).
- **Full offline test suite (`node --test tests/*.test.js`):** **`652 / 652` passed** (`0` failed, `0` skipped — up from `650 / 650`).
- **Production dependency audit (`npm audit --omit=dev`):** `found 0 vulnerabilities`.

---

## 3. Limitations & Boundaries

- Tests use mocked `UserPaper.findOne` rather than a live MongoDB instance.
- All boundaries preserved: no category deletion, pagination, metadata editing, reminder history, auth/identity/storage/schema/infrastructure/CSP/Phase C changes, and no Git staging/commits.
