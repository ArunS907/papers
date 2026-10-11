# CogniShelf: Render to Vercel

## Audit and scope

Repository audit before edits: only `cognishelf-review.zip` was untracked; no tracked changes. Baseline on Node 22.23.2: 511 tests passed. No `.env` values were read. Cloud settings have not been inspected or changed, and no Vercel deployment has been verified.

The root `server.js` is a CommonJS Express 4 application. Startup validates environment, connects Mongoose, awaits the connect-mongo TTL index, registers middleware/routes, then listens. MongoStore shares Mongoose's MongoClient, database and pool; it persists Passport identity, OAuth state and CSRF state in `sessions` with seven-day TTL. No database migration or second session database is needed. Each warm process initializes once, reuses its pool, and never closes it per request. Cold instances each create another pool: monitor Atlas connections under concurrency and size pools/instance capacity before larger traffic.

Static HTML/CSS/JS/assets already live in `public`. Frontend APIs use relative same-origin URLs, including `/api/auth/me`; no frontend backend-URL replacement is needed. Google Passport uses a relative `/api/auth/google/callback`, scopes profile/email, and session-backed state. CRUD, ownership checks, CSRF, classifications and metadata handling remain unchanged.

OpenAlex uses optional `OPENALEX_API_KEY`; Crossref uses no environment variable. Both have bounded response handling and eight-second provider deadlines. No request-path local file writes, background workers, WebSockets or recurring jobs were found. Classification backfill is an explicit maintenance script: keep it offline and do not run it during this migration.

Current Vercel supports Express's root `server.js` and port-listener pattern, so retaining startup is the minimum change. It runs as one Node function with Fluid compute, not Edge. Static `public` assets are served by the CDN; `express.static` is ignored there. `cleanUrls: false` preserves existing `.html` links. Do not add legacy `builds`, catch-all API rewrites or SPA fallbacks. The checked-in config selects Express, installs locked production dependencies, allows a 60-second request duration and marks API responses private/no-store. Provider deadlines remain unchanged. Health is liveness only, not ongoing database readiness.

Runtime change: Vercel's platform flag (`VERCEL=1`) now enables the existing one-hop proxy trust in production, required for Secure cookies and HTTPS OAuth callbacks. Render's existing behavior and local proxy distrust remain. No dependency upgrades or lockfile changes. Do not put another proxy in front of either app without reviewing forwarded headers.

## Project setup

1. Review the patch and run `node --test`. Do not commit/push until review and tests pass. Keep Render's service, domain, environment variables and deployment unchanged. Connecting Vercel to Git can enable automatic deployments; inspect that behavior before pushing later.
2. Create/select a separate Vercel project rooted at the repository. Framework: Express. Node: **22.x**, matching tested local runtime; verify it remains supported in project settings. Enable Fluid compute. No build command or output-directory override is needed. Preserve the 60-second duration in `vercel.json`. Select a single region near the existing Atlas cluster after checking the cluster's actual region; no region is guessed here.
3. Set secrets privately in the intended Vercel environment before deploying. Do not paste them into chat, source, screenshots or logs. `NODE_ENV=production` is required even for a hosted preview. Vercel supplies `VERCEL` and the listener port; do not copy Render's `RENDER`, `PORT` or `NODE_VERSION` into Vercel.

| Variable | Vercel value/source |
| --- | --- |
| `MONGODB_URI` | Existing Atlas URI, including the same intended database |
| `SESSION_SECRET` | Existing stable secret; also signs classification handoff tokens |
| `GOOGLE_CLIENT_ID` | Existing Google OAuth web client |
| `GOOGLE_CLIENT_SECRET` | Existing Google OAuth web client secret |
| `OPENALEX_API_KEY` | Existing key if configured on Render; preserve provider behavior |
| `NODE_ENV` | `production` |

Use narrowly scoped environments. A preview connected to the production database can modify real data; exercise only controlled accounts and reversible changes. Never expose these secrets to untrusted branch previews. Sessions remain host-only: users sign in separately on Render and Vercel despite sharing the session collection and secret. Do not widen cookie domains.

## Atlas and Google configuration gates

Atlas must allow Vercel's **outbound** addresses. Its Render allowlist does not automatically cover Vercel. Prefer Vercel Static IPs or Secure Compute supported by the selected plan; add the actual addresses for the chosen region to Atlas while retaining Render and local rules. Do not use the deployment's inbound address, one observed dynamic outbound address, or silently open `0.0.0.0/0`. If the selected plan cannot provide acceptable connectivity, resolve that choice before claiming migration readiness. Keep Atlas credentials/roles unchanged, including permission to create the session TTL index.

Add this exact URI to the existing Google OAuth client's authorized redirect URIs:

`https://<stable-vercel-hostname>/api/auth/google/callback`

Keep the Render and localhost callback URIs registered. Also add the custom-domain callback if that is the eventual hostname. Register the precise preview hostname if testing OAuth there; do not assume Google allows wildcard preview callbacks. Use one hostname consistently throughout sign-in. Update Google consent-screen authorized domains/homepage/privacy links as applicable when adopting a custom domain, and retain existing testers if the consent screen is in testing. No callback environment variable is needed. Verify the redirect URI emitted by the real deployment and the proxy trust boundary.

## Runtime limitations and verification

The existing search/DOI/new-DOI rate limits are in-memory per process. Vercel concurrency and cold starts can multiply/reset those quotas; they are not global provider budgets. The code already had this limitation on multiple Render instances. Before broad production use, validate traffic/provider quotas and implement a shared atomic limiter if global limits are required. This migration preserves current behavior rather than adding a separate limiter redesign.

Inspect function bundle/runtime limits and startup duration in the actual Vercel build. Node filesystem is ephemeral and request execution has a deadline. No user uploads/files are currently persisted locally. Atlas pools scale with function instances; stable warm instances are not guaranteed. The startup error handler exits on initialization failure and prints only a sanitized message. Confirm Vercel recovers with a new instance after failed startup; do not replace persistent sessions with MemoryStore to work around a failure.

Before considering Vercel verified:

1. Verify build detects Express and includes all backend modules; confirm ZIP, `.env`, maintenance scripts and tests are excluded from CLI uploads by `.vercelignore`. Inspect generated routing and max duration. No live build has been performed yet.
2. Check `/`, all existing `.html` pages, CSS, JS, Logo.svg, unknown-page behavior, and `/api/health`. Test desktop and real mobile navigation.
3. Sign in through Google; verify exact HTTPS callback and Secure/HttpOnly/SameSite=Lax/seven-day cookie attributes without copying cookie values. Confirm `/api/auth/me` and CSRF token responses are not cached.
4. Test session persistence across cold instances/redeploys and OAuth state across instances. Test rejected/missing OAuth state and logout, including login again.
5. Test paper/category CRUD, status changes, metadata comparison, classification handoff, library filters and dashboard. Use controlled records, restore edits and remove created test records.
6. Run OpenAlex search and Crossref DOI verification, including controlled provider failure handling; inspect only sanitized logs.
7. Use two accounts: neither may read/update/delete the other's papers/categories. Check CSRF rejects invalid mutation tokens and unauthenticated API requests remain rejected.
8. Check cold-start and concurrent-request timings, Atlas connections, no secret logging, and continued Render health/login/provider behavior. Run `node --test` again only if fixes change the code.

Record the tested deployment URL, build/runtime version, region and outcomes before cutover. Keep Render available throughout verification. If using a custom domain, switch it only after all gates pass; retain the original Render URL/callback for fallback. Reverting hosting does not revert data: both apps share Atlas, so avoid schema changes and destructive test data operations. If Vercel fails, direct users back to Render; do not rotate the session secret or delete the shared session collection.

## References

- [Vercel Express support, listener entrypoint and static assets](https://vercel.com/docs/frameworks/backend/express)
- [Vercel project configuration](https://vercel.com/docs/project-configuration/vercel-json)
- [Vercel function limits](https://vercel.com/docs/functions/limitations)
- [Vercel outbound allowlisting](https://vercel.com/kb/guide/how-to-allowlist-deployment-ip-address)

Deployment/account setup, Atlas networking, OAuth registration, cloud smoke tests and final cutover remain pending. This document does not assert that Render or Vercel cloud settings have been verified.
