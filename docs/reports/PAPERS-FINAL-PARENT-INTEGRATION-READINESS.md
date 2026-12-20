# CogniShelf Papers — Final Parent Integration Readiness & Source Integrity Record

**Date:** 2026-12-20  
**Architecture Model:** Model C — Hybrid Transition (standalone operational; future Parent-owned auth & storage)  
**Parent Application Status:** Not yet implemented (`IDENTITY_PROVIDER=parent` remains fail-closed)

---

## 1. Readiness Assessment

Standalone Papers preserves clean, documented integration boundaries without speculative parent infrastructure:
- **Identity Contract:** `server/middleware/identityContext.js` + `server/services/authorization/moduleAuthorization.js` (canonical subject scoping via `getResearchSubjectId(req)`, ObjectId + UUIDv4 ownership helpers, unimplemented `parent` provider fails closed).
- **Storage Contract:** `server/config/storageAdapter.js` (connection ownership boundary; real Mongoose `useDb()` / session-store wiring awaits future Parent).
- **Acceptance Checklist:** Updated at `docs/architecture/papers-parent-integration-acceptance-checklist.md`.
- **New Standalone Endpoints Compatible With Parent Contract:**
  - `PATCH /api/papers/:id/metadata-overrides` (owner-scoped via `getResearchSubjectId(req)`, CSRF-protected)
  - `DELETE /api/papers/:id/metadata-overrides` (owner-scoped via `getResearchSubjectId(req)`, CSRF-protected)
  - `PATCH /api/reminders/:id/reopen` (owner-scoped via `getResearchSubjectId(req)`, CSRF-protected)
  - `GET /api/papers?page=&limit=...` (opt-in pagination, owner-scoped)
  - `GET /api/papers/search?q=&page=...` (pagination headers, rate-limited)

### Pending Decisions / Future Integration Work
- Freeze concrete Parent identity assertion profile & operational values (`D1–D16`, `CONS-004`).
- Legacy ObjectId-to-opaque-owner-ID migration & Decision 17 reconciliation.
- Wire `storageAdapter.js` real `connection.useDb(...)` + session store into startup.
- Update `externalRateLimit.js` for non-ObjectId `ownerId` and multi-instance shared store.
- Execute the 224 Parent Identity Assertion vectors and live cross-user isolation tests once Parent exists.
- Step 4 Phase C (`SESSION_SECRET` fallback retirement), Step 6B CSP browser audit, and standalone Atlas/Render staging (deferred).

---

## 2. Package Versions & Environment

- **Local Verification Runtime:** Node.js `v26.15.0` / npm `11.21.3` (`C:\Program Files\nodejs\node.exe`)
- **Target Deployment Runtime:** Node.js `22.x` *(unverified locally — external release gate)*
- **Key Production Dependencies (`npm ls mongoose connect-mongo mongodb`):**
  - `mongoose@9.13.6` (`^9.13.6`)
  - `connect-mongo@6.0.0` (`^6.0.0`)
  - `mongodb@7.9.1` (single deduped copy)
- **Audits:**
  - `npm audit --omit=dev`: `found 0 vulnerabilities`
  - `npm audit`: `3 moderate severity vulnerabilities` (dev-only: `minimatch` via `nodemon`, `semver`)
- **Test & Verification Totals:**
  - `node --test tests/*.test.js`: **671 / 671 pass** (`0` fail, `0` skipped, `4061.35ms`)
  - Headless Chrome E2E (mocked Express backend): **13 / 13 pass** (`0` console errors, `0` page errors, `0px` mobile overflow)
  - `npm run build`: N/A (only `start` and `dev` scripts exist in `package.json`)

---

## 3. Source Integrity Record (SHA-256 & Byte Counts)

All hashes computed directly via PowerShell `Get-FileHash -Algorithm SHA256` on 2026-12-20.

| File | Bytes | SHA-256 |
|---|---|---|
| `server/models/UserPaper.js` | 1590 | `9EA906E1330CD58559EB1F65A5036147E6E6975EF31AD13A708EA10748EFDA85` |
| `server/controllers/paperController.js` | 26430 | `EB76F13AC56AE3D059A97154D38E5C6B2EB0D91C2CC860C8F317C194290EB6F2` |
| `server/routes/paperRoutes.js` | 1114 | `F39D744ED564E375777737884B8E8827714048CC58BC3994E34BCD4A4BA2E8A9` |
| `server/services/academic/openAlexService.js` | 9023 | `E1E2A1328824840F7D89F2E17FC69B131532A572A280416C79B352D0C47CAFDD` |
| `server/services/academic/academicSearchService.js` | 1053 | `3C2FECBB85BED1234FB155BFEA193586680D917E22AC6F231D56A760CE0EEFDA` |
| `server/controllers/reminderController.js` | 6658 | `E856FF595AF6599AB8BEDC8F78B814872EE6DBC177398E0D2B774441BBAC11A8` |
| `server/routes/reminderRoutes.js` | 646 | `06A1FDCC6021912A239BBDA97F391CEBC4C1D7F32301FB97303D111264C3953C` |
| `public/js/utils/api.js` | 3065 | `66C23CE5BCBE1858A274D5A2F6A40C4A58DC4A99CE554D9B5EB53A4313ACCCEF` |
| `public/js/utils/reminders.js` | 17158 | `3BC88453F7A59704603D85AA00E42F57455EFACF97C26C6B4CB3D85745FE7E4F` |
| `public/paper-details.html` | 17527 | `0E42786A8258C8CC569B87D80E2072BF492BA116A67E46BB3BBEE8FAD5145A00` |
| `public/js/pages/paperDetails.js` | 32039 | `550004B50C8F1360B13027CC22DC6B6914BD41387012FA6AECE62B06F11043B6` |
| `public/library.html` | 6077 | `854206EFAF1C8864DDB6C6437D031059C4797487ED9BE73C9AFBE7E11D203A56` |
| `public/js/pages/library.js` | 17277 | `AA9298F39DD25B634734FCBBD5855B16AA4B097E913B645AD3C7B7C8E9138393` |
| `public/dashboard.html` | 16221 | `B6942309800E7D0A91FF998528F68676E876DEB4999DAEB15BA717740ED6357B` |
| `public/js/pages/dashboard.js` | 28177 | `238E975FDC27046702D80A3AF6CCA7596FB0D09F521A629C46F82B3C50C51312` |
| `public/js/pages/category.js` | 8287 | `5C1B403B77D9E38313AEE42575301C22214526EF3F2FADC3DDBEB696E633271A` |
| `public/js/pages/manageCategories.js` | 17157 | `C1BE9222217DC9F8EF53C8AE71E51BD702A77E87EF5F51E8905FD2AB31598ED4` |
| `public/css/paper-details.css` | 17029 | `02FBF89964E7D2B7CE25886589F29C46535B36FE61EB9C47A3AA342EC0144FF2` |
| `public/css/style.css` | 128860 | `52F10DD03DD1E70D508E86975ACB3960176C34FB971D8AB3639790EDC62B8064` |
| `tests/release-readiness-features.test.js` | 16721 | `9E4698DBF62B3974139B798F10BD57756B152FF28A5DDEDDC399F62ED1F37BD6` |
| `tests/academic-classification.test.js` | 16080 | `2394E4F30B33532E864C6470851A28DC694CA72035BFC39C7CBF5E7F3BEAE98E` |
| `tests/csrf.test.js` | 11641 | `FCA111504F5DD40F0F1675AED9019E3FD34E002ED2CBC90CD54BC119481D4B11` |
| `tests/doi-verification.test.js` | 18151 | `32EB36B889E2C673CC8B01E643B4F201D9BA1413EC49C2272918748C60A8F897` |
| `tests/external-rate-limit.test.js` | 12110 | `A1C45C7FC1C0CAD9BB6A2C4F940E74FD0EE6B25720AF14B0F71AD2B01DE54F4D` |
| `tests/paper-edit-policy.test.js` | 30238 | `CB5DA7707425E8A25E7F209F9C545594AA21267F4A0366E87329AC0FC84A9AE6` |
| `tests/reminders-api.test.js` | 11168 | `66AAD56596767081DCA67991A7998D4712CEFC7A855987D297633DE50F03DDB3` |
| `package.json` | 580 | `B80A21885EF1F7ED4C4B9B9BEE6D7B6362F7DBB6879ED326AA27BEB37C8701F3` |
| `package-lock.json` | 62734 | `6DD66CB462E43F5B7F415899A622D473E170393BA2DEBD4CEA1A298AC74C77AD` |
| `server/config/session.js` | 931 | `C3CFBE33AF45BED1D03315248481357E561E7434C290E6103B9BB922E07D098C` |
| `server/config/storageAdapter.js` | 2893 | `146D2DC0C25107E9787D4CCF2FB2A6A273FEFB48E2DF83E24630B9E7F5FAB5B5` |
| `server/middleware/identityContext.js` | 2635 | `4C0E531C60F9F6E5DFD02FE3AE7352AB52764203F3527B61E20906FD2AE319D6` |
| `server/services/authorization/moduleAuthorization.js` | 3653 | `99B642C091923F5F2152EDCE0D1B77A6BCB1F2ABE061024D578357418774A7B5` |
| `server.js` | 4238 | `8A16984DE078B909DD8160B75EF79C6F3E54DCA2DE659B56DBA87242B7532EFD` |

---

## 4. Git State & Preserved Untracked Work

- **No Git staging, commits, resets, checkouts, or cleans performed.**
- **Modified tracked files (`49` files):** `2031 insertions(+), 415 deletions(-)` across prior accepted remediation steps plus this release milestone.
- **Deleted files:** `0`.
- **Preserved untracked directories/files:** `README.md`, `docs/architecture/`, `docs/local-development.md`, `docs/operations/`, `docs/reports/` (all prior reports preserved untouched), `prototypes/`, `public/js/utils/settingsPopover.js`, `server/config/storageAdapter.js`, `server/middleware/identityContext.js`, `server/services/authorization/`, and prior untracked test files plus new `tests/release-readiness-features.test.js`.
