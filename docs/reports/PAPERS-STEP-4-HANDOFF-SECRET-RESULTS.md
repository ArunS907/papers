# Papers Standalone Security Remediation — Step 4 Results (Handoff Secret Separation)

**Date:** 2026-12-03  
**Workspace:** `C:\Users\arung\Documents\Papers-Extraction`  
**Baseline Plan:** `docs/reports/PAPERS-STANDALONE-SECURITY-REMEDIATION-PLAN-R2.md` (Step 4)  
**Scope:** Decouple `classificationHandoff.js` HMAC signing from `SESSION_SECRET` using `CLASSIFICATION_HANDOFF_SECRET` with zero-downtime dual-verify transition support.

---

## 1. Scope & Changes Made

1. **`server/services/academic/classificationHandoff.js`:**
   - Added `resolveIssueSecret(secret, env)` so `issueHandoff` signs with `CLASSIFICATION_HANDOFF_SECRET` when configured, falling back to `SESSION_SECRET` during Phase A before cutover, while preserving explicit `{ secret }` test overrides.
   - Added `resolveVerifySecrets(secret, fallbackSecrets, env)` so `readHandoff` verifies against `[CLASSIFICATION_HANDOFF_SECRET, SESSION_SECRET]` during transition (preserving pre-cutover tokens within `TTL_MS = 30m` without invalidating Express sessions), while honoring explicit `{ secret }` test isolation.
2. **`server/config/environment.js`:**
   - Added validation for optional `CLASSIFICATION_HANDOFF_SECRET`: if provided, must be a non-empty, non-whitespace string (otherwise throws `ConfigurationError('Invalid CLASSIFICATION_HANDOFF_SECRET configuration')`). Preserved exact `validateEnvironment()` return shape.
3. **`.env.example`:**
   - Documented `CLASSIFICATION_HANDOFF_SECRET=` as optional during transition and recommended as a distinct random secret in production.
4. **`tests/handoff-secret-separation.test.js`:**
   - Added 3 unit tests verifying: (a) `issueHandoff` signs with `CLASSIFICATION_HANDOFF_SECRET` and rejects `SESSION_SECRET`-only verification; (b) `readHandoff` dual-verifies pre-cutover `SESSION_SECRET` tokens within `TTL_MS` while still rejecting expired/wrong-secret tokens; (c) `validateEnvironment` accepts omitted/valid `CLASSIFICATION_HANDOFF_SECRET` and rejects blank/non-string values.

---

## 2. Files Modified / Created & SHA-256 Hashes

| File | Action | Before SHA-256 | After SHA-256 |
|---|---|---|---|
| `server/services/academic/classificationHandoff.js` | Modified | `F1EBDA633AE240DF484BCB72AB33878CC7EDD6FC0CD73EB07F8DA040DAEE3DF1` | `6691DD942138F2021371B915E2523E8DB50248B1CF497D9DB4CA9E2EE90751DE` |
| `server/config/environment.js` | Modified | `EA1A8A290279CF824A8FA12443C730D247A23AF475EBD3B1163146A2153CE9C0` | `68A047DE1A18083F0BCBBF3530C68AF6C4BD19F14A2726D8D440BFC912909DB7` |
| `.env.example` | Modified | `CD9D8DA003D51B3631394046C634C884E5F5134DA00DE1F8A8A48F371173A5FE` | `6352CD8C9F808EC0F3857DABB0F066CF4D45DEF1D9A327261BCC957556FFC56E` |
| `tests/handoff-secret-separation.test.js` | Created | *(new)* | `E2702A990B46B9B3EAC3DCD7DCFD77556AA4800F51AFB959974D950958642443` |

- `tests/academic-classification.test.js` (`3667C0D386EE15154C26E3A655DE45547E1E2F2C09C97416D11C401F4018E313`), `server.js`, `package.json`, `package-lock.json`, and all Parent/revocation files remain untouched.

---

## 3. Verification Results

- **Targeted tests (`node --test tests/handoff-secret-separation.test.js tests/academic-classification.test.js tests/render-startup.test.js`):** **`40 / 40` passed** (`0` failed).
- **Full offline test suite (`node --test tests/*.test.js`):** **`636 / 636` passed** (`0` failed, `0` skipped).
- **Production dependency audit (`npm audit --omit=dev`):** `found 0 vulnerabilities`.

---

## 4. Security Implications, Known Limitations & Scope Confirmation

- **Security implications:** Setting a distinct `CLASSIFICATION_HANDOFF_SECRET` isolates classification handoff integrity from `SESSION_SECRET` without invalidating active Express sessions or breaking in-flight 30-minute handoff tokens during rollout.
- **Offline verification only:** Tests use synthetic fixtures and do not constitute live production integration verification.
- **Git status:** All pre-existing user changes preserved; only `M server/services/academic/classificationHandoff.js` and `?? tests/handoff-secret-separation.test.js` (plus `server/config/environment.js`, `.env.example`, and this report) were touched by Step 4. Stopped before Step 5.

---

## 5. Deployment Topology Assessment & Conditional Acceptance Closure

### 5.1 Hosting Topology & Atomic-Update Assessment
- **Inspected configs:** `vercel.json` (single `server.js` Express function, Fluid Compute), `docs/render-deployment.md` (Node Web Service), `docs/vercel-migration.md`, and `server/config/environment.js`.
- **Limitation:** Neither Render rolling deploys nor Vercel deployment cutovers guarantee instantaneous atomic environment-variable updates across all overlapping instances simultaneously. Because `classificationHandoff.js` immediately signs with `CLASSIFICATION_HANDOFF_SECRET` once set, a staggered multi-instance rollout where Instance A has `CLASSIFICATION_HANDOFF_SECRET` and Instance B does not would cause Instance B to reject new-secret tokens issued by Instance A.
- **Smallest safe operational alternative (without modifying application code):** Execute a single controlled cutover (or maintenance-window restart) rather than a staggered multi-instance env rollout, ensuring no traffic is split between instances with and without `CLASSIFICATION_HANDOFF_SECRET`.

### 5.2 Mandatory Deployment Sequence & Phase C Retirement Requirements
1. **Deploy Step 4 code with `CLASSIFICATION_HANDOFF_SECRET` unset:** Roll out the Step 4 code to all target instances/environments while `CLASSIFICATION_HANDOFF_SECRET` remains unset (`issueHandoff` and `readHandoff` continue using `SESSION_SECRET`).
2. **Configure the same dedicated secret:** Set the identical, randomly generated `CLASSIFICATION_HANDOFF_SECRET` (distinct from `SESSION_SECRET`) on every target instance/environment.
3. **Verify configuration consistency:** Confirm all target environments/instances hold the same `CLASSIFICATION_HANDOFF_SECRET` configuration and no stale deployment without it remains in the active rotation.
4. **Confirm instance readiness:** Restart/redeploy all instances together and verify health before routing traffic to new-secret issuance.
5. **Record cutover timestamp:** Record the exact UTC timestamp `T_stop` when the **last** old-secret (`SESSION_SECRET`) issuer stops serving traffic.
6. **Retain dual-verification fallback (`>= 35 minutes`):** Keep the `SESSION_SECRET` verification fallback in `classificationHandoff.js` active for at least **35 minutes** (`TTL_MS = 30m` + `5m` clock-skew allowance) after `T_stop`. **Do not remove the fallback** until Phase C is separately authorized.
