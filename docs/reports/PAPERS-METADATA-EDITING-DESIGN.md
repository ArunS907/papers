# CogniShelf Papers — Paper Metadata Editing Design

**Date:** 2026-12-20  
**Repository:** `C:\Users\arung\Documents\Papers-Extraction`  
**Audit Reference:** `docs/reports/PAPERS-PRODUCT-FUNCTIONAL-COMPLETENESS-AUDIT.md` (Finding `P1-1`)  
**Task Type:** READ-ONLY Architecture, UX & API Design — **NO code, test, schema, or frontend changes made**

---

## 1. Executive Summary

To resolve `P1-1` without violating multi-user data integrity, DOI verification invariants, or existing edit-policy tests (`tests/paper-edit-policy.test.js`), this design recommends:

1. **Editing Model — Option C (Personal Metadata Overrides on `UserPaper`):** Keep shared `Paper` documents **immutable** on user edits and add an optional, strictly validated `metadataOverrides` subdocument on `UserPaper` for editable bibliographic fields (`title`, `authors`, `publicationDate`, `journal`, `url`, `abstract`). Users can reset any overridden field back to the canonical `Paper` value.
2. **Authoritative Fields Stay Read-Only:** `doi`, `citationCount`, `source`, `externalId`, and `academicClassification` remain non-overridable. Changing or adding a `doi` requires a separate future verify/relink workflow rather than an in-place edit.
3. **API Compatibility:** Preserve `PUT /api/papers/:id` strictly for existing personal fields (`category`, `tags`, `readingStatus`, `notes`), and introduce dedicated `PATCH /api/papers/:id/metadata-overrides` (with optional optimistic concurrency via `expectedUpdatedAt` / `If-Match` returning `409`).
4. **Citation Metadata Fix (`journal` & `citationCount`):** Close the 3-layer omission (`dashboard.js`, `paperIdentity.js`, `paperController.js`), fix the unconditional `citationCount` overwrite at `paperController.js:54`, and avoid trusting unverified client-supplied `citationCount` on shared `Paper` records.

---

## 2. Current Architecture & Verified Field Classification

### 2.1 Verified Implementation State
- **`server/models/Paper.js` (lines 28–46):** Shared canonical record (one document per real-world paper, non-unique indexes on `doi: 1` and `title: 1`). Stores `title`, `authors`, `abstract`, `doi`, `publicationDate`, `journal`, `url`, `citationCount`, `source`, `externalId`, `academicClassification`, and `createdAt`.
- **`server/models/UserPaper.js` (lines 6–26):** Per-user library record (unique index `{ userId: 1, paperId: 1 }`). Stores `userId`, `paperId`, `readingStatus`, `category`, `tags`, `dateAdded`, `dateStarted`, `dateRead`, `personalNotes`, and unused `pdfReference`. Has no `timestamps: true` (`updatedAt` not currently present) and no override fields.
- **`server/controllers/paperController.js` (lines 188–258):** `updatePaper` strictly allows only `['category', 'tags', 'readingStatus', 'notes']`. Any shared, system, or unknown field returns `400` with zero partial writes. `tests/paper-edit-policy.test.js:49` enforces a `Proxy` that throws if `Paper` is accessed at all during edits.
- **`public/paper-details.html` & `public/js/pages/paperDetails.js`:**
  - `titleInput` is an `<h2>` (`paper-details.html:122`); `authorInput`, `doiInput`, and `urlInput` are `<output>` elements (`lines 125, 188, 191`); `abstractInput` and `pubdateInput` are permanently `disabled` controls (`lines 146, 185`).
  - `journal` and `citationCount` are returned by `shapeEntry()` (`paperController.js:82, 85`) but are **never rendered** on `paper-details.html` or `paperDetails.js`.
  - No unsaved-change protection (`beforeunload` or Cancel confirmation) currently exists.
  - `paperDetails.js:461–518` sends only `{ category, readingStatus, tags, notes }` to `PUT /api/papers/:id`.
- **`server/routes/paperRoutes.js`:** All routes sit behind `router.use(ensureResearchAuthenticated, requireResearchIdentity)` (`line 9`) and global `/api` `csrfProtection` (`server.js:54`).

### 2.2 Field Classification Matrix

| Category | Fields | Current Storage |
|---|---|---|
| **1. Shared Bibliographic Metadata** | `title`, `authors`, `publicationDate`, `journal`, `url`, `abstract`, `doi` | `Paper` (immutable after creation) |
| **2. User-Specific Library Records** | `category`, `readingStatus`, `tags`, `personalNotes` (`notes`), `pdfReference` *(unused)* | `UserPaper` (per-user) |
| **3. External-Provider Metadata** | `citationCount`, `academicClassification` (`domain`, `field`, `subfield`, `primaryTopic`, `topics`), `externalId` (e.g., OpenAlex work ID), `source` (`'manual' \| 'openalex' \| 'crossref' \| 'semanticscholar'`) | `Paper` (provider/server-sourced) |
| **4. Derived / System-Maintained Fields** | `_id` (`id`), `paperId`, `userId` (future `ownerId`), `createdAt`, `dateAdded`, `dateStarted`, `dateRead`, `__v` | `Paper` / `UserPaper` (server-managed) |

---

## 3. Editing Model Evaluation

| Criterion | A. Edit Shared `Paper` Directly | B. Edit Only Existing `UserPaper` Fields | C. Personal `metadataOverrides` on `UserPaper` *(Recommended)* |
|---|---|---|---|
| **Data Integrity** | Poor — edits corrupt shared canonical record | High (no shared mutation) | High — canonical `Paper` stays untouched; overrides isolated per user |
| **Multi-User Impact** | High risk — User A edits User B's title, URL, or abstract | None | None — User A's override never affects User B |
| **Duplicate-Paper Handling** | Poor — mutating `title`/`authors`/`doi` breaks `hasMetadataConflict` and DOI dedup | Unchanged | Safe — `Paper` identity used by `findOrCreatePaper` remains canonical |
| **DOI & External ID Consistency** | Poor — enables DOI hijacking or metadata drift vs `source` | Safe | Safe — `doi`, `externalId`, `source`, `academicClassification`, `citationCount` stay canonical |
| **Search Indexing & Metadata Refresh** | Overwrites provider refreshes or gets clobbered by refreshes | Unchanged | Clean — future provider refreshes update `Paper` without destroying user overrides; UI can show/reset overrides |
| **Ownership & Authorization** | Violates ownership boundary (`Paper` has no `userId`) and breaks `tests/paper-edit-policy.test.js:49` | Preserved | Preserved — `UserPaper` is strictly scoped by `userId` / future `ownerId` |
| **User Problem (`P1-1`) Solved?** | Yes (unsafely) | **No** — users still cannot fix typos, URLs, journals, or abstracts | **Yes** — safely solves manual typos, missing URL/journal/abstract |
| **Future CogniShelf Parent Integration** | Conflicts with shared module record isolation | Compatible | Fully compatible — overrides live inside the user-owned `UserPaper` record scoped by `ownerId` |

### Recommendation & Reasoning
**Select Option C — Personal `metadataOverrides` on `UserPaper`.**
- Solves `P1-1` for both `manual` and provider-imported entries (even when two users share a `Paper` document, each user controls their own display corrections).
- Preserves the repository's strict invariant (`tests/paper-edit-policy.test.js:49`: shared `Paper` is never touched during user edits).
- Avoids a destructive "fork `Paper` on edit" design that would orphan duplicates, complicate `doi` lookups, and break `Paper` deduplication.
- Note: A potential future enhancement could let *unshared* `source: 'manual'` papers with a single owner migrate, or remain permanently override-based for simplicity and consistency. Keeping one uniform override model avoids leaking multi-user existence (knowing whether another user also saved the same `Paper` would be an information-disclosure side channel).

---

## 4. Field-Level Editing Design & Validation Rules

| Field | Editing Policy | Validation / Normalization | Max Length / Bounds | Empty / Null Behavior |
|---|---|---|---|---|
| **Title** | Personal override | Trim, collapse no internal meaning, reject control chars (`[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]`), non-empty when overriding | `1..2000` chars *(matches `metadataComparison.js:3`)* | `null` clears override (reverts to canonical); `""` / whitespace rejected with `400` |
| **Authors** | Personal override | Accept `string[]` (or comma-separated string normalized to array on UI before submit), trim entries, drop blanks, reject empty list & control chars | `1..50` authors, each `1..200` chars *(matches `metadataComparison.js:3`)* | `null` clears override; `[]` or all-blank rejected with `400` |
| **DOI** | **Read-only** | Canonical lowercase `10.xxxx/...` via `normalizeDoi()` | Per `doi.js` | Never editable via override; requires separate future verify/relink flow |
| **URL** | Personal override | Trim; allow `http:` / `https:` only (`new URL()`), reject control chars and embedded `username`/`password` *(matches `paperDetails.js:257–263` & `profile.js:18`)* | `<= 2048` chars *(OpenAlex max 4096; 2048 bounds form input)* | `""` sets override to blank (hides broken link); `null` clears override (reverts to canonical) |
| **Abstract** | Personal override | Trim; allow `\n`, `\r`, `\t`; reject other ASCII control chars (`[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]`) | `<= 50000` chars *(matches `openAlexService.js:122` & `crossrefService.js:25`)* | `""` stores blank override; `null` clears override |
| **Journal** | Personal override | Trim, reject control chars | `<= 1000` chars *(matches `openAlexService.js:136`)* | `""` stores blank override; `null` clears override |
| **Publication Date / Year** | Personal override | Trim, reject control chars; validate calendar date when matching `/^\d{4}(?:-\d{2}){0,2}$/` *(reuse `metadataComparison.js:110–116` logic)* | `<= 64` chars *(matches `metadataComparison.js:3`)* | `""` stores blank override; `null` clears override |
| **Citation Count** | **Refreshed only from external providers** | Non-negative safe integer or `null` *(matches `openAlexService.js:147`, `crossrefService.js:94`)* | `0..Number.MAX_SAFE_INTEGER` | `null` when unknown; never user-editable |
| **OpenAlex ID (`externalId`)** | **Read-only** | Validated OpenAlex work URI / Crossref DOI | `<= 2048` chars | Omitted when absent |
| **Crossref Metadata (`source`, `academicClassification`)** | **Read-only / provider-refreshed** | Signed handoff on creation (`classificationHandoff.js`) & `validClassification()` | Existing `classificationSchema` | Omitted when absent |
| **Reading Status** | Editable (`UserPaper`) | Enum `['to-read', 'in-progress', 'completed', 'dnf', 'dropped']` | Enum only | Required; default `'to-read'` |
| **Date Read** *(and Date Started)* | **Read-only (server-managed)** | UTC `Date` set on status transition *(see Section 10 regarding clearing `dateRead` on status rollback — `P2-3`)* | `Date` | `null` until reached |
| **Personal Notes** | Editable (`UserPaper`) | String; preserve line breaks; reject NUL/control chars | Recommended `<= 50000` chars *(currently unbounded)* | `""` clears notes |
| **Tags** | Editable (`UserPaper`) | `string[]` or comma-separated string; trim, drop blanks, deduplicate case-insensitively | Recommended `<= 50` tags, `<= 64` chars each *(currently unbounded)* | `[]` clears tags |
| **Category** | Editable (`UserPaper`) | Trim, non-empty string *(align with `MAX_CATEGORY_LENGTH = 80` from category deletion hardening)* | `1..80` chars | Required; cannot be empty/`null` |

> **Security Note (No HTML Execution):** All overridden strings (`title`, `authors`, `journal`, `abstract`, `publicationDate`) must continue to be rendered strictly via `textContent` / `.value`, and `url` must continue passing `savedUrlLink()` (`http:`/`https:` only, `rel="noopener noreferrer"`). Note that `AcademicVisuals` cover rendering should continue ignoring untrusted provider/override text for SVG geometry/attributes (matching existing `ui-refinement.test.js` invariants).

---

## 5. UX Design (Consistent With Existing Design System)

Built strictly on existing `paper-details.html`, `style.css`, and `paper-details.css` patterns (`paper-hero`, `paper-detail-panel`, `field`, `btn-brass`, `btn-ghost`, `ticket-footnote`, `error-note`, `role="alert"` / `role="status"`):

1. **Edit Entry Point:**
   - Keep **"Edit your details"** (`#edit-btn`) for personal fields (`category`, `readingStatus`, `tags`, `notes`) inside **Your details**.
   - Add a clearly distinct secondary action inside the **Paper details** panel (`.paper-academic-details`): **"Edit paper info"** (`#edit-metadata-btn`, `.btn-ghost`), keeping personal notes editing fast and uncluttered while making bibliographic correction clearly discoverable.
   - Surface `journal` and `citationCount` (read-only fact row: e.g., `"Journal"` and `"Citations (Crossref/OpenAlex)"` — hidden when empty/`null`) in **Paper details** so users can see the newly preserved fields.
   - For any field with an active override, display a subtle `.ticket-footnote` badge (e.g., `"Edited locally"`) and a **"Reset to original"** button next to it when in edit mode.
2. **Editable Fields & Layout:**
   - In **Paper info** edit mode, swap read-only displays for standard `.field` / `.form-control` inputs inside `.paper-academic-details` (and inline modal or expanded form section for `title`, `authors`, `publicationDate`, `journal`, `url`, `abstract`).
   - Show `DOI`, `Source`, and `Citations` as read-only `<output>` fields with a short `.ticket-footnote`: `"DOI and citation counts are managed from verified sources and cannot be edited here."`
   - Show a compact note for `title`/`authors`/`abstract`: `"Changes apply only to your library; the shared record is preserved."`
3. **Save / Cancel Behavior:**
   - Dedicated **Save paper info** (`.btn-brass`) and **Cancel** (`.btn-ghost`) controls with busy state (`disabled`, `"Saving…"`).
   - **Cancel** checks for unsaved edits: if dirty, prompt via an inline confirmation (no native `alert()`/`confirm()`) or revert on second click / modal confirm.
   - **Success:** Exit edit mode, refresh rendered hero, cover, abstract disclosure, author disclosure, `openPaperLink`, and show a polite `role="status"` inline confirmation (`"Paper details saved to your library."`).
4. **Validation & Error Feedback:**
   - Client-side supplementary validation matching server bounds (`aria-invalid="true"` + inline error text linked via `aria-describedby` and focus moved to first invalid field).
   - Server `400` field errors displayed inline inside `#metadata-error-note` (`role="alert"`) without losing user input.
   - `409 METADATA_EDIT_CONFLICT` shows an inline message: `"This paper was updated in another tab. Refresh to review the latest version before saving."`
   - `401` redirects cleanly to sign-in (`/`).
5. **Unsaved-Change Protection:**
   - Track `isMetadataDirty` (comparing normalized draft values against `originalData`).
   - Register a `beforeunload` handler **only** while either personal or metadata edit mode is dirty, and remove it immediately on Save or Cancel.
6. **Mobile Layout & Accessibility:**
   - Stack inputs single-column (`width: 100%`) inside the existing `.paper-detail-panel` mobile layout; keep **Save** / **Cancel** full-width with adequate tap target height (`>= 44px`).
   - Ensure every input has an explicit `<label for="...">` (do not rely on placeholder-only labels).
   - Preserve keyboard focus: clicking **"Edit paper info"** focuses the first input (`title`); closing/saving/canceling returns focus to `#edit-metadata-btn`; `Escape` exits edit mode only when clean (or opens discard confirmation when dirty).

---

## 6. API & DTO Proposal

### 6.1 Preserve Existing Endpoint (Zero Breaking Change)
- **`PUT /api/papers/:id`**: Remains strictly `['category', 'tags', 'readingStatus', 'notes']`. All 20+ forbidden-field regression tests in `tests/paper-edit-policy.test.js` remain unchanged and green.

### 6.2 New Endpoint for Personal Metadata Overrides
- **`PATCH /api/papers/:id/metadata-overrides`**
  - **Middleware:** `ensureResearchAuthenticated`, `requireResearchIdentity`, `csrfProtection` (already mounted on `/api`).
  - **Pre-query ID validation:** Reject non-24-hex `:id` with `404 { error: 'Paper not found in your library.' }` (matching `getPaperById` and `updatePaper`).
  - **Request Body (strict allowlist):**
    ```json
    {
      "title": "Optional string (1..2000) or null to reset",
      "authors": "Optional string[] (1..50 items, 1..200 chars) or null to reset",
      "publicationDate": "Optional string (<=64) or null to reset",
      "journal": "Optional string (<=1000) or null to reset",
      "url": "Optional http(s) URL (<=2048) or '' or null to reset",
      "abstract": "Optional string (<=50000) or '' or null to reset",
      "expectedUpdatedAt": "Optional ISO-8601 UTC timestamp for optimistic concurrency"
    }
    ```
    - Reject unknown keys (`doi`, `citationCount`, `source`, `externalId`, `academicClassification`, `userId`, `paperId`, `_id`, `__proto__`, etc.) with `400 { code: 'READ_ONLY_FIELD', error: '...' }` and **zero partial saves**.
    - Reject non-plain objects, arrays, or `null` body with `400`.
    - Semantics: **omitted key** = leave unchanged; **`null`** = remove override (revert to canonical `Paper` value); **valid value** = set/update override.
  - **Optional Reset Endpoint (convenience, optional):** `DELETE /api/papers/:id/metadata-overrides` resets all overrides for the caller's entry in one step.
  - **Response DTO (`GET /api/papers`, `GET /api/papers/:id`, `PUT /api/papers/:id`, `PATCH /api/papers/:id/metadata-overrides`):**
    - Top-level effective fields remain backwards-compatible (`title`, `author`, `publicationDate`, `journal`, `url`, `abstract`, `doi`, `citationCount`, etc.), computed as `override ?? canonical`.
    - Add optional metadata-provenance fields (for detail UI only; lightweight):
      ```json
      {
        "metadataOverrides": { "journal": "Nature Physics" },
        "canonicalMetadata": {
          "title": "...", "author": "...", "publicationDate": "...",
          "journal": "...", "url": "...", "abstract": "..."
        },
        "overriddenFields": ["journal"],
        "updatedAt": "2026-12-20T05:12:00.000Z"
      }
      ```
    - *(Alternative for `GET /api/papers` list payload size: include `canonicalMetadata` only on `GET /api/papers/:id` and `PATCH .../metadata-overrides`, keeping list payloads compact.)*
  - **Ownership & Authorization:** Lookup strictly via `UserPaper.findOne({ _id: req.params.id, userId: getResearchSubjectId(req) }).populate('paperId')`. Other users' IDs, unknown IDs, shared `Paper` IDs, and malformed IDs all return the identical `404 { error: 'Paper not found in your library.' }`.
  - **Optimistic Concurrency:** Enable `{ timestamps: true }` on `UserPaper` (or compare `updatedAt`). When `expectedUpdatedAt` is supplied and differs from the stored `entry.updatedAt`, execute a conditional atomic update (`findOneAndUpdate({ _id, userId, updatedAt: expected }, ...)`): return `409 { code: 'METADATA_EDIT_CONFLICT', error: 'This paper was modified elsewhere. Refresh and try again.' }` if no document matches.
  - **Error Semantics:**
    - `400` (`INVALID_METADATA_OVERRIDE` / `READ_ONLY_FIELD`): invalid type/length/URL/date, empty `title`/`authors`, or disallowed key.
    - `401`: unauthenticated.
    - `403`: missing/invalid CSRF token.
    - `404`: malformed, missing, shared-Paper, or cross-user ID (or missing backing `Paper`).
    - `409` (`METADATA_EDIT_CONFLICT`): stale `expectedUpdatedAt`.
    - `500`: sanitized unexpected error (no stack traces or DB internals).

---

## 7. Citation Metadata Correction (`journal` & `citationCount`)

### 7.1 Root Cause Analysis
Inspecting the full `POST /api/papers` pipeline reveals **both a 3-layer omission and a shared-record overwrite policy bug**:

1. **Simple Omission (3 layers — `journal` and `citationCount` dropped before `findOrCreatePaper`):**
   - **Frontend (`public/js/pages/dashboard.js`):**
     - `openManualAddPrefilled()` (`lines 387–407`) never copies `result.journal` into the form (and `public/dashboard.html` has no `#journal-input` field).
     - `crossrefPayload()` (`line 169`) merges only `["title", "doi", "publicationDate", "url", "abstract"]` — omitting `journal` even though `showConflict()` displays `metadata.journal` at `line 199`!
     - Form submit (`lines 529–540`) never sends `journal` (or `citationCount`).
   - **Validation (`server/services/academic/paperIdentity.js:10`):**
     - `creationIdentity()` allowlists `['title', 'author', 'publicationDate', 'category', 'readingStatus', 'doi', 'tags', 'url', 'abstract', 'notes', 'source', 'classificationHandoff']` — neither `journal` nor `citationCount` is permitted.
   - **Controller (`server/controllers/paperController.js:112`):**
     - `createPaper` calls `findOrCreatePaper({ title, authors, doi, publicationDate, url, abstract, academicClassification }, req, res)` — omitting `journal` and `citationCount`, even though `findOrCreatePaper` (`lines 15, 51, 54, 65, 68`) already accepts and persists both fields.
2. **Shared-Record Overwrite Bug (`server/controllers/paperController.js:54`):**
   - Lines `48–53` preserve prior values with `||` (e.g., `journal = candidate.journal || journal`), whereas line `54` writes:
     ```js
     citationCount = candidate.citationCount;
     ```
     If Crossref returns `citationCount: null` (missing `is-referenced-by-count`), it unconditionally overwrites any prior non-null `citationCount` with `null`!
3. **Not a Normalization Issue:** Both `openAlexService.normalizeOpenAlexWork()` (`lines 144, 147`) and `crossrefService.normalizeCrossrefWork()` (`lines 88, 94–95`) already normalize `journal` and `citationCount` cleanly.

### 7.2 Recommended Correction (No Overwriting Richer Metadata)
1. **For `journal`:**
   - Add an optional `#journal-input` field (`maxlength="1000"`) in `public/dashboard.html`, prefill it in `openManualAddPrefilled()`, include `"journal"` in `crossrefPayload()` (`line 169`), and send it in `POST /api/papers`.
   - Allowlist optional `journal` (`typeof === 'string'`, `<= 1000` chars, no control chars) in `paperIdentity.creationIdentity()` and pass it to `findOrCreatePaper()`.
   - In `findOrCreatePaper()`, keep `journal = candidate.journal || journal` so an empty Crossref `container-title` never wipes an OpenAlex/manual `journal`.
2. **For `citationCount` (Prevent Client Forgery):**
   - Do **not** accept raw client-submitted `citationCount` in `POST /api/papers` (because it is an authoritative provider metric on a shared `Paper` document and could be spoofed).
   - Fix `paperController.js:54` to `citationCount = candidate.citationCount ?? citationCount;` (never overwrite a non-null integer with `null`/`undefined`).
   - To preserve OpenAlex `citationCount` on DOI-free OpenAlex imports (or when Crossref lacks `is-referenced-by-count`), **either**:
     - **(Preferred)** Include optional `citationCount` and `journal` inside a **v2** signed `classificationHandoff` token (`server/services/academic/classificationHandoff.js`) — keeping Step 4's `CLASSIFICATION_HANDOFF_SECRET` and existing `v1` verification compatible during transition — **or**
     - Perform a bounded server-side lookup via `lookupOpenAlexWork()` (`openAlexService.js:78`) during creation when authorized.
3. **Existing Shared-Record Reuse Policy:**
   - Keep `findOrCreatePaper()`'s reuse behavior unchanged: returning `matches[0]` without overwriting an existing shared `Paper` with lower-quality or empty values. Any future "fill missing `journal`/`citationCount` on existing papers" should be a separate, provider-verified, non-destructive maintenance or explicit refresh job (similar to `scripts/backfillAcademicClassification.js`).

---

## 8. Migration Implications

- **No destructive migration required.** Adding optional `metadataOverrides` (default `undefined`) and `{ timestamps: true }` to `UserPaper` is purely additive and backwards-compatible with all existing documents.
- Existing `UserPaper` documents lacking `metadataOverrides` continue rendering canonical `Paper` fields seamlessly.
- Existing `UserPaper` documents lacking `updatedAt` simply omit `expectedUpdatedAt` checks until their first save after rollout (if `expectedUpdatedAt` is omitted, no false `409` occurs).
- No changes to `Paper` indexes, `doi`, or `userId` (`ownerId` Parent migration remains separate and deferred).

---

## 9. Test Plan (For Future Implementation Task)

1. **API & Policy Tests (`tests/paper-metadata-overrides.test.js`):**
   - Valid partial override updates only supplied field(s) and leaves `Paper` untouched (`Proxy` trap confirming zero `Paper` writes).
   - `null` resets a single field back to canonical `Paper` value; omitted fields remain unchanged; `""` clears nullable fields (`url`, `abstract`, `journal`, `publicationDate`) while `""`/`"   "` on `title` or `[]` on `authors` return `400`.
   - Forbidden keys (`doi`, `citationCount`, `source`, `externalId`, `academicClassification`, `userId`, `paperId`, `_id`, `__proto__`, `category`, unknown keys) return `400` with zero partial saves.
   - URL safety (`javascript:`, `data:`, `ftp:`, embedded credentials, control chars, `> 2048` chars) rejected with `400`.
   - Over-limit lengths (`title > 2000`, `authors > 50`, `author > 200`, `journal > 1000`, `abstract > 50000`, `publicationDate > 64`) and invalid calendar dates rejected with `400`.
   - Cross-user isolation, unknown ID, shared `Paper` ID, and malformed ID all return identical `404` (malformed ID triggers `0` DB queries).
   - Optimistic concurrency: stale `expectedUpdatedAt` returns `409 METADATA_EDIT_CONFLICT` without mutating DB.
   - CSRF protection enforced (`403` without `X-CSRF-Token`).
   - All existing tests in `tests/paper-edit-policy.test.js` continue passing unchanged.
2. **Citation Metadata Tests (`tests/paper-creation-identity.test.js`):**
   - OpenAlex/manual creation preserves `journal` (including in `crossrefPayload()` when Crossref `journal` is empty).
   - Forged client-supplied `citationCount` is rejected (`400`) on `POST /api/papers`.
   - `findOrCreatePaper` preserves non-null `citationCount` when Crossref returns `null`.
   - Reusing an existing `Paper` never overwrites richer metadata with blank/null values.
3. **Frontend / Browser Verification:**
   - Detail page renders `journal` and `citationCount` when present, shows `"Edited locally"` indicator for overridden fields, supports per-field reset, blocks unsafe URLs, enforces dirty-state Cancel/unload protection, and validates keyboard focus + mobile layout.

---

## 10. Risks & Unresolved Owner Decisions

1. **Duplicate/Search Drift:** A user who overrides `title` or `authors` on `UserPaper` may see their overridden title in Library/Details while duplicate detection (`findOrCreatePaper`) and OpenAlex handoff fingerprints still compare against canonical `Paper`. Confirm this distinction is acceptable (UI note mitigates confusion).
2. **`citationCount` Provenance Choice:** Choose between (a) extending the signed `classificationHandoff` token to `v2` (carries OpenAlex `journal` + `citationCount` with HMAC integrity, zero extra network call) vs. (b) leaving `citationCount` Crossref-only until a separate provider refresh feature exists.
3. **Display of `canonicalMetadata` in List vs Detail:** Confirm whether `GET /api/papers` should stay compact (effective values + `overriddenFields` only) and return `canonicalMetadata` only on `GET /api/papers/:id`.
4. **Pagination Interaction (`P1-3`):** Library/Category client-side search will automatically match overridden `title`/`author`; future server-side search/filter pagination (`P1-3`) must account for `metadataOverrides` fields when querying.
5. **Status Timestamp Policy (`P2-3`):** Decide separately whether switching `readingStatus` off `completed` should clear `dateRead` (kept out of scope for `P1-1`).
6. **Implementation Scope Ordering:** Confirm whether to fix `journal` + `citationCount` (`paperController.js` / `paperIdentity.js` / `dashboard.js`) first as a small standalone task before implementing `metadataOverrides`.

---

## 11. Boundaries & Verification

- **Read-Only Confirmed:** No application code, tests, schemas, frontend files, `.env`, secrets, OAuth, auth/identity, category deletion, or malformed-ID fixes were modified, and no files were staged, committed, reset, or cleaned in Git.
- **Deliverable:** `docs/reports/PAPERS-METADATA-EDITING-DESIGN.md` *(byte count, SHA-256 hash, and Git status verified in final command output)*.
