# Papers

Papers is CogniShelf's Research Library module. It is maintained independently so its research workflows can be developed and tested without beginning the future CogniShelf integration. CogniShelf remains the intended parent ecosystem and future authority for authentication and stable identity; Papers owns research-domain data, ownership checks, and record-level authorization.

The current repository is a transitional extraction of the existing application. It is independently runnable for local development, but its final identity architecture and a standalone production deployment are not yet implemented or verified.

## Features

The current application provides:

- Academic paper discovery through OpenAlex.
- DOI normalization and metadata verification through Crossref.
- A personal research library backed by shared academic metadata.
- Reading statuses and start/completion timestamps.
- Personal categories, tags, and notes.
- Scheduled paper reminders.
- OpenAlex academic classification metadata and classification-aware library filters.
- Dashboard, library, category, and paper-detail views.
- A responsive, mobile-oriented interface.

## Architecture

Papers currently uses:

- Node.js and Express for the HTTP application.
- MongoDB and Mongoose for persistent data.
- MongoDB-backed Express sessions.
- Passport and Google OAuth for transitional authentication.
- Static HTML, CSS, and vanilla JavaScript in `public/`.
- OpenAlex for academic discovery and classification metadata.
- Crossref for DOI metadata verification.

`Paper` stores shared academic metadata. `UserPaper` links a user to a paper and stores personal reading state, category, tags, dates, and notes. `Category` and `Reminder` records are also scoped to the authenticated user. Controllers enforce ownership using the current Passport user's MongoDB ObjectId.

See [Current architecture](docs/architecture/current-state.md) for the request flow, security boundaries, and the distinction between the implementation today and the approved target architecture.

## Quick start

### Prerequisites

- Node.js and npm. The currently validated environment is Node.js `v22.23.2` with npm `10.9.8`; a formal support range has not been approved.
- A dedicated local MongoDB instance or database used only for Papers development.
- A Google OAuth web application only when using the transitional Passport mode.

From PowerShell in the repository root:

```powershell
npm ci
Copy-Item .env.example .env
```

Fill in `.env` with local development values. Never commit that file or use production credentials. The current application requires:

```dotenv
MONGODB_URI=mongodb://127.0.0.1:27017/papers_development
SESSION_SECRET=<random-local-secret>
IDENTITY_PROVIDER=development
DEVELOPMENT_IDENTITY_USER_ID=aaaaaaaaaaaaaaaaaaaaaaaa
NODE_ENV=development
PORT=3000
```

Use a stable, locally chosen 24-hex-character MongoDB ObjectId for `DEVELOPMENT_IDENTITY_USER_ID`; it determines which isolated development records are yours across restarts. It is configuration, not a login credential, and the provider never creates a `User` record. Current research operations do not require a corresponding User document.

`OPENALEX_API_KEY` is optional. To exercise transitional Google authentication instead, set `IDENTITY_PROVIDER=passport`, provide `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, and register the callback URI matching the selected port, for example `http://localhost:3000/api/auth/google/callback`.

Start the application with:

```powershell
npm start
```

For automatic restarts through nodemon:

```powershell
npm run dev
```

The startup sequence validates configuration, connects to MongoDB, initializes the persistent session store, and only then begins listening. For complete setup and shutdown guidance, see [Local development](docs/local-development.md).

## Testing

Run the offline test suite from the repository root:

```powershell
node --test tests/*.test.js
```

The established Windows baseline is 599 tests, with 598 passing and one known failure in `tests/paper-edit-policy.test.js`. That assertion expects LF line endings while the checked-out CSS uses CRLF; the expected CSS rule is present. This is tracked as a test-portability issue rather than a confirmed application defect.

The tests use fixtures and mocks and do not require the application server, MongoDB, Google, OpenAlex, or Crossref to be running.

## Current architecture status

The following components are transitional and remain active:

- Google OAuth and Passport remain the transitional authenticated mode.
- Explicit development mode provides local research access without authenticating an account.
- The local `User` model is the current identity and ownership source.
- Express sessions are persisted in MongoDB and carry Passport, OAuth state, and CSRF state.
- Research ownership uses MongoDB ObjectIds derived from `req.user._id`.
- `/api/auth/me`, profile editing, and logout belong to the current authentication flow.

The following approved architecture is **not implemented yet**:

- CogniShelf Parent authentication and stable identity integration.
- Opaque string `ownerId` ownership.
- Removal of Google-specific identity fields and account-management dependencies.

Standalone registration and account management are not intended Papers product features. Future identity work must retain Papers-owned record authorization and appropriate CSRF protection.

## Security and operational notes

- Use a dedicated, isolated development database. Never point local Papers development at production data.
- Keep `.env` private and untracked. Do not place credentials in documentation, logs, screenshots, issues, or commits.
- Development identity is not real authentication and is rejected in recognized hosted environments.
- Use a random local `SESSION_SECRET`; it currently protects sessions and also derives academic-classification handoff signatures.
- `scripts/backfillAcademicClassification.js` is an explicit maintenance tool. It connects to the configured database; `--apply` writes data. It must never run automatically during installation, startup, testing, build, or deployment.
- No repository maintenance script is registered as an npm lifecycle or startup script.
- Five dependency advisory entries remain under review: three moderate and two high. Dependencies have not been changed in this documentation phase.
- No standalone Papers production deployment has been verified. Existing Render and Vercel documents describe inherited/transitional CogniShelf deployment work and must not be treated as proof of a live Papers deployment.

## Project status

Completed and preserved today:

- Research discovery, DOI verification, library management, classification, categories, tags, notes, reminders, responsive UI, record ownership checks, sessions, and CSRF protection.
- Independent local repository and package naming.
- Offline test coverage for the current functionality.

Planned, but not implemented:

- Parent-owned authentication and stable identity.
- Fail-closed development identity.
- Stable opaque string ownership identifiers.
- Dependency and security hardening identified by the extraction audit.
- A verified standalone deployment.
- Distinct Papers branding and later Links design-system adoption.

