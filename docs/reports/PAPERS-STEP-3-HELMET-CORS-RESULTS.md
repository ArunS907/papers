# Papers Standalone Security Remediation — Step 3 Results (Helmet & CORS)

**Date:** 2026-12-03  
**Workspace:** `C:\Users\arung\Documents\Papers-Extraction`  
**Baseline Plan:** `docs/reports/PAPERS-STANDALONE-SECURITY-REMEDIATION-PLAN-R2.md` (Step 3)  
**Scope:** Mount Helmet (CSP disabled for Stage 1), remove permissive default `cors()` for verified same-origin architecture, and add/update regression tests.

---

## 1. Files Inspected & Modified

### Inspected (Read-Only)
- `server.js`, `server/config/environment.js`, `server/config/session.js`, `server/routes/authRoutes.js`
- `public/js/utils/api.js`, `public/js/pages/login.js`, `public/js/pages/*.js`
- `vercel.json`, `docs/architecture/current-state.md`
- `tests/render-startup.test.js`, `tests/session-store.test.js`, `tests/oauth-state.test.js`, `tests/development-identity.test.js`

### Modified / Created
| File | Action | Before SHA-256 | After SHA-256 |
|---|---|---|---|
| `server.js` | Modified | `C8C3D8C90C5AA5971CEC7EE1C5CA9F866E7125151D8999809A5D2E59757898F9` | `A5BCA70B6BE99A5FCF487C5430D9F8C01B42704239E6A14A5F010299F363C610` |
| `tests/render-startup.test.js` | Modified *(mock stub `cors` -> `helmet`)* | `44848278F74E961EC3594FA009F3143F3E9A7C5FDCD0A4242EAF41AF80866474` | `DEA6D2F6945F4CC3C3B1285FB5FB468E24D3F243C096F02C8A42450AC78FB3BE` |
| `tests/session-store.test.js` | Modified *(mock stub `cors` -> `helmet`)* | `45D51889A562802E04CB316588983840D2F12CC4480532B1C1F5FFCC8510F0CF` | `F8537EE07DE71F89DF63821C75EE5BB40981DB7F10E7DA6A7F07073DDAAE397E` |
| `tests/security-headers-cors.test.js` | Created | *(new)* | `9EF22B07F979D2ED90C4BCA05BDD900B0A9D55901FEC8E8501F241509726835D` |
| `docs/reports/PAPERS-STEP-3-HELMET-CORS-RESULTS.md` | Created | *(new)* | *(see delivery summary)* |

- `package.json` (`DF0489650C16F12EA56E0A543F69CC9A885CA9C1790DA35DC51D9E98D546D849`) and `package-lock.json` (`2FACC26CBC26FB2E618A974A603D1DE2CB57ADFA4943F8D82B6E0A8EAF8D9F65`) remain unchanged.

---

## 2. Same-Origin Architecture Evidence (Option 1)

1. `server.js:41` serves `public/` directly from the same Express process (`app.use(express.static(path.join(__dirname, "public")))`).
2. `public/js/utils/api.js:7–9, 14, 28` enforces same-origin API requests (`if (target.origin !== window.location.origin || !target.pathname.startsWith('/api/')) throw ...`) and sets `credentials: 'same-origin', mode: 'same-origin'`.
3. All frontend scripts (`category.js`, `dashboard.js`, `library.js`, `login.js`, `manageCategories.js`, `paperDetails.js`) use relative `/api/...` paths.
4. `vercel.json` configures a single Express deployment (`"framework": "express"`), and `docs/architecture/current-state.md:34` confirms same-origin operation.
5. **Decision:** Option 1 implemented — removed `const cors = require('cors')` and `app.use(cors())` from `server.js`. Requests with an `Origin` header no longer receive `Access-Control-Allow-Origin` or `Access-Control-Allow-Credentials`.

---

## 3. Helmet Configuration & Headers

- **Configuration in `server.js`:** `app.use(helmet({ contentSecurityPolicy: false }));`
- **Verified headers on responses:**
  - `x-content-type-options: nosniff`
  - `x-frame-options: SAMEORIGIN`
  - `referrer-policy: no-referrer`
  - `cross-origin-opener-policy: same-origin`
  - `x-powered-by`: removed (`undefined`)
- **CSP confirmation:** `content-security-policy` and `content-security-policy-report-only` are **not** emitted (`undefined`), preserving inline scripts and external font/icon CDNs until CSP Stage 2.
- **Google OAuth compatibility:** `public/js/pages/login.js:11` and `server/routes/authRoutes.js:18–38` use top-level same-tab navigation (`window.location.href = '/api/auth/google'` and HTTP `302` redirects), not `window.open()` popups, so `Cross-Origin-Opener-Policy: same-origin` does not break OAuth redirects.

---

## 4. Verification Results

- **Targeted Step 3 tests (`node --test tests/security-headers-cors.test.js`):** `2 / 2` passed (`0` failed).
- **OAuth / Session / CSRF regression tests (`node --test tests/oauth-state.test.js tests/session-store.test.js tests/render-startup.test.js tests/development-identity.test.js`):** `50 / 50` passed (`0` failed).
- **Full offline test suite (`node --test tests/*.test.js`):** **`633 / 633` passed** (`0` failed, `0` skipped).
- **Production dependency audit (`npm audit --omit=dev`):** `found 0 vulnerabilities`.

---

## 5. Limitations, Unverified Behavior & Scope Confirmation

- **Offline OAuth scope:** Google OAuth routes (`/api/auth/google`, `/api/auth/google/callback`) were verified with offline stubs/redirects, **not** against Google's live OAuth servers.
- **No out-of-scope changes:** `package.json`, `package-lock.json`, `server/config/environment.js`, handoff secrets, health/readiness endpoints, error handlers, rate limiting, database models, frontend files, and Parent Identity Assertion / revocation prototype files were untouched. No Git commits, pushes, or deployments occurred.
