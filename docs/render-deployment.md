# First Render deployment

These are manual deployment instructions; no cloud resources are created by this repository change.

## Web service

- Create a Node **Web Service** from the intended Git branch, with repository root as the root directory.
- Build command: `npm ci --omit=dev --ignore-scripts`
- Start command: `npm start`
- Health check path: `/api/health` (public JSON liveness endpoint).
- Set `NODE_ENV` to production. Render supplies `PORT` and `RENDER`; do not copy them into local `.env`.
- Select and pin a currently supported Node LTS version in Render's runtime settings (`NODE_VERSION`); validate it with `node --test` before launch.

The app binds to `0.0.0.0` on `PORT` (local default 3000). Startup validates configuration, connects to MongoDB, and awaits session-store/TTL-index readiness before listening. A later database outage is not detected by the existing liveness endpoint.

## Secrets and database

Set these environment variable names in Render's private environment settings, never in Git, screenshots, or deployment logs:

- `MONGODB_URI`: existing Atlas database connection, including the intended database; no second database is required.
- `SESSION_SECRET`: strong random secret, stable across restarts and shared by all instances. Changing it invalidates existing cookies.
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`

Validation reports only missing variable names or generic configuration errors, never their contents. Credential validity is checked by the actual services, not by startup string validation. Keep local configuration in the existing untracked `.env` and leave `NODE_ENV` unset or use development locally.

In Render, open the service's **Connect > Outbound** tab. Add every listed outbound CIDR range to Atlas **Network Access**. These are outbound ranges, not the service's public inbound IP. Do not use an unrestricted network rule as the default. Retain your local development IP if needed. Atlas credentials must allow application reads/writes and session TTL-index creation in the existing database. Sessions use that same Mongoose connection and the `sessions` collection.

See [Render outbound IP guidance](https://render.com/docs/outbound-ip-addresses).

## HTTPS and Google OAuth

On Render production only, Express trusts one proxy hop so the ingress's forwarded protocol enables Secure cookies and HTTPS OAuth redirects. Local HTTP retains proxy trust disabled and non-Secure cookies. Cookies remain HttpOnly, SameSite=Lax, with seven-day lifetime. Do not expose the internal HTTP listener directly or add another proxy/CDN without reviewing forwarded-header handling and the trust boundary.

Register this exact authorized redirect URI in the Google OAuth web client:

`https://<service-name>.onrender.com/api/auth/google/callback`

For a custom domain, also register `https://<your-domain>/api/auth/google/callback` and use that hostname consistently. Keep the local callback `http://localhost:3000/api/auth/google/callback` (or your configured local port). The app derives the callback from the request origin; no extra callback environment variable is required. OAuth scopes remain `profile` and `email`. If the consent screen is in testing, add intended testers in Google before they sign in.

See [Render HTTPS and port binding](https://render.com/docs/web-services), [Render environment variables](https://render.com/docs/environment-variables), and [Express proxy trust](https://expressjs.com/en/guide/behind-proxies/).

## Post-deploy smoke checklist

1. Open `/api/health` over HTTPS: expect 200 and the existing success JSON. Check that startup logs contain no secret values.
2. Load the home page and confirm `assets/Logo.svg` and styles load.
3. Sign in with Google. Confirm the redirect URI uses the public HTTPS hostname and Dashboard opens.
4. Inspect the session cookie attributes (do not copy its value): Secure, HttpOnly, SameSite=Lax, approximately seven-day expiry.
5. Confirm `/api/auth/me` reports authenticated. Change an existing paper's reading status and restore it to exercise CSRF protection.
6. Restart the Render service, then reload with the same browser cookie: sign-in should survive without another Google login.
7. Log out, reload, and confirm `/api/auth/me` reports unauthenticated.
8. Optionally perform one OpenAlex search and one DOI verification; do not create a permanent test Paper or exhaust provider quotas.

Render Free services spin down after 15 minutes without inbound traffic. The next request wakes the service, which takes about one minute; expect an initial loading delay. MongoDB sessions survive this restart if the cookie, secret, and database remain unchanged. Render describes Free instances as unsuitable for production applications: use them for a first preview and choose an appropriate paid plan for availability requirements. See [Render Free limitations](https://render.com/docs/free).

The existing external-service rate limits remain per-process and reset on restart; use a shared limiter before multi-instance scaling. No deployment, account configuration, database migration, or index change has been executed as part of preparing these instructions.
