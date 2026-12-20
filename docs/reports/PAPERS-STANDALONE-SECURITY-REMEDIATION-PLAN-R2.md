# Papers App — Standalone Security Remediation Design (R2)

**Date:** 2026-12-03  
**Workspace:** `C:\Users\arung\Documents\Papers-Extraction`  
**Supersedes:** `docs/reports/PAPERS-STANDALONE-SECURITY-REMEDIATION-PLAN.md` (original preserved unmodified)  
**Baseline:** `docs/reports/PAPERS-APP-END-TO-END-COMPLETION-AUDIT-VERIFIED.md`  
**Scope:** Documentation-only remediation design for standalone Papers security & test portability. **No implementation authorization is implied.** All Parent Identity Assertion decisions (`OD-04`–`OD-29`, `TI-*`), the 224-vector corpus, and the revocation prototype remain outside scope.

---

## Workstream 1 — Dependency Security (`mongoose`, `body-parser`, `qs`)

### 1.1 Verified Dependency Paths & Versions
- **`mongoose@8.24.4` (Direct):** `papers@0.1.0 -> mongoose@8.24.4` (`package.json`: `"^8.5.0"`).
  - Advisories: `GHSA-gg4r-jv3p-qx3c` (High, 7.5), `GHSA-8332-j7wj-wjw4` (High, 8.2), `GHSA-6972-9mcm-vhwj` (Mod, 6.5), `GHSA-wr5m-5jph-8m96` (Mod, 4.8). Patched: `>=8.24.7` (fits `^8.5.0`).
- **`body-parser@1.20.8` (Transitive):** `papers@0.1.0 -> express@4.22.3 -> body-parser@1.20.8`.
  - Advisory: `GHSA-27r3-jxmh-p828` (High, 7.5). Patched: `>=1.20.9` (fits `express@4.22.3` range).
- **`qs@6.16.0` (Transitive, deduplicated):** `papers@0.1.0 -> express@4.22.3 -> qs@6.16.0` AND `papers@0.1.0 -> express@4.22.3 -> body-parser@1.20.8 -> qs@6.16.0`.
  - Advisory: `GHSA-6pq8-jhm2-2vcw` (Mod, 5.3). Patched: `>6.16.0` (fits `6.x` range).

### 1.2 Remediation & Tree Verification
- **Minimal remediation:** Update `mongoose` (`>=8.24.7`), `body-parser` (`>=1.20.9`), and `qs` (`>6.16.0`) in `package-lock.json` without changing `package.json` semver ranges unless required.
- **Do not assume transitive updates took effect:** After updating, inspect `package-lock.json` directly and run:
  1. `npm ls mongoose body-parser qs --omit=dev` (confirm every resolved path uses patched versions and no duplicate unpatched `qs`/`body-parser` remains).
  2. `npm audit --omit=dev --json` (confirm `0` vulnerabilities).
  3. `node --test tests/*.test.js` (regression suite).

---

## Workstream 2 — Helmet and CORS

### 2.1 Helmet & Non-CSP Header Analysis
- **Repository state:** `helmet@^7.1.0` is in `package.json:16`, but `server.js:1–66` never requires or mounts it.
- **Google OAuth & non-CSP header analysis:**
  - `public/js/pages/login.js:11` uses top-level navigation (`window.location.href = '/api/auth/google'`), and `server/routes/authRoutes.js:18–38` redirects to Google and back to `/api/auth/google/callback` -> `/dashboard.html`.
  - **`Cross-Origin-Opener-Policy` (COOP):** Helmet 7 defaults to `same-origin`. Top-level same-tab redirects are unaffected by COOP, **but** any future popup-based OAuth (`window.open`) would have `window.opener` severed; if popups are ever used, `same-origin-allow-popups` is required.
  - **`Referrer-Policy` (`no-referrer`), `Cross-Origin-Resource-Policy` (`same-origin`), `X-Frame-Options` (`SAMEORIGIN`), `Strict-Transport-Security`:** Must be tested against Google OAuth callback redirects, `/api/auth/me`, `/api/auth/logout`, static asset loading, and `trustProxy` HTTPS behavior. **Stage 1 is NOT labelled zero-breakage until verified.**
- **Staged rollout:**
  - **Stage 1:** Mount `app.use(helmet({ contentSecurityPolicy: false }))` in `server.js`, then run explicit authentication regression checks (Passport login, OAuth state/callback, session cookie persistence, `/api/auth/me`, `/api/auth/logout`, CSRF token flow).
  - **Stage 2 (CSP):** Extract inline `<script>` blocks (`category.html:369`, `dashboard.html:46`, `paper-details.html:107`, etc.) into external `/js/` files (or per-request nonces), pin `@tabler/icons-webfont` version, deploy CSP in `reportOnly: true` allowing `'self'`, `https://fonts.googleapis.com`, `https://fonts.gstatic.com`, and `https://cdn.jsdelivr.net`, then enforce.

### 2.2 CORS Policy
- **Verified origins & assumptions:** `server.js:41` serves `public/` same-origin; frontend calls relative `/api/*` using `httpOnly`, `sameSite: 'lax'` session cookies (`session.js:22–26`) and `X-CSRF-Token`. `server.js:25` mounts `app.use(cors())` (`Access-Control-Allow-Origin: *`, no `credentials: true`).
- **Browser credential behavior vs. server authorization:** Without `credentials: true`, browsers do not send cookies cross-origin; additionally, `csrfProtection` blocks cross-origin mutations and controllers enforce `subjectId` ownership. Wildcard CORS is not automatically exploitable for credentialed requests, but unnecessarily exposes unauthenticated GET responses.
- **Recommendation:**
  - **If same-origin operation is confirmed** across all environments (including Vercel/Render): remove `app.use(cors())`.
  - **If cross-origin frontend access is ever required:** configure an explicit `ALLOWED_ORIGINS` allowlist in `environment.js` (empty/deny-all by default) with `credentials: true` only for listed origins.

---

## Workstream 3 — Test Portability (`tests/paper-edit-policy.test.js`)

- **Root cause:** `tests/paper-edit-policy.test.js:395` asserts `/\.abstract-toggle \{\n  display: inline-flex; align-items: center; width: auto; min-height: 40px/` against `public/css/paper-details.css:105–106`, which uses CRLF (`\r\n`) on Windows.
- **Smallest reliable fix:** Update `\n` to `\r?\n` in `tests/paper-edit-policy.test.js:395`, preserving the exact CSS rule check without modifying CSS files.

---

## Workstream 4 — Handoff Secret Separation (`SESSION_SECRET` vs `CLASSIFICATION_HANDOFF_SECRET`)

- **Current state:** `session.js:19` uses `env.SESSION_SECRET` (7-day TTL); `classificationHandoff.js:13–20, 36` defaults `secret = process.env.SESSION_SECRET` (`TTL_MS = 30 * 60 * 1000`, domain-separated with `PURPOSE = 'CogniShelf/OpenAlexClassification/v1'`).
- **Safe zero-downtime migration sequence:**
  1. **Phase A (Dual-verify, old-issue):** Deploy code where `readHandoff` verifies `CLASSIFICATION_HANDOFF_SECRET` (if set) and falls back to `SESSION_SECRET`.
  2. **Phase B (New-issue, dual-verify):** Set `CLASSIFICATION_HANDOFF_SECRET` on **all** running instances and switch `issueHandoff` to sign with `CLASSIFICATION_HANDOFF_SECRET`.
  3. **Phase C (Retirement window):** **Wait until all instances have stopped issuing `SESSION_SECRET`-signed tokens**, then wait at least `TTL_MS + clockSkewAllowance` (e.g., `30 minutes + 5 minutes = 35 minutes`) before removing the `SESSION_SECRET` fallback in `readHandoff`.
- **Express sessions preserved:** `SESSION_SECRET` remains dedicated to Express sessions (`session.js:19`) and is not rotated or invalidated by this change.
- **Failure & rollback scenarios:**
  - *Deployment overlap (mixed instances):* During Phase B, an old instance can still verify tokens issued by a new instance only if Phase A was deployed everywhere first; otherwise new tokens fail verification on old instances (fail-closed, user retries search).
  - *Partial configuration failure:* If `CLASSIFICATION_HANDOFF_SECRET` is missing on one instance during Phase B, `environment.js` must either fail startup (if required) or that instance's issued tokens fail on strict instances—never silently mint unsigned tokens.
  - *Rollback:* Rolling back from Phase B to Phase A (re-issuing with `SESSION_SECRET`) is safe because Phase A verifies both secrets.

---

## Workstream 5 — Operational Hardening

### 5.1 Liveness vs. Readiness Health Checks
- **Current state:** `server.js:50–55` exposes `GET /api/health` returning static `200 { success: true }`.
- **Distinction:**
  - **Liveness (`/api/health` or `/api/health/live`):** Confirms the Node/Express process is responsive (`200`). **Do NOT fail liveness on transient MongoDB disconnection**, or orchestrators (Render/Kubernetes) will restart healthy processes during brief DB failovers.
  - **Readiness (`/api/health/ready`):** Checks `mongoose.connection.readyState === 1` (returns `503` when disconnected/connecting/disconnecting, `200` when connected) so load balancers stop routing traffic until MongoDB recovers.

### 5.2 Other Operational Controls
- **Essential (P1):**
  - Central Express error-handling middleware `(err, req, res, next)` in `server.js` (returns generic JSON `500` on `/api/*`, no stack traces).
  - MongoDB backup/restore runbook and staging deployment smoke test (`NODE_ENV=production`, `trustProxy`, HTTPS, OAuth/CSRF, paper CRUD).
- **Optional / Conditional (P2):**
  - Shared rate-limit store (MongoDB/Redis) for `externalRateLimit.js` (essential only if running multi-instance or serverless).
  - Structured JSON logging with secret/cookie redaction.

---

## Workstream 6 — Execution Plan (Security Remediation vs. Production Readiness)

### 6.1 Rollback Safety Rule
**Never run broad destructive commands such as `git checkout -- package-lock.json`.** Before editing any task-owned file, capture a backup copy or exact `git diff` patch of the pre-task state, and on rollback restore **only** the task-owned diff so all pre-existing uncommitted user changes remain intact.

### 6.2 Dependency-Aware Implementation Sequence

| Step | Track | Priority | Files Likely to Change | Acceptance Criteria | Rollback Criteria & Safe Method |
|---|---|---|---|---|---|
| **1** | Security Remediation | **P0** | `package-lock.json` | `npm ls mongoose body-parser qs --omit=dev` shows patched versions (`>=8.24.7`, `>=1.20.9`, `>6.16.0`); `npm audit --omit=dev --json` = `0` vulns; `630+/631` tests pass | Any test regression or lockfile conflict → restore pre-task `package-lock.json` backup and run `npm ci` |
| **2** | Test Portability | **P0** | `tests/paper-edit-policy.test.js` | `node --test tests/*.test.js` = `631/631` pass on Windows & Linux | Test assertion altered unintentionally → restore pre-task test file backup |
| **3** | Security Remediation | **P0** | `server.js`, `server/config/environment.js` | `helmet({ contentSecurityPolicy: false })` mounted; CORS removed (if same-origin confirmed) or explicit `ALLOWED_ORIGINS` enforced; Passport OAuth login/callback/logout/CSRF regression checks pass | OAuth/CSRF/header regression → restore pre-task `server.js` & `environment.js` backups |
| **4** | Security Remediation | **P1** | `server/services/academic/classificationHandoff.js`, `server/config/environment.js`, `.env.example` | `CLASSIFICATION_HANDOFF_SECRET` decoupled with Phase A→B→C (`TTL_MS + skew`) rollout; Express sessions unaffected; handoff rotation tests pass | Verification failures during rollout → revert to Phase A dual-verify / restore task-owned diff |
| **5** | Production Readiness | **P1** | `server.js`, `tests/render-startup.test.js` | Central error handler returns safe JSON `500`; `/api/health` (liveness `200`) separated from `/api/health/ready` (`503` when DB disconnected, `200` on recovery) | Health/error route regression → restore pre-task `server.js` & test backups |
| **6** | Production Readiness | **P1** | `public/*.html`, `public/js/*`, staging/backup docs | Inline scripts extracted; CSP `reportOnly` -> enforced with zero console violations; staging smoke tests & DB backup runbook verified | CSP breaks UI or smoke test fails → revert to `reportOnly: true` or `contentSecurityPolicy: false` |

**Out of scope:** All Parent Identity Assertion decisions (`OD-04`–`OD-29`, `TI-*`), revocation prototype (`snapshotValidator.js`), and `ownerId` migration.
