# Staging Infrastructure Readiness Audit (Papers Standalone)

**Date:** 2026-12-03  
**Status:** Planning & readiness audit only — **NO infrastructure provisioned, NO deployments executed**  
**Scope:** Standalone CogniShelf Papers staging environment for **Step 6B** verification. All Parent Identity Assertion work (`OD-04`–`OD-29`, `TI-*`), Phase C cleanup, and production deployment remain out of scope.

---

## 1. Recommended Hosting Architecture

**Recommendation: Render Web Service (Single-Instance) + Dedicated MongoDB Atlas M0 Staging Cluster.**

| Criterion | Render Web Service | Vercel (Express Fluid Compute) |
|---|---|---|
| **Process & Pool Model** | Single persistent Node `22.x` process (`npm start`) | Serverless/Fluid instances; cold starts create multiple Atlas pools (`docs/vercel-migration.md:7`) |
| **In-Memory Rate Limiter** | Works per-process consistently on 1 instance (`externalRateLimit.js`) | Resets/multiplies across concurrent function instances (`docs/vercel-migration.md:46`) |
| **Atlas IP Allowlisting** | Regional outbound CIDR ranges published on all plans (`docs/render-deployment.md:27`), **shared across Render services** (not exclusive to staging); **dedicated outbound IPs require Pro workspace or higher** | Static IPs / Secure Compute require higher plans (`docs/vercel-migration.md:36`) |
| **Step 4 Atomic Secret Cutover** | Single controlled restart/redeploy cleanly avoids mixed-secret overlap | Concurrent deployments can overlap during cutover |
| **Proxy Trust (`server.js:18`)** | `RENDER=true` + `NODE_ENV=production` -> `trustProxy = 1` (`environment.js:55–58`) | `VERCEL=1` -> `trustProxy = 1` |

*Repo config note:* `vercel.json` is present; `render.yaml` is not present (Render is configured via dashboard Web Service settings per `docs/render-deployment.md`).

---

## 2. Infrastructure Diagram

```mermaid
flowchart LR
    U[Tester Browser HTTPS] -->|https://papers-staging.onrender.com| R[Render Ingress TLS]
    R -->|X-Forwarded-Proto: https| E[Render Web Service: Node 22 / server.js]
    E -->|Google OAuth 2.0 HTTPS| G[Google OAuth Consent & Token Endpoint]
    E -->|Mongoose + connect-mongo| A[(MongoDB Atlas M0 Staging DB)]
    E -->|HTTPS 8s timeout| O[OpenAlex & Crossref APIs]
```

---

## 3. Required Accounts & Resources

1. **Render Account (Hobby Workspace):** 1 Web Service (`papers-staging`), Node `22.x`, Build: `npm ci --omit=dev --ignore-scripts`, Start: `npm start`, Health Check Path: `/api/health` (`docs/render-deployment.md:10`). Note: **Free** tier is suitable for staging smoke tests with cold-start limitations; **Starter** (`$7/month`) provides an always-on option; **production suitability must be assessed separately**.
2. **MongoDB Atlas Project / Cluster:** Prefer a **separate Atlas project and dedicated `M0` Free Tier staging cluster** (Atlas enforces a **one-Free-cluster-per-project** limitation for `M0`). Provision a dedicated staging DB user (`readWrite` on staging DB + index creation for `sessions` TTL) — **never reuse production credentials** — and allowlist Render's regional outbound CIDRs.
3. **Google Cloud Console (OAuth 2.0):** Staging OAuth Web Client (or dedicated staging redirect URI on test consent screen) with test user accounts added if consent screen is in Testing mode.

---

## 4. Environment-Variable Matrix

*(Never place actual secret values in Git, logs, or reports.)*

| Variable | Classification | Staging Requirement | Notes |
|---|---|---|---|
| `MONGODB_URI` | Required, Secret, Staging-specific | Staging Atlas URI | Must never point to production or local dev DB |
| `SESSION_SECRET` | Required, Secret, Staging-specific | Random 32+ byte secret | Stable across restarts; protects sessions & CSRF |
| `CLASSIFICATION_HANDOFF_SECRET` | Optional (Phase A) → Required (Phase B), Secret, Staging-specific | Distinct random 32+ byte secret | Leave unset for initial Step 4 Phase A deploy; set atomically across all instances for Phase B |
| `IDENTITY_PROVIDER` | Required | `passport` | `development` is rejected when `RENDER` is set (`environment.js:34–42`) |
| `GOOGLE_CLIENT_ID` | Required (in `passport` mode), Staging-specific | Staging OAuth Client ID | Required by `environment.js:24–26` |
| `GOOGLE_CLIENT_SECRET` | Required (in `passport` mode), Secret, Staging-specific | Staging OAuth Client Secret | Required by `environment.js:24–26` |
| `NODE_ENV` | Required | `production` | Required by `environment.js:10–12` when `RENDER=true` |
| `OPENALEX_API_KEY` | Optional, Secret | Optional | Preserves OpenAlex rate/pool behavior if configured |
| `RENDER` / `PORT` | Platform-provided | Supplied by Render | Do not set manually in local `.env` |

---

## 5. Google OAuth Configuration

- **Authorized Redirect URI:** `https://<staging-service>.onrender.com/api/auth/google/callback`
- **Authorized JavaScript Origins:** Not required (server-side top-level redirect flow in `login.js:11` and `authRoutes.js:18–38`).
- **Scopes & Consent Screen:** `profile`, `email`; if consent screen is in **Testing** status, add all staging test Google accounts as explicit Test Users.

---

## 6. Database Isolation Strategy

- **Prefer a separate Atlas project and dedicated staging cluster** (`M0` Free Tier or higher), and verify the **one-Free-cluster-per-project** limitation in Atlas before provisioning (a second `M0` cluster cannot be created in an existing project that already has one).
- Create a dedicated staging database user with least-privilege permissions; **never reuse production credentials** or connection strings.
- Allowlist Render's published regional outbound CIDRs in Atlas Network Access (plus tester IP if needed for Atlas inspection) — never `0.0.0.0/0`. Note that Render's default regional outbound CIDR ranges are **shared across services** (not exclusive to the staging app); **dedicated outbound IPs require a Pro workspace or higher**.
- Populate only synthetic/test papers, categories, and reminders during Step 6B; clean up test records afterward.
- **M0 Backup Limitations:**
  - Atlas `M0` offers an optional **Free Cluster Backups** **private preview** (daily snapshots, **4-snapshot retention**, `$0.10/day` capped at `$3/month` per cluster).
  - Because it is a private preview, **availability is not guaranteed** (gradual rollout).
  - `M0` provides **no Point-in-Time Recovery (PITR)** equivalent to dedicated-cluster (`M10+`) continuous backup (`docs/operations/mongodb-backup-recovery-runbook.md`).

---

## 7. Cost Estimate

> [!NOTE]
> Flat tier prices listed below reflect current published base rates; **variable and usage-based pricing (such as `M10` hourly compute, storage/transfer overages, or workspace add-ons) is indicative rather than guaranteed** and depends on region, cloud provider, and usage.

| Component | Tier | Pricing | Notes / Limitations |
|---|---|---|---|
| **Render Web Service (Smoke Tests)** | Free (Hobby Workspace) | **$0/month** *(base)* | 512 MB RAM, 750 free hrs/mo; **suitable for staging smoke tests with cold-start limitations** (spins down after 15m idle, ~1m cold wake). Production suitability must be assessed separately. |
| **Render Always-On (Optional)** | Starter | **$7/month** *(base)* | 0.5 CPU / 512 MB RAM, always-on (no spin-down). Production suitability must be assessed separately. |
| **Render Dedicated Outbound IPs (Optional)** | Pro Workspace + IP Set | **Indicative / variable** *(requires Pro+)* | Not included in Hobby/Free/Starter; requires Pro workspace or higher plus monthly fee per dedicated IP set. |
| **MongoDB Atlas Staging DB** | M0 Free Tier | **$0/month** *(base)* | 512 MB storage, shared vCPU/RAM, 1 `M0` per project; **no PITR** equivalent to dedicated-cluster continuous backup. |
| **MongoDB Atlas M0 Backups (Optional)** | Free Cluster Backups *(Private Preview)* | **$0.10/day, capped at $3/month** *(indicative preview rate)* | Daily snapshots, 4-snapshot retention; **availability is not guaranteed** (private preview). |
| **MongoDB Atlas Dedicated (Optional)** | M10 | **~$57–$60/month** *(indicative, ~$0.08/hr)* | Variable by region/provider/storage; required only if testing dedicated-cluster continuous backup / PITR. |
| **Google OAuth & `*.onrender.com` HTTPS** | Standard | **$0/month** | Built-in TLS; no custom domain required for staging. |
| **Total Monthly Staging Cost** | **Free Staging** / **Always-On** | **$0/month** *(Free)* or **$7/month** *(Starter)* *(+$0–$3/mo if M0 preview backups available & enabled)* | **$0/month** suffices for Step 6B smoke verification. |

---

## 8. Provisioning, Configuration & Deployment Sequence

1. **Provision Atlas M0 Staging Cluster:** Create a separate Atlas project (respecting the one-Free-cluster-per-project limit), create the `M0` staging DB and dedicated staging user (never reuse production credentials), and obtain `MONGODB_URI`.
2. **Provision Render Web Service:** Connect repo branch, set Node `22.x`, build `npm ci --omit=dev --ignore-scripts`, start `npm start`, health check `/api/health`. (Free tier suffices for smoke tests with cold-start spin-down; Starter `$7/mo` is always-on.)
3. **Allowlist Outbound CIDRs:** Copy Render **Connect > Outbound** regional CIDRs (shared across Render services; dedicated IPs require Pro workspace or higher) into Atlas Network Access.
4. **Configure Google OAuth:** Add `https://<staging-host>/api/auth/google/callback` and test users.
5. **Step 4 Phase A Env & Deploy:** Set `MONGODB_URI`, `SESSION_SECRET`, `IDENTITY_PROVIDER=passport`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `NODE_ENV=production` (leave `CLASSIFICATION_HANDOFF_SECRET` **unset**). Deploy and verify `/api/health` (`200`) & `/api/health/ready` (`200`).
6. **Step 4 Phase B Atomic Cutover:** Issue a search handoff token (`SESSION_SECRET`), then set `CLASSIFICATION_HANDOFF_SECRET`, trigger single controlled restart/redeploy, record `T_stop`, verify old token within 30m and new token after cutover, and keep fallback `>= 35m`.
7. **Execute Step 6B Smoke Checklist:** Run all checks in `docs/operations/staging-deployment-smoke-runbook.md` (DB disconnect/recovery, OAuth, cookies, CSP `reportOnly` console audit, CSRF, CRUD, two-account isolation).

---

## 9. Rollback Plan

- **CSP issues:** Keep `reportOnly: true` or revert `server.js` to `contentSecurityPolicy: false`.
- **Handoff secret issues:** When `CLASSIFICATION_HANDOFF_SECRET` is configured, verification supports both `CLASSIFICATION_HANDOFF_SECRET` and legacy `SESSION_SECRET`; when it is unset, verification reverts to `SESSION_SECRET` only. Therefore, unsetting `CLASSIFICATION_HANDOFF_SECRET` is **not** universally compatibility-preserving: tokens already issued using `CLASSIFICATION_HANDOFF_SECRET` (within their maximum `30m` TTL) may fail verification after unsetting it, requiring affected users to repeat their search/classification handoff. The safer rollback approach is to retain `CLASSIFICATION_HANDOFF_SECRET` while outstanding tokens may exist, unless the owner explicitly accepts token invalidation and retry. (Preserve the Phase A/Phase B deployment sequence and `>= 35m` legacy `SESSION_SECRET` verification retention after `T_stop`.)
- **Deployment regression:** Roll back to previous Render deployment; restore only task-owned diffs.

---

## 10. Step 6B Readiness Checklist

### Completed Prerequisites (Offline / Repo)
- [x] Steps 1–5 implemented & accepted (`643/643` offline tests passing, `0` prod `npm audit` vulnerabilities).
- [x] Step 6A implemented & accepted with conditions (inline scripts extracted, Tabler Icons pinned to `3.31.0`, Helmet CSP `reportOnly: true`).
- [x] Backup/recovery and staging smoke-test runbooks created (`docs/operations/`).

### Missing Prerequisites (External Account Actions Required)
- [ ] Separate staging MongoDB Atlas project, `M0` cluster, & dedicated staging user provisioned (never reusing production credentials).
- [ ] Render Web Service (`papers-staging`) created & regional outbound CIDRs allowlisted in Atlas.
- [ ] Staging Google OAuth redirect URI & test users configured.
- [ ] Staging environment variables populated privately in Render.

### Tests That Can Run Immediately (Offline)
- `node --test tests/*.test.js` (`643/643` passing)
- `npm audit --omit=dev` (`0` vulnerabilities)

### Tests That Must Wait for Live Staging (Step 6B)
- Live `/api/health` & `/api/health/ready` MongoDB disconnect/recovery test.
- Live Google OAuth HTTPS sign-in, cookie flags, session persistence across restart, and logout.
- Live browser `Content-Security-Policy-Report-Only` console check across all 9 pages (including `#user-avatar` and `@tabler/icons-webfont@3.31.0`).
- Live Step 4 `CLASSIFICATION_HANDOFF_SECRET` cutover + `T_stop` + 35m dual-verify check.
- Live CSRF, CRUD, and two-account isolation verification.
