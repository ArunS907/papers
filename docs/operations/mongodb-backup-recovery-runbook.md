# MongoDB Backup and Recovery Runbook (Papers Standalone)

**Status:** Operational runbook — **NOT YET TESTED OR VERIFIED AGAINST LIVE ATLAS**  
**Scope:** Standalone Papers MongoDB database (`Paper`, `UserPaper`, `Category`, `Reminder`, `User`, `sessions`). Does **not** cover Parent Identity Assertion (`TI-06`, `TI-11`) or revocation-tombstone anti-rollback.

---

## 1. Atlas Capabilities vs. Verified Configuration

| Capability | Atlas Feature Availability | Current Project Status |
|---|---|---|
| Automated cloud snapshots | Available on MongoDB Atlas M10+ (and limited scheduled/on-demand on shared tiers depending on plan) | **Not verified / not configured in repo** |
| Continuous Cloud Backup / PITR (Point-in-Time Recovery) | Available on Atlas M10+ dedicated clusters with oplog window | **Not verified / not configured in repo** |
| Isolated restore target | Atlas supports restoring a snapshot/PITR point to a separate cluster or database | **Not tested** |

> [!NOTE]
> **Atlas `M0` Free Cluster Backups (Optional Private Preview):** MongoDB Atlas offers an optional Free Cluster Backups **private preview** for `M0` clusters. **Availability is not guaranteed**, and this runbook does **not** imply the preview is enabled for the user's account. If available and enabled, it provides **daily snapshots with four-snapshot retention** at an indicative rate of **\$0.10/day, capped at \$3/month per cluster** (both pricing and preview availability are **subject to change**). It is **not** equivalent to `M10+` dedicated-cluster continuous backup / PITR. Operators must still verify actual backup configuration in Atlas and perform an isolated restore test.

> [!WARNING]
> No backup schedule, RPO/RTO target, or restore test has been executed or verified in this repository. Do not treat this runbook as proof of tested recoverability until Step 6B / operational drills record actual restore evidence.

---

## 2. Target Schedule & Recovery Objectives (Recommended — Unapproved)
- **Backup schedule:** Daily automated snapshots (minimum) + Continuous Backup / PITR enabled if tier supports it.
- **Restore-test cadence:** Quarterly (and before any major schema/migration change).
- **Proposed objectives (to be confirmed by owner/operator):** RPO `<= 24h` (snapshot) or `<= 5m` (PITR); RTO `<= 2h`.

---

## 3. Prerequisites
1. Atlas Project Owner / Backup Admin role access (least-privilege, MFA-enabled).
2. Isolated restore target cluster/database URI (never restore directly over live production).
3. Known `SESSION_SECRET` and `CLASSIFICATION_HANDOFF_SECRET` behavior: restoring an older `sessions` snapshot may restore expired/revoked sessions (TTL index cleans expired ones); `SESSION_SECRET` mismatch invalidates cookies.

---

## 4. Restoration Procedure (Into Isolated Environment)
1. **Freeze writes (if applicable):** Put target staging/maintenance app in maintenance mode or point a fresh isolated app instance at the restore target.
2. **Select restore point:** In Atlas Backup → Snapshots (or Point-in-Time), choose the verified snapshot/UTC timestamp.
3. **Restore to isolated target:** Choose **Restore to another cluster** (never overwrite live production in-place during verification).
4. **Configure network & app:** Point a staging/verification Papers instance's `MONGODB_URI` to the restored cluster; verify Atlas IP allowlist.
5. **Start app & verify:** Run `npm start` and verify:
   - Startup connects and `GET /api/health/ready` returns `200`.
   - Record counts for `papers`, `userpapers`, `categories`, `reminders`, `users` match expected pre-incident counts.
   - Sample read/login/CRUD check succeeds for a test account.

---

## 5. Failure Scenarios & Operational Responsibilities
- **Accidental collection drop / bad script:** Restore PITR/snapshot to isolated cluster, export affected collection/records, validate integrity, and selectively reconcile.
- **Atlas tier lacks PITR (e.g., M0 Free):** Rely on scheduled `mongodump` to encrypted private storage before risky operations; accept up-to-24h RPO.
- **Corrupted snapshot / failed restore:** Fall back to prior known-good snapshot and escalate to Atlas Support / Database Owner.
- **Responsible roles:** Database / Platform Operator executes backups and restores; Project Owner authorizes production cutover or data reconciliation.
