# Task 3 — Owner Approval Readiness & Decision Package (`OD-04`–`OD-13`)

**Status:** Owner governance and approval readiness package; **NO decision in this package is approved**  
**Scope:** Gate A snapshot serialization, bounds, lexical grammar, duplicate handling, and set-normalization decisions (`OD-04`–`OD-13`)  
**Implementation authority:** None (conditional on explicit owner approvals; `OD-14`–`OD-16` remain deferred)  

---

## 1. Executive Summary

This package prepares the Project Owner to issue explicit `APPROVE`, `REVISE`, or `REJECT` decisions for the ten remaining Gate A snapshot payload decisions (`OD-04`–`OD-13`), building on the Task 1 structural prototype (`snapshotValidator.js`, 14 passing unit tests for `OD-01`–`OD-03` and `OD-25`–`OD-28`) and the Task 2 evidence dossier (`task-2-owner-decision-evidence.md`).

- **Ready for owner decision on technical evidence (`5`):** `OD-04`, `OD-09`, `OD-10`, `OD-11`, `OD-13` (`EVIDENCE-SUPPORTED`).
- **Requires explicit owner risk-policy choice (`1`):** `OD-12` (`OWNER-DECISION-REQUIRED`; unblocks `REV-SNAPSHOT-012`).
- **Blocked on external operational/inventory evidence (`4`):** `OD-05`, `OD-06`, `OD-07`, `OD-08` (`EXTERNAL-EVIDENCE-REQUIRED`).
- **Explicitly deferred:** `OD-14` (digest text encoding), `OD-15` (timestamp-attestation envelope), `OD-16` (heartbeat/lease envelope), `OD-17`–`OD-24`, `OD-29`, and `TI-*`.

---

## 2. Consolidated Owner Decision Matrix (`OD-04`–`OD-13`)

| ID & Topic | Classification | Existing Repository Evidence | Accepted Architecture Constraints | Proposed R1.1 Recommendation | Alternatives & Trade-offs | External Evidence Requirements | Responsible Owner | Dependencies | Exact Proposed Approval Wording | Current Status |
|---|---|---|---|---|---|---|---|---|---|---|
| **OD-04** Raw JSON encoding, BOM, and whitespace | `EVIDENCE-SUPPORTED` | `boundedJson.js:48` (`TextDecoder('utf-8',{fatal:true})` strips BOM by default); `classificationHandoff.js:46` (`Buffer.toString('utf8')` replaces invalid bytes); academic services use `.trim()` / `NFKC` / `NFKD` / case-folding (unsafe for snapshots); `snapshotValidator.js` takes parsed JS object only | `AC-03`: RFC 8785 JCS + SHA-256 over normalized payload; raw transport/envelope bytes excluded | Valid UTF-8 only; reject `EF BB BF` BOM; permit JSON insignificant whitespace (`0x20,0x09,0x0A,0x0D`); decode standard JSON escapes; no trimming, Unicode normalization, case folding, or coercion | *R1.1* (interoperable, digest-safe) vs. *No whitespace* (breaks pretty JSON) vs. *Permit BOM* (cross-runtime divergence) | None for policy selection | Project Owner | `OD-02`, `AC-03` | `APPROVE valid UTF-8 without BOM; permit JSON-defined insignificant whitespace; decode standard JSON escapes before field grammar validation and apply no additional normalization.` | Unapproved |
| **OD-05** Raw snapshot size | `EXTERNAL-EVIDENCE-REQUIRED` | `server.js:26` uses default `express.json()` (`100kb`); `crossrefService.js:7` uses `1024*1024` (1 MiB); `openAlexService.js:6` uses `2*1024*1024` (2 MiB); no snapshot capacity data in repo | `AC-02`: lifetime permanent tombstones; `AC-06`: incomplete/rejected state fails closed | Maximum `1,048,576` raw UTF-8 bytes inclusive (including permitted whitespace, excluding transport/envelope); reject pre-parse | *1 MiB* (covers ~10k 64-byte kids + ~378 KB headroom) vs. *Smaller* (early exhaustion) vs. *Larger* (higher DoS/memory bound) | Lifetime key-rotation/compromise volume projection confirming 1 MiB suffices | Project Owner (with Parent / Security Ops evidence) | `OD-04`, `OD-06`; capacity evidence | `APPROVE a maximum raw snapshotPayload size of 1,048,576 UTF-8 bytes, inclusive; reject larger inputs before parsing.` | Unapproved |
| **OD-06** Tombstone count | `EXTERNAL-EVIDENCE-REQUIRED` | No key-ID inventory, rotation telemetry, or tombstone-count projection in repo | `AC-02`: permanent tombstones; `OD-28`: complete set through `authoritativeVersion` (no partial/delta) | Maximum `10,000` raw array elements inclusive, counted before duplicate handling; no truncation or pagination in v1 | *10,000* (bounds `O(t log t)` sort & fits 1 MiB) vs. *Lower/Higher* (trades memory vs. exhaustion horizon) | Lifetime key-management capacity review (normal rotations + compromises) | Project Owner (with Parent / KMS Ops evidence) | `OD-02`, `OD-05`; lifetime capacity review | `APPROVE at most 10,000 permanentTombstones elements, inclusive; no truncation, pagination, or partial application in v1.` | Unapproved |
| **OD-07** Tombstone `kid` grammar | `EXTERNAL-EVIDENCE-REQUIRED` | No KMS key-ID samples in repo; `snapshotValidator.js` checks `typeof === 'string'` only | Interface §6.3 (`183`) & Decision 10 (`286, 645`): signing `kid` is `^[A-Za-z0-9._-]{1,64}$`, case-sensitive ASCII | Reuse `^[A-Za-z0-9._-]{1,64}$` with exact case-sensitive ASCII byte equality | *Reuse Decision 10 grammar* (1:1 JWKS/JWT match) vs. *Broader legacy grammar* (only if incompatible historical IDs exist) | Active and historical KMS `kid` inventory confirming regex compatibility | Project Owner (with Parent / KMS Ops evidence) | Decision 10; key-ID inventory | `APPROVE the existing signing-key kid grammar and exact case-sensitive equality for every snapshot tombstone identifier.` | Unapproved |
| **OD-08** Namespace grammar and equality | `EXTERNAL-EVIDENCE-REQUIRED` | No `issuerNamespace` in `.env.example` or `environment.js`; illustrative values `'cognishelf-parent-dev'` / `'cognishelf-parent-prod'` | Readiness §5.1 (`123`): non-empty case-sensitive configured string, never inferred from transport/token | `1–256` visible ASCII bytes (`0x21–0x7E`), exact byte equality, no whitespace or normalization | *Visible ASCII 1–256* (no whitespace/Unicode bugs) vs. *URI grammar / larger / Unicode* (canonicalization risk) | Planned environment `issuerNamespace` inventory confirming `0x21–0x7E`, 1–256 bytes | Project Owner (with Parent / Platform Owners) | `OD-02`; namespace inventory | `APPROVE issuerNamespace as 1–256 visible ASCII bytes with exact case-sensitive configured equality and no normalization.` | Unapproved |
| **OD-09** Depth and member limits | `EVIDENCE-SUPPORTED` | `snapshotValidator.js` enforces closed 6+3=9 members on parsed objects, but `JSON.parse` silently applies last-wins to duplicate keys | `OD-02` (closed 6+3 v1 shape); `OD-03` (reject unknown members); `REV-SNAPSHOT-003` (reject duplicate members) | Max 3 container levels; exact 9 object members (6+3); 1 scalar-string array; reject duplicate object member names | *R1.1 closed limits + duplicate-key rejection* vs. *Higher defensive cap only* (risks duplicate-key smuggling) | None for policy selection (requires token-level parser at implementation) | Project Owner | `OD-02`, `OD-03` | `APPROVE the Phase 2.4F-R1.1 v1 depth, member-count, and array-shape limits; reject any excess, nested tombstone element, or duplicate object member name.` | Unapproved |
| **OD-10** Version lexical grammar and range | `EVIDENCE-SUPPORTED` | `snapshotValidator.js` checks finite JS number only; `prototype-snapshot-v1.test.js:203–231` shows `1.5` & `-1` currently pass when equal | `AC-02`, `AC-06`: nonnegative monotonic versions; `OD-27`: `throughVersion === authoritativeVersion` | Original JSON token matches `^(?:0|[1-9][0-9]*)$`; value `0..9007199254740991` (`2^53-1`); reject signs, fractions, exponents, leading zeroes, strings, lossy floats | *R1.1 token grammar + safe-int range* (cross-language exact) vs. *String / BigInt* (breaks JSON-number JCS rules) | None for policy selection | Project Owner | `OD-02`; JCS interoperability | `APPROVE the fully anchored unsigned-decimal lexical grammar and inclusive safe-integer range 0 through 9,007,199,254,740,991.` | Unapproved |
| **OD-11** Snapshot generation timestamp | `EVIDENCE-SUPPORTED` | `prototype-snapshot-v1.test.js:30` uses `'2026-12-03T00:00:00.000Z'`; `snapshotValidator.js` checks `typeof === 'string'` only | `AC-04`: bind `authoritativeGeneratedAt`; `AC-05`: distinct from attestation/heartbeat freshness | Exact `YYYY-MM-DDTHH:mm:ss.SSSZ`, years `0001–9999`, valid Gregorian calendar, seconds `00–59` (no `60`), uppercase `T`/`Z`, exact round-trip | *R1.1 UTC-ms string* (prevents JS `Date` rollover like `2030-02-29` → `03-01` & offset drift) vs. *Epoch integer* | None for policy selection | Project Owner | `OD-02`; envelope time design | `APPROVE the exact canonical UTC-millisecond syntax and validation rules in Phase 2.4F-R1.1 for authoritativeGeneratedAt.` | Unapproved |
| **OD-12** Duplicate tombstones | `OWNER-DECISION-REQUIRED` | `snapshotValidator.js` neither rejects nor deduplicates; `prototype-snapshot-v1.test.js:193–199` tests non-action | `REV-SNAPSHOT-012` (`271`) is **Blocked/parameterized**; `AC-03` requires deterministic JCS/SHA-256 | R1.1 recommends rejecting the entire snapshot before sorting | See Section 4 (4 alternatives: Reject; Deduplicate; Producer-canonical; Reject+alert) | Owner risk preference (fail-closed defect exposure vs. availability) | Project Owner | `OD-07`, `OD-13` | `APPROVE / REVISE / REJECT: duplicate tombstone entries shall [reject the snapshot / be handled by this exact alternative: ___].` | Unapproved |
| **OD-13** Set validation and order | `EVIDENCE-SUPPORTED` | `snapshotValidator.js` preserves input order; `prototype-snapshot-v1.test.js:53` verifies no sorting | `AC-03`: JCS preserves array order; Readiness §5.2 (`146`): `SET_NORMALIZATION` required; `REV-SNAPSHOT-011` | Parse → validate schema & every decoded `kid` → apply `OD-12` → sort by ascending unsigned ASCII bytes → JCS | *Validate-then-sort* (order-independent digest) vs. *Require already-sorted input* (stricter, fails closed on unsorted) | None for policy selection (depends on `OD-07`, `OD-12`) | Project Owner | `OD-07`, `OD-12`, `AC-03` | `APPROVE validation before normalization and ascending unsigned-ASCII ordering of the validated tombstone set before JCS.` | Unapproved |

---

## 3. Prioritised External Evidence Collection Requests (`OD-05`–`OD-08`)

No production values are invented here. Implementation of `OD-05`–`OD-08` cannot be finalised until the following external evidence is supplied and verified:

| Decision | Required Evidence | Responsible Owner | Acceptance Criteria | Verification Method |
|---|---|---|---|---|
| **OD-05** Raw snapshot size | Lifetime payload-size projection covering fixed v1 fields, permitted whitespace, and maximum lifetime tombstone count | Parent / Security Operations | Demonstrates that `1,048,576` UTF-8 bytes (1 MiB) accommodates projected namespace lifetime state with margin, or specifies a justified alternative | Arithmetic check against `OD-06` max count × max `kid` byte length (64B) + JSON overhead, signed off by Security Ops |
| **OD-06** Tombstone count | Historical and projected signing-key rotation cadence + emergency compromise budget over issuer-namespace lifetime | Parent / KMS Operators | Confirms `10,000` permanent tombstones exceeds expected namespace lifetime retirements/compromises without triggering premature fail-closed outage | Written capacity sign-off comparing annual rotation/compromise rate × namespace lifetime against `10,000` (and defining v2 migration trigger) |
| **OD-07** Tombstone `kid` grammar | Non-secret inventory/regex audit of all active and historical KMS/signing `kid` formats in target issuer namespaces | Parent / KMS Operators | 100% of active and historical `kid` values match `^[A-Za-z0-9._-]{1,64}$` with no legacy characters outside `[A-Za-z0-9._-]` | Automated pattern check run by KMS Ops over key-ID metadata (redacting any sensitive IDs), returning pass/fail + exception list |
| **OD-08** Namespace grammar & equality | Inventory of planned `issuerNamespace` configuration strings across dev, staging, and production environments | Parent / Platform Owners | Every configured `issuerNamespace` is 1–256 bytes of visible ASCII (`0x21–0x7E`), contains no whitespace/controls, and requires exact case-sensitive match | Config-registry check confirming byte length and `0x21–0x7E` membership for all environments (values redacted if sensitive) |

---

## 4. `OD-12` Decision Path & Alternatives (Special Attention)

`OD-12` governs duplicate entries in `permanentTombstones` (e.g. `["key-a", "key-a"]`). Because `REV-SNAPSHOT-012` is explicitly **Blocked/parameterized** until `SET_NORMALIZATION` is approved, the Project Owner must select one exact rule:

| Alternative | Security & Completeness (`OD-28`) | Determinism & JCS (`AC-03`) | Auditability & Producer Defect Visibility | Availability (Fail-Closed Impact) | `REV-SNAPSHOT-012` Outcome |
|---|---|---|---|---|---|
| **1. Reject entire snapshot** *(R1.1 recommendation)* | **High:** Zero silent mutation; refuses ambiguous producer output | **Deterministic:** Rejected before JCS; no digest produced | **High:** Immediately surfaces producer serialization/set bugs | **Lower:** A duplicate entry in an authoritative snapshot fails closed until producer fixes it | `REV-SNAPSHOT-012` → **Negative (Reject)** |
| **2. Deterministic deduplication** | **Preserved** if and only if all entries are validated (`OD-07`) before deduplication | **Deterministic:** Deduplicated + sorted (`OD-13`) yields one canonical JCS digest | **Low unless logged:** Silent many-to-one reduction can mask producer bugs | **Higher:** Tolerates duplicate-emitting producers without outage | `REV-SNAPSHOT-012` → **Positive (Accept & Normalize)** |
| **3. Require producer-canonical input** *(sorted + unique)* | **High:** Enforces strict producer-side canonicalization | **Deterministic:** Input is already unique and sorted | **High:** Rejects both duplicates and out-of-order arrays | **Lowest:** Any sorting or uniqueness defect closes protected traffic | `REV-SNAPSHOT-012` → **Negative (Reject)** |
| **4. Reject and alert** | **High** (same as #1) | **Deterministic** (same as #1) | **Highest:** Fails closed and emits structured security/ops alert | **Lower** (same as #1) | `REV-SNAPSHOT-012` → **Negative (Reject)** |

### Dependency Between `OD-12` and `OD-13`
- **`OD-13` depends directly on `OD-12` (and `OD-07`):** The processing pipeline order is:
  1. Parse raw JSON (`OD-04`, `OD-09`) and validate closed v1 schema (`OD-01`–`OD-03`, `OD-25`–`OD-27`).
  2. Validate every decoded `kid` string against `OD-07` (`^[A-Za-z0-9._-]{1,64}$`).
  3. **Apply `OD-12`** (either reject on duplicate, or deterministically deduplicate).
  4. **Apply `OD-13`** (sort the validated, duplicate-resolved `kid` set by ascending unsigned ASCII bytes).
  5. Serialize normalized payload with RFC 8785 JCS (`AC-03`).
- `OD-13` cannot be finalized into executable normalization code or unblock `REV-SNAPSHOT-011`/`REV-SNAPSHOT-012` until `OD-12` is explicitly decided.

---

## 5. Owner Response & Sign-Off Sheet (Unfilled)

> **Instructions:** For each item below, the Project Owner should record `APPROVE`, `REVISE: <exact replacement>`, or `REJECT: <selected alternative and rationale>`.

- **OD-04 (Raw JSON encoding, BOM, whitespace):** `[ ] APPROVE   [ ] REVISE: ___   [ ] REJECT: ___`
- **OD-05 (Raw snapshot size — `1,048,576` UTF-8 bytes):** `[ ] APPROVE (pending capacity evidence)   [ ] REVISE: ___   [ ] REJECT: ___`
- **OD-06 (Tombstone count — `10,000` elements):** `[ ] APPROVE (pending capacity evidence)   [ ] REVISE: ___   [ ] REJECT: ___`
- **OD-07 (Tombstone `kid` grammar — `^[A-Za-z0-9._-]{1,64}$`):** `[ ] APPROVE (pending key-ID inventory)   [ ] REVISE: ___   [ ] REJECT: ___`
- **OD-08 (Namespace grammar — `1–256` visible ASCII `0x21–0x7E`):** `[ ] APPROVE (pending namespace inventory)   [ ] REVISE: ___   [ ] REJECT: ___`
- **OD-09 (Depth & member limits — 3 levels, 9 members, no dup keys):** `[ ] APPROVE   [ ] REVISE: ___   [ ] REJECT: ___`
- **OD-10 (Version lexical grammar & range — `^(?:0|[1-9][0-9]*)$`, `0..9007199254740991`):** `[ ] APPROVE   [ ] REVISE: ___   [ ] REJECT: ___`
- **OD-11 (Generation timestamp — `YYYY-MM-DDTHH:mm:ss.SSSZ`, round-trip):** `[ ] APPROVE   [ ] REVISE: ___   [ ] REJECT: ___`
- **OD-12 (Duplicate tombstones — select one):** `[ ] Alt 1: Reject snapshot   [ ] Alt 2: Deterministic dedup   [ ] Alt 3: Producer-canonical   [ ] Alt 4: Reject + alert   [ ] REJECT/OTHER: ___`
- **OD-13 (Set validation & order — validate, apply OD-12, ASCII sort, JCS):** `[ ] APPROVE   [ ] REVISE: ___   [ ] REJECT: ___`

---

## 6. Dependency Map & Recommended Approval Sequence

1. **Step 1 — Collect external evidence (parallel):** Gather KMS `kid` inventory (`OD-07`), namespace inventory (`OD-08`), and lifetime capacity projections (`OD-05`, `OD-06`).
2. **Step 2 — Decide encoding & parser bounds:** `OD-04` → `OD-09` (depends on `OD-02`, `OD-03`) → `OD-05` & `OD-06` (once capacity evidence is attached).
3. **Step 3 — Decide token & calendar grammars:** `OD-10` (version token/range) and `OD-11` (UTC-ms timestamp).
4. **Step 4 — Decide identifier, duplicate, and ordering rules:** `OD-07` & `OD-08` (with inventories) → `OD-12` (owner policy choice) → `OD-13` (depends on `OD-07`, `OD-12`, `AC-03`).

---

## 7. Outstanding Blockers & Conditions Before Implementation Can Begin

Implementation of raw parsing, lexical validation, duplicate handling, and set canonicalization (`OD-04`–`OD-13`) is **BLOCKED** until all of the following are satisfied:

1. **Explicit owner approvals** recorded for all ten decisions `OD-04` through `OD-13`.
2. **External evidence attached** for `OD-05`, `OD-06`, `OD-07`, and `OD-08`.
3. **`REV-SNAPSHOT-012` unblocked** by explicit `OD-12` selection.
4. **Scope boundary preserved:** `OD-14` (digest text encoding), `OD-15` (timestamp-attestation envelope), and `OD-16` (heartbeat/lease envelope) remain **deferred** until separately approved; `snapshotValidator.js` and `prototype-snapshot-v1.test.js` remain unmodified until the next authorized prototype gate.
