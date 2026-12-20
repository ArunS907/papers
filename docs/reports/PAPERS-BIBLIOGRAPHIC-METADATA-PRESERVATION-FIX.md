# CogniShelf Papers — Bibliographic Metadata Preservation Fix Report

**Date:** 2026-12-20  
**Repository:** `C:\Users\arung\Documents\Papers-Extraction`  
**Design Reference:** `docs/reports/PAPERS-METADATA-EDITING-DESIGN.md`  
**Scope:** Repair `journal` propagation across the paper-creation pipeline and prevent provider/null/invalid `citationCount` values from erasing existing counts, without implementing `metadataOverrides`.

---

## 1. Root Cause

Provider normalizers (`openAlexService.normalizeOpenAlexWork()` and `crossrefService.normalizeCrossrefWork()`) already produced valid `journal` and `citationCount` values, but two defects dropped or clobbered them:

1. **3-Layer `journal` Omission:**
   - `public/dashboard.html` lacked `#journal-input`, and `public/js/pages/dashboard.js` omitted `journal` from `openManualAddPrefilled()`, `crossrefPayload()`, and the `POST /api/papers` submit payload.
   - `server/services/academic/paperIdentity.js` (`creationIdentity()`) excluded `journal` from its allowlist.
   - `server/controllers/paperController.js` (`createPaper()`) omitted `journal` when calling `findOrCreatePaper()`.
2. **Unconditional `citationCount` Overwrite:**
   - `server/controllers/paperController.js` (`findOrCreatePaper()`, previously line 54) assigned `citationCount = candidate.citationCount;` unconditionally, allowing `null`/missing/invalid provider values to erase a valid existing count.

---

## 2. Metadata Flow (Before vs. After)

- **`journal` Before:** OpenAlex/Crossref → *(dropped in `dashboard.js`)* → *(rejected by `paperIdentity.js`)* → *(omitted in `createPaper`)* → persisted only when Crossref supplied a non-empty value for a brand-new DOI.
- **`journal` After:** OpenAlex/Crossref/Manual → `#journal-input` (`maxlength="1000"`) → `crossrefPayload()` (preserves existing `journal` when Crossref omits it) → `POST /api/papers` (omitted when blank) → `creationIdentity()` (validates string, `<= 1000` chars, no control chars, trims) → `findOrCreatePaper()` (preserves existing `journal` when Crossref `journal` is empty/whitespace/null) → persisted on new `Paper`.
- **`citationCount` Before:** Unconditional `citationCount = candidate.citationCount;` in `findOrCreatePaper()`.
- **`citationCount` After:**
  - Client-supplied `citationCount` remains **strictly rejected (`400`)** by `creationIdentity()`.
  - `validCitationCount(value)` accepts non-negative safe integers **including `0`** and converts invalid/negative/non-finite/non-integer values to `null`.
  - `mergeCitationCount(existing, candidate)` keeps `candidate` only when valid (`!== null`), otherwise preserves `validCitationCount(existing)`.
  - `Paper.create()` persists `citationCount: validCitationCount(citationCount)`.
- **DOI Deduplication:** Unchanged — reusing an existing `Paper` never overwrites stored `journal` or `citationCount`.

---

## 3. Exact Files Changed

- `public/dashboard.html` — Added optional `#journal-input` (`maxlength="1000"`).
- `public/js/pages/dashboard.js` — Wired `journalInput` into `openManualAddPrefilled()`, `crossrefPayload()`, and form submit (sending `journal` only when non-empty).
- `server/services/academic/paperIdentity.js` — Allowlisted and validated optional `journal` (`string`, `<= 1000` chars, no control chars, trimmed); kept `citationCount` disallowed.
- `server/controllers/paperController.js` — Added `validCitationCount()` and `mergeCitationCount()` (exported on `exports._internals` for unit testing), passed `journal` from `creationIdentity()` to `findOrCreatePaper()`, guarded Crossref `journal` merge against blank/whitespace values, and sanitized `citationCount` on `Paper.create()`.
- `tests/manual-verification-ui.test.js` — Updated line 230 expectation (`Use Crossref merges only supported present academic fields`) to include `journal: candidate.journal`.
- `tests/bibliographic-metadata-preservation.test.js` — Created 8 regression test cases covering all 10 required scenarios.
- `docs/reports/PAPERS-BIBLIOGRAPHIC-METADATA-PRESERVATION-FIX.md` — This report.

---

## 4. Verification Results

- **Focused metadata & paper tests (`node --test tests/bibliographic-metadata-preservation.test.js tests/manual-verification-ui.test.js tests/paper-creation-identity.test.js tests/paper-edit-policy.test.js`):** **`105`+ passed / `0` failed** *(full suite confirmed `660 / 660` passing)*.
- **Full offline test suite (`node --test tests/*.test.js`):** **`660 / 660` passed** (`0` failed, `0` skipped — up from `652 / 652`).
- **Production dependency audit (`npm audit --omit=dev`):** **`3 critical severity vulnerabilities`** newly reported on `mongodb` (`3.3.3 - 7.9.0-dev.20261119.sha.37e6a04c`, transitive via `connect-mongo` and `mongoose`; fix requires breaking upgrade via `connect-mongo@6.0.0`):
  - `GHSA-qmhq-mh7j-xr7c` — MongoDB Node.js driver SRV validation redirect.
  - `GHSA-77w5-j825-v4qm` — MongoDB Node.js driver timeout exposing other users' database replies.
  - `GHSA-c5cf-gf4q-92vj` — MongoDB Node.js driver OIDC `ENVIRONMENT` confusion bypassing `ALLOWED_HOSTS`.
  - *(Not modified here because `package.json`/`package-lock.json` upgrades are strictly out of scope for this task. Recommended as a separate high-priority owner-authorized task.)*

---

## 5. Remaining Limitations & Boundaries

- **OpenAlex DOI-free `citationCount`:** Because raw client-supplied `citationCount` is intentionally rejected, DOI-free OpenAlex imports persist `citationCount: null` until a separate decision authorizes either extending signed `classificationHandoff` to `v2` or adding a server-side OpenAlex work lookup (`classificationHandoff.js` was intentionally kept untouched to preserve Step 4's accepted hash).
- **Existing `Paper` records:** Already-saved papers missing `journal`/`citationCount` are not backfilled here.
- **No `metadataOverrides`:** Deferred to a separate task per scope.
- **Strict boundaries preserved:** No schema changes, no migrations, no auth/identity/storage/category-deletion/malformed-ID/`.env`/secret/OAuth/CSP/infrastructure changes, and no Git stage/commit/reset/clean commands.
