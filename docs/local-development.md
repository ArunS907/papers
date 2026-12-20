# Local development

This guide describes the current transitional application and its fail-closed local development identity. It does not configure future CogniShelf Parent identity integration.

## 1. Prerequisites

- Git and PowerShell on Windows, or equivalent commands on another platform.
- Node.js and npm.
- A local MongoDB service or an isolated non-production MongoDB database.
- A Google OAuth web client only if testing the transitional Passport mode.

The repository has been validated with Node.js `v22.23.2` and npm `10.9.8`. `package.json` does not declare `engines`, so this is evidence of the tested environment, not a formal support guarantee.

## 2. Repository setup

Open PowerShell in the Papers repository and install exactly the dependencies recorded in `package-lock.json`:

```powershell
Set-Location C:\path\to\papers
npm ci
```

Do not use `npm update` or `npm audit fix` as part of setup. Existing dependency advisories require a separately reviewed change.

## 3. Create an isolated database

Papers performs application reads and writes and stores sessions in the database selected by `MONGODB_URI`. Use a database reserved for local Papers development, for example:

```dotenv
MONGODB_URI=mongodb://127.0.0.1:27017/papers_development
```

The database account needs application read/write access and permission to create the session TTL index. Never use a production URI, production credentials, or a database shared with a live CogniShelf deployment.

## 4. Configure the environment

Create an untracked local `.env` from the template:

```powershell
Copy-Item .env.example .env
```

Do not modify `.env.example` with private values and never commit `.env`.

### Variables

| Variable | Current requirement | Purpose |
|---|---|---|
| `MONGODB_URI` | Required | MongoDB connection URI. It must begin with `mongodb://` or `mongodb+srv://`. Use an isolated development database. |
| `SESSION_SECRET` | Required | Signs Express sessions and currently derives classification-handoff signatures. Use a random local value. |
| `IDENTITY_PROVIDER` | Required | Exact value `development` or `passport`; never inferred from `NODE_ENV`. |
| `DEVELOPMENT_IDENTITY_USER_ID` | Development mode only | Stable 24-hex-character MongoDB ObjectId used for local research ownership. |
| `GOOGLE_CLIENT_ID` | Passport mode only | Transitional Google OAuth client identifier. |
| `GOOGLE_CLIENT_SECRET` | Passport mode only | Transitional Google OAuth client secret. |
| `OPENALEX_API_KEY` | Optional | Sent to OpenAlex when configured; OpenAlex integration remains available without it. |
| `NODE_ENV` | Recommended as `development` locally | Controls secure session cookies. Render and Vercel markers require it to equal `production`. |
| `PORT` | Optional | Listener port; defaults to `3000`. When set, it must be an integer from 1 through 65535. |
| `RENDER` | Platform-provided only | `RENDER=true` marks a hosted Render environment and requires production mode. Do not set locally. |
| `VERCEL` | Platform-provided only | `VERCEL=1` marks a hosted Vercel environment and requires production mode. Do not set locally. |

Example placeholders:

```dotenv
MONGODB_URI=mongodb://127.0.0.1:27017/papers_development
SESSION_SECRET=<random-local-secret>
IDENTITY_PROVIDER=development
DEVELOPMENT_IDENTITY_USER_ID=aaaaaaaaaaaaaaaaaaaaaaaa
OPENALEX_API_KEY=
NODE_ENV=development
PORT=3000
```

Development mode accepts only `NODE_ENV=development` or `test`. It fails when any enforced hosting marker is present: `RENDER`, `VERCEL`, `VERCEL_ENV`, `NETLIFY`, `DEPLOY_PRIME_URL`, `AWS_LAMBDA_FUNCTION_NAME`, `AWS_EXECUTION_ENV`, `K_SERVICE`, `DYNO`, `RAILWAY_ENVIRONMENT`, `FLY_APP_NAME`, or `WEBSITE_INSTANCE_ID`. Even an empty marker is treated as present. Provider and subject identity come only from server configuration.

The configured ObjectId provides deterministic ownership for isolated local records; it is not real authentication. No random/default identity is generated, no User record is created, and no existing user is selected. Current research operations do not require a corresponding User document.

## 5. Optional transitional Google OAuth mode

To test Google authentication, set `IDENTITY_PROVIDER=passport`, provide `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, and remove the development subject setting. Register the exact local callback URI for the host and port you use. With the default port:

```text
http://localhost:3000/api/auth/google/callback
```

The Passport strategy requests the `profile` and `email` scopes. On first successful login it creates a local `User`; later requests restore that user from the MongoDB-backed session. Passport failures never fall back to development identity. Use a non-production OAuth project/client and test account appropriate for local development.

## 6. Start the application

Ensure MongoDB is running and the environment is configured, then run:

```powershell
npm start
```

This executes `node server.js`. Startup fails before listening if required configuration is absent, the MongoDB connection fails, or the persistent session store cannot initialize.

For automatic restarts during development:

```powershell
npm run dev
```

This runs `nodemon server.js`. It does not select a different identity or database automatically.

## 7. Run tests

The test suite is intentionally offline:

```powershell
node --test tests/*.test.js
```

The established Windows result is 599 tests, 598 passing, and one known CRLF/LF-sensitive assertion failure in `tests/paper-edit-policy.test.js`. No local MongoDB or provider credentials are required for the tests.

## 8. Maintenance script safety

The academic-classification backfill is not part of normal development startup:

```powershell
node scripts/backfillAcademicClassification.js
node scripts/backfillAcademicClassification.js --dry-run
node scripts/backfillAcademicClassification.js --apply
```

No argument and `--dry-run` still connect to the configured database and read `Paper` records, but do not intentionally write classifications. `--apply` writes classifications to matching records. The script disables automatic schema/index creation, processes records explicitly, and prints aggregate results.

Do not run any form of the script against production or an unverified URI. Never automate it in installation, startup, tests, build, or deployment. Review the target database and [classification backfill documentation](classification-backfill.md) before any separately authorized execution.

## 9. Troubleshooting

### Missing required environment variables

Startup lists the names of missing required variables. Confirm `.env` exists in the repository root and contains non-blank local values. Do not paste values into logs or support messages.

### Invalid MongoDB configuration

Confirm the URI starts with `mongodb://` or `mongodb+srv://`, identifies the isolated development database, and has no whitespace. Confirm the local MongoDB service is running and the account has the required access.

### Invalid port

Use an integer from 1 through 65535, or remove `PORT` to use 3000. Update the Google callback URI if the port changes.

### Secure cookie or OAuth redirect problems

Keep `NODE_ENV=development` for ordinary local HTTP. Do not set `RENDER` or `VERCEL` locally. Production mode makes the session cookie secure and therefore unsuitable for plain local HTTP.

### Google callback failure

Verify that the configured callback URI exactly matches the browser origin and `/api/auth/google/callback`, and that the OAuth client permits the intended local test account.

### Known test failure on Windows

The paper-edit-policy test contains an LF-specific CSS regex. The expected rule exists in the CRLF checkout. Do not treat this single baseline failure as evidence that the abstract control is missing.

## 10. Safe shutdown and cleanup

Stop `npm start` or `npm run dev` with `Ctrl+C`. This stops the local Node process; it does not delete database records.

If cleanup is needed, confirm the exact isolated development database before deleting any data. Never delete or alter a shared, staging, or production database. Keep local credentials out of Git and remove or rotate them through their owning systems when they are no longer needed.

