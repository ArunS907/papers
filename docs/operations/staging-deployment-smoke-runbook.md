# Staging Deployment and Smoke-Test Runbook (Papers Standalone)

**Status:** Preparation runbook for **Step 6B** — **NO staging infrastructure provisioned or deployed yet**  
**Scope:** Standalone Papers staging verification on **Render Web Service** (the selected staging architecture) with an isolated staging MongoDB Atlas database.

---

## 1. Prerequisites & Dedicated Staging Environment
1. **Dedicated staging database:** Create/use an isolated staging MongoDB Atlas database (never point staging at production `MONGODB_URI`). Add Render's regional outbound CIDRs to Atlas Network Access (`docs/render-deployment.md:27`).
2. **Required environment variables (set privately in platform settings):**
   - `MONGODB_URI` (staging Atlas URI)
   - `SESSION_SECRET` (random staging secret)
   - `IDENTITY_PROVIDER=passport`
   - `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET`
   - `NODE_ENV=production`
   - `OPENALEX_API_KEY` (optional)
   - `CLASSIFICATION_HANDOFF_SECRET` (leave **unset** initially for Step 4 Phase A deploy, then set atomically per Section 3)
3. **Google OAuth staging callback:** Register `https://<staging-hostname>/api/auth/google/callback` in the Google OAuth web client.

---

## 2. Deployment & Smoke-Test Procedure (Step 6B)

1. **Deploy to staging (Render Web Service):**
   - Build: `npm ci --omit=dev --ignore-scripts`; Start: `npm start` (`NODE_VERSION` pinned to `22.x`).
2. **Verify liveness & readiness:**
   - `GET https://<staging-host>/api/health` → `200 { success: true }`.
   - `GET https://<staging-host>/api/health/ready` → `200 { success: true, status: "ready" }`.
3. **Verify MongoDB disconnect / recovery (staging only):**
   - Temporarily block staging DB connectivity in Atlas → confirm `/api/health` stays `200` (no restart loop) and `/api/health/ready` returns `503 { success: false, status: "unavailable" }`.
   - Restore DB connectivity → confirm `/api/health/ready` recovers to `200`.
4. **Verify Google OAuth, HTTPS & cookies:**
   - Sign in via Google; confirm redirect URI uses `https://<staging-host>/api/auth/google/callback`.
   - Verify session cookie attributes: `Secure`, `HttpOnly`, `SameSite=Lax`, ~7-day expiry.
   - Verify `GET /api/auth/me` returns authenticated (`Cache-Control: no-store`).
5. **Verify CSP Stage 2 (`Content-Security-Policy-Report-Only`):**
   - Load all 9 pages (`index`, `dashboard`, `library`, `category`, `paper-details`, `manage-categories`, `about`, `privacy`, `terms`) in Chrome/Firefox DevTools.
   - Verify `settingsPopover.js` dropdown works on `dashboard`, `library`, `category`, `paper-details`.
   - Record **any** CSP report-only console warnings (especially `@tabler/icons-webfont@3.31.0` and `#user-avatar` Google profile image origins) before considering CSP enforcement.
6. **Verify CSRF & CRUD:**
   - Confirm `POST/PUT/PATCH/DELETE` without `X-CSRF-Token` fails (`403`).
   - Create, read, update, and delete a test `Paper`, `Category`, and `Reminder` via UI/API.
7. **Verify two-account isolation:**
   - Sign in as Account A and Account B (when the Google OAuth consent screen is in **Testing** mode, **both Account A and Account B must be added as Test Users** before testing); confirm neither can read, update, or delete the other's papers, categories, or reminders (`404`/`403`).

---

## 3. Step 4 Handoff-Secret Transition Verification (Staging)
1. Deploy Step 4+ code with `CLASSIFICATION_HANDOFF_SECRET` **unset**.
2. Perform an OpenAlex search and obtain a handoff token (signed with `SESSION_SECRET`).
3. Set `CLASSIFICATION_HANDOFF_SECRET` (distinct from `SESSION_SECRET`) across all staging instances and trigger a single controlled restart/redeploy.
4. Confirm the pre-cutover `SESSION_SECRET` token still succeeds within 30 minutes (dual-verify).
5. Perform a new OpenAlex search and confirm the new token succeeds under `CLASSIFICATION_HANDOFF_SECRET`.
6. Record `T_stop` (UTC time the last `SESSION_SECRET` issuer stopped) and retain the `SESSION_SECRET` fallback for **at least 35 minutes** (`TTL_MS = 30m` + `5m` skew). **Do not remove the fallback** until Phase C is separately authorized.

---

## 4. Rollback Procedures
- **CSP issues:** Keep `reportOnly: true` (or revert to `contentSecurityPolicy: false`) in `server.js`.
- **Handoff secret issues:** When `CLASSIFICATION_HANDOFF_SECRET` is configured, verification supports both `CLASSIFICATION_HANDOFF_SECRET` and legacy `SESSION_SECRET`; when it is unset, verification reverts to `SESSION_SECRET` only. Consequently, unsetting `CLASSIFICATION_HANDOFF_SECRET` is **not** universally compatibility-preserving — tokens already issued using `CLASSIFICATION_HANDOFF_SECRET` (within their maximum `30m` TTL) may fail verification after unsetting it, requiring affected users to repeat the relevant search/classification handoff. The safer rollback approach is to retain `CLASSIFICATION_HANDOFF_SECRET` while outstanding tokens may exist, unless the owner explicitly accepts token invalidation and retry. (Preserve the Phase A/Phase B sequence and `>= 35m` legacy `SESSION_SECRET` verification retention after `T_stop`.)
- **Application regression:** Roll back to previous known-good Render deployment; restore only task-owned diffs.
