# Papers App — Standalone Security Remediation Design

**Date:** 2026-12-03  
**Workspace:** `C:\Users\arung\Documents\Papers-Extraction`  
**Baseline:** `docs/reports/PAPERS-APP-END-TO-END-COMPLETION-AUDIT-VERIFIED.md`  
**Scope:** Read-only technical remediation design for standalone Papers security & test portability. **No implementation authorization is implied.** All Parent Identity Assertion boundaries and Gate A/B/C decisions (`OD-04`–`OD-29`, `TI-*`) remain untouched.

---

## Workstream 1 — Dependency Security (`mongoose`, `body-parser`, `qs`)

| Package | Installed / Locked | Direct / Transitive & Path | Advisories & Severity | Patched Range | Fits Semver? | Potential Breaking Changes & Regression Tests | Minimal Remediation |
|---|---|---|---|---|---|---|---|
| `mongoose` | `8.24.4` (`package.json`: `"^8.5.0"`) | Direct (`papers@0.1.0 -> mongoose@8.24.4`) | `GHSA-gg4r-jv3p-qx3c` (High, 7.5), `GHSA-8332-j7wj-wjw4` (High, 8.2), `GHSA-6972-9mcm-vhwj` (Mod, 6.5), `GHSA-wr5m-5jph-8m96` (Mod, 4.8) | `>=8.24.7` | **Yes** (`^8.5.0` allows `8.24.7+` in 8.x) | Low risk (patch upgrade in 8.24.x); verify discriminator/virtual/query behavior via `tests/*.test.js` + live MongoDB smoke test | Update `mongoose` in `package-lock.json` to `>=8.24.7` (`npm update mongoose`) |
| `body-parser` | `1.20.8` | Transitive (`express@4.22.3 -> body-parser@1.20.8`) | `GHSA-27r3-jxmh-p828` (High, 7.5 — DoS via trailing bytes after compressed body) | `>=1.20.9` | **Yes** (`express@4.22.3` accepts `1.20.9`) | Negligible (strict trailing-byte handling on compressed bodies); run `tests/reminders-api.test.js`, `tests/paper-creation-identity.test.js` | Refresh `body-parser` in `package-lock.json` to `>=1.20.9` (`npm update body-parser`) |
| `qs` | `6.16.0` | Transitive (`express@4.22.3 -> qs@6.16.0` and `body-parser@1.20.8 -> qs@6.16.0`) | `GHSA-6pq8-jhm2-2vcw` (Mod, 5.3 — DoS in `qs.stringify` with `arrayFormat: 'comma'`) | `>6.16.0` | **Yes** (patch update within `6.x`) | Negligible; run `tests/*.test.js` | Refresh `qs` in `package-lock.json` to patched `6.x` (`npm update qs`) |

**Verify after remediation:** `npm audit --omit=dev` returns `0` vulnerabilities; `node --test tests/*.test.js` passes.

---

## Workstream 2 — Helmet and CORS

### 2.1 Helmet & CSP Analysis
- **Repository findings:** `helmet@^7.1.0` is in `package.json:16`, but `server.js:1–66` never imports or mounts it.
- **CSP compatibility risks in `public/*.html`:**
  - **Inline `<script>` blocks** exist in `category.html:369`, `dashboard.html:46`, `paper-details.html:107` (and potentially other pages). Helmet's default CSP (`script-src 'self'`) **would block** these inline scripts.
  - **Inline `style="..."` attributes** appear across `about.html`, `category.html`, `dashboard.html`, `manage-categories.html`, `paper-details.html`, `privacy.html`, `terms.html`.
  - **External CDNs** are loaded: `https://fonts.googleapis.com` (stylesheets), `https://fonts.gstatic.com` (fonts), and `https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@latest/dist/tabler-icons.min.css` (CSS + fonts).
- **Staged recommendation:**
  1. **Stage 1 (Immediate, zero-breakage):** Mount `app.use(helmet({ contentSecurityPolicy: false }))` in `server.js` (above static/API routes). Safely enables `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, `Cross-Origin-Opener-Policy`, `HSTS` (over HTTPS), and hides `X-Powered-By`.
  2. **Stage 2 (CSP Rollout):** Move inline `<script>` blocks into external `public/js/` files (or add per-request CSP nonces), pin Tabler Icons version instead of `@latest`, test with `contentSecurityPolicy: { reportOnly: true, directives: ... }`, then enforce CSP.

### 2.2 CORS Analysis
- **Repository findings:** `server.js:41` serves `public/` same-origin; frontend calls relative `/api/*` with `httpOnly`, `sameSite: 'lax'` session cookies (`session.js:22–26`) and `X-CSRF-Token`. `server.js:25` calls `app.use(cors())` (`Access-Control-Allow-Origin: *`, no `credentials: true`).
- **Assessment:** Wildcard `cors()` without `credentials: true` does not leak authenticated cookie responses cross-origin, and `csrfProtection` blocks cross-origin mutations. However, wildcard CORS on same-origin APIs is unnecessary.
- **Recommendation:** Either remove `app.use(cors())` if strictly same-origin, or replace with an explicit `ALLOWED_ORIGINS` allowlist (defaulting to disabled/same-origin only) validated in `environment.js`.

---

## Workstream 3 — Test Portability (`tests/paper-edit-policy.test.js`)

- **Root cause:** `tests/paper-edit-policy.test.js:395` runs `assert.match(css, /\.abstract-toggle \{\n  display: inline-flex; align-items: center; width: auto; min-height: 40px/);` against `public/css/paper-details.css:105–106`, which has Windows CRLF (`\r\n`) line endings.
- **Smallest reliable fix:** Change `\n` in line 395 to `\r?\n` (matching both LF and CRLF without altering CSS formatting or relaxing the rule's semantic check). Optionally add `.gitattributes` (`* text=auto eol=lf` or `*.css text eol=lf`) in a separate repo-hygiene step.

---

## Workstream 4 — Session and Handoff Security

- **Current state:**
  - `server/config/session.js:19` uses `env.SESSION_SECRET` (7-day TTL in MongoDB `sessions` collection).
  - `server/services/academic/classificationHandoff.js:13–20, 36` defaults `secret = process.env.SESSION_SECRET`, derives an HMAC subkey (`PURPOSE = 'CogniShelf/OpenAlexClassification/v1'`), and issues 30-minute tokens (`TTL_MS = 30 * 60 * 1000`).
- **Safe zero-downtime separation plan:**
  1. Add optional `CLASSIFICATION_HANDOFF_SECRET` in `environment.js` (eventually required in production).
  2. Update `issueHandoff` to sign with `CLASSIFICATION_HANDOFF_SECRET || SESSION_SECRET`.
  3. Update `readHandoff` to accept `CLASSIFICATION_HANDOFF_SECRET` first and fall back to `SESSION_SECRET` during a 30-minute (`TTL_MS`) transition window, then remove the fallback.
  4. Active Express sessions remain 100% intact because `SESSION_SECRET` is unchanged; `express-session` also supports secret arrays (`[newSecret, oldSecret]`) if `SESSION_SECRET` is later rotated.

---

## Workstream 5 — Operational Hardening

| Item | Classification | Design Recommendation |
|---|---|---|
| **Central Express Error Handling** | **Essential (P1)** | Add 4-arg `(err, req, res, next)` middleware at end of `server.js` returning generic JSON `{ success: false, message }` for `/api/*` without leaking stack traces. |
| **MongoDB-Aware Health/Readiness** | **Essential (P1)** | Keep `GET /api/health` liveness, or check `mongoose.connection.readyState === 1` (`503` when disconnected) so load balancers do not route traffic to a disconnected instance. |
| **Rate-Limiting Architecture** | **Essential for multi-instance; Optional for single-instance** | `externalRateLimit.js` is in-memory per process. Acceptable for single-process deployment; for multi-instance/serverless (`vercel.json`), back with MongoDB/Redis atomic counters. |
| **Logging & Monitoring** | **Optional / Operational (P2)** | Replace ad-hoc `console.log`/`console.error` with structured JSON request/error logging (redacting `SESSION_SECRET`, cookies, tokens). |
| **Database Backup & Recovery** | **Essential before production (P1)** | Document MongoDB backup schedule, point-in-time recovery, and restore-test runbook outside app code. |
| **Staging Deployment & Smoke Tests** | **Essential before production (P1)** | Verify `NODE_ENV=production`, `trustProxy`, HTTPS, `/api/health`, login/CSRF, and paper CRUD against a dedicated staging DB. |

---

## Workstream 6 — Dependency-Aware Execution Plan

| Step | Priority | Category | Files Likely to Change | Behavioral / Security Impact | Regression Tests & Acceptance Criteria | Rollback |
|---|---|---|---|---|---|---|
| **1** | **P0** | Security Remediation | `package-lock.json` | Patches `mongoose` (`>=8.24.7`), `body-parser` (`>=1.20.9`), `qs` (`>6.16.0`) | `npm audit --omit=dev` = 0 vulns; `node --test tests/*.test.js` | `git checkout -- package-lock.json` + `npm ci` |
| **2** | **P0** | Test Portability | `tests/paper-edit-policy.test.js` | Matches `\r?\n` on line 395 | `631/631` tests pass on Windows & Linux | Revert 1-line regex |
| **3** | **P0** | Security Remediation | `server.js`, `server/config/environment.js` | Mount `helmet({ contentSecurityPolicy: false })`; replace wildcard `cors()` with explicit/same-origin policy | `tests/render-startup.test.js` + header assertions (`X-Content-Type-Options`, `X-Frame-Options`, no `X-Powered-By`) | Remove `helmet()` / restore `cors()` |
| **4** | **P1** | Security Hardening | `server/services/academic/classificationHandoff.js`, `server/config/environment.js`, `.env.example` | Decouples handoff signing from `SESSION_SECRET` with 30m read fallback | `tests/academic-classification.test.js` + rotation/fallback tests | Remove fallback/new env var |
| **5** | **P1** | Operational Hardening | `server.js`, `tests/render-startup.test.js` | Central Express error handler + DB-aware `/api/health` | Route error & `readyState !== 1` (`503`) unit tests | Revert `server.js` middleware/health |
| **6** | **P1** | Production Readiness | `public/*.html`, `public/js/*`, deployment/runbook docs | CSP Stage 2 (inline script extraction + CSP enforcement), staging deploy & smoke tests, backup runbook | Staging smoke test + browser console zero CSP violations | Revert to `contentSecurityPolicy: false` or `reportOnly: true` |

**Explicitly excluded from this plan:** All Parent Identity Assertion work (`OD-04`–`OD-29`, `TI-*`), revocation snapshot prototype (`snapshotValidator.js`), `ownerId` migration, and Gate A/B/C approvals.
