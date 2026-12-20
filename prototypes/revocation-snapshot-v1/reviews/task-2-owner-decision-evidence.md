# Task 2 — Owner Decision Evidence Dossier (`OD-04`–`OD-13`)

**Status:** Read-only evidence dossier for owner decision review; **NO decision in this dossier is approved**  
**Baseline:** Phase 2.4G-R3-F1 (`phase-2.4g-r3-owner-decision-register.md`, `phase-2.4g-r3-f1-decision-summary.md`, `phase-2.4g-r3-f1-source-traceability.md`), accepted architecture baselines, and R1.1 (`phase-2.4f-r1.1-independent-review-corrections.md`)  
**Runtime inspected:** Node.js `v22.23.2` (Express `4.22.3` in `package.json`)  

---

## 1. Executive Summary

This dossier provides an evidence-based investigation of the ten unresolved Phase 2.4G Gate A snapshot decisions `OD-04` through `OD-13` to support explicit owner decisions.

- **Evidence-supported (ready for owner decision on technical merit):** `OD-04`, `OD-09`, `OD-10`, `OD-11`, `OD-13`.
- **Owner-decision-required (policy/risk trade-off):** `OD-12` (duplicate tombstone handling; `REV-SNAPSHOT-012` remains blocked/parameterized).
- **External-evidence-required (repository lacks operational/inventory proof):** `OD-05` (raw byte capacity), `OD-06` (lifetime tombstone capacity), `OD-07` (legacy `kid` inventory), `OD-08` (configured `issuerNamespace` inventory).

No recommendation in this dossier is approved, no code or accepted test vectors were modified, and no unresolved rule was implemented.

---

## 2. Scope and Authorization Boundary

- **Already explicitly approved (not reopened):** `OD-01` (`cognishelf.revocation-snapshot.v1`), `OD-02` (exact closed v1 payload shape), `OD-03` (reject unknown members and unsupported schemas; no stripping/fallback), `OD-25` (`completeness.kind === "full"`), `OD-26` (`completeness.scope === "permanent-signing-key-tombstones"`), `OD-27` (`completeness.throughVersion === authoritativeVersion`), `OD-28` (complete permanent-tombstone set meaning through `authoritativeVersion`), and `AC-01`–`AC-08`.
- **In scope (unapproved, evidence-gathering only):** `OD-04` through `OD-13`.
- **Out of scope:** `OD-14`–`OD-24`, `OD-29`, `TI-*`, contract freeze, Phase 2.4H, code/test/vector edits, or infrastructure/key operations.

---

## 3. Sources Inspected and Repository State

### 3.1 Architecture & Review Baselines
- `docs/architecture/parent-identity-assertion-interface.md` (§6.3 `kid` pattern, §9.3–§9.5 revocation/tombstones)
- `docs/architecture/parent-identity-assertion-owner-decisions.md` (Decisions 10, 12, 13.1–13.15)
- `docs/architecture/parent-identity-assertion-contract-readiness.md` (§3.1, §5.1–§5.2)
- `docs/architecture/parent-identity-assertion-security-test-vectors.md` (`REV-SNAPSHOT-012` at line 271)
- `docs/architecture/reviews/phase-2.4f-r1.1-independent-review-corrections.md` (§3–§8)
- `docs/architecture/reviews/phase-2.4g/phase-2.4g-r3-owner-decision-register.md`
- `docs/architecture/reviews/phase-2.4g/phase-2.4g-r3-f1-decision-summary.md`
- `docs/architecture/reviews/phase-2.4g/phase-2.4g-r3-f1-source-traceability.md`

### 3.2 Repository Code & Prototype Inspected
- `package.json` (`express: "4.22.3"`, no JCS or schema-validation dependency installed)
- `server.js` (line 26: `app.use(express.json());` — default Express/body-parser `100kb` limit)
- `server/config/environment.js` (lines 5, 21, 25, 28, 43: `.trim()` used on env vars)
- `server/services/academic/boundedJson.js` (line 48: `new TextDecoder('utf-8', { fatal: true }).decode(...)` then `JSON.parse(...)`)
- `server/services/academic/crossrefService.js` (line 7: `MAX_BYTES = 1024 * 1024`)
- `server/services/academic/openAlexService.js` (line 6: `MAX_BYTES = 2 * 1024 * 1024`)
- `server/services/academic/classificationHandoff.js` (line 46: `JSON.parse(decoded.toString('utf8'))`)
- `server/services/academic/metadataComparison.js`, `classificationBackfill.js`, `doi.js`, `academicClassification.js` (`.trim()`, `.normalize('NFKC'/'NFKD')`, `.toLowerCase()`, `.toUpperCase()` in academic metadata normalization)
- `prototypes/revocation-snapshot-v1/snapshotValidator.js` and `tests/prototype-snapshot-v1.test.js`

---

## 4. Decision-by-Decision Evidence (`OD-04`–`OD-13`)

### OD-04 — Raw JSON Encoding, BOM, and Whitespace
**Classification:** `EVIDENCE-SUPPORTED`

| Evidence Category | Findings |
|---|---|
| **1. Repository-verified facts** | - `boundedJson.js:48` uses `new TextDecoder('utf-8', { fatal: true }).decode(...)` followed by `JSON.parse(...)`.<br>- `classificationHandoff.js:46` uses `JSON.parse(decoded.toString('utf8'))`.<br>- `academicClassification.js`, `metadataComparison.js`, `classificationBackfill.js`, `doi.js`, and `environment.js` use `.trim()`, `.normalize('NFKC'/'NFKD')`, `.toLowerCase()`, and `.toUpperCase()` for domain/env strings.<br>- `snapshotValidator.js` accepts an already-parsed JS object only (`PARSED_OBJECT_INPUT` boundary). |
| **2. Accepted architecture facts** | - `AC-03` requires RFC 8785 JCS over the normalized semantic payload and SHA-256 over exact JCS UTF-8 bytes; raw transport bytes and envelope members are excluded from `payloadDigest`. |
| **3. Technical analysis / inference** | - **BOM trap in Node.js `TextDecoder`:** Under WHATWG Encoding, `new TextDecoder('utf-8', { fatal: true })` defaults to `ignoreBOM: false`, which **silently strips** a leading `EF BB BF` BOM instead of rejecting it. Similarly, `Buffer.toString('utf8')` does not reject invalid UTF-8 (it replaces with `U+FFFD`) and does not reject BOM.<br>- **RFC 8259 JSON:** Permits insignificant whitespace (`0x20`, `0x09`, `0x0A`, `0x0D`) and requires UTF-8 for network interchange without BOM.<br>- Existing academic normalization helpers (`.trim()`, NFKC/NFKD, case folding) must **never** be reused for revocation snapshots because they alter identifier bytes silently. |
| **4. External evidence required** | None for policy selection; cross-language conformance tests will later verify BOM and invalid-UTF-8 rejection before `JSON.parse`. |

- **Alternatives & Trade-offs:**
  - *R1.1 proposal:* Valid UTF-8 only; reject `EF BB BF` BOM; permit JSON insignificant whitespace; decode standard JSON escapes during parsing; no extra trimming/normalization/case-folding. (High interoperability, zero digest ambiguity.)
  - *Alternative A (Prohibit all insignificant whitespace):* Rejects valid RFC 8259 JSON pretty-printed payloads; unnecessary since JCS strips whitespace anyway.
  - *Alternative B (Permit BOM):* Risks cross-language parser divergence (RFC 8259 §8.1 warns against BOM).
- **Recommendation & Rationale (Unapproved):** Adopt R1.1 proposal. Explicitly check raw bytes for `EF BB BF` and valid UTF-8 before `JSON.parse` (do not rely on `Buffer.toString('utf8')` or default `TextDecoder`).
- **Missing Evidence / Owner:** None required to decide policy.
- **Proposed Owner Approval Wording:** `APPROVE valid UTF-8 without BOM; permit JSON-defined insignificant whitespace; decode standard JSON escapes before field grammar validation and apply no additional normalization.`
- **Dependencies:** `OD-02`, `AC-03`.

---

### OD-05 — Raw Snapshot Size
**Classification:** `EXTERNAL-EVIDENCE-REQUIRED`

| Evidence Category | Findings |
|---|---|
| **1. Repository-verified facts** | - `server.js:26` uses `app.use(express.json());` with no explicit `limit` (Express `4.22.3` / `body-parser` default is `100kb`).<br>- `crossrefService.js:7` uses `MAX_BYTES = 1024 * 1024` (1 MiB).<br>- `openAlexService.js:6` uses `MAX_BYTES = 2 * 1024 * 1024` (2 MiB).<br>- No revocation-snapshot endpoint or capacity projection exists in the repository. |
| **2. Accepted architecture facts** | - `AC-02` requires permanent tombstones for the issuer-namespace lifetime; `AC-06` requires fail-closed behavior if state is incomplete. |
| **3. Technical analysis / inference** | - R1.1 arithmetic: 10,000 tombstones of 64 ASCII bytes + JSON quotes/commas ≈ 670,000 bytes, leaving ~378 KB headroom inside `1,048,576` bytes (1 MiB) for fixed fields and whitespace.<br>- Express's default `100kb` limit in `server.js:26` would reject snapshots with ~1,500+ tombstones if a future route used default `express.json()`.<br>- Exceeding the cap rejects pre-parse and fails closed (stops protected traffic). |
| **4. External evidence required** | **Lifetime key-rotation/compromise volume projection** from Parent/KMS operators to confirm 1 MiB covers the expected v1 lifetime without premature fail-closed outage. |

- **Alternatives & Trade-offs:**
  - *R1.1 proposal (`1,048,576` UTF-8 bytes inclusive, pre-parse rejection):* Matches `crossrefService.js` 1 MiB bound and pairs cleanly with `OD-06` (10,000 elements).
  - *Smaller cap (e.g., 100 KiB–256 KiB):* Lower memory footprint, higher risk of premature lifetime exhaustion.
  - *Larger cap (e.g., 2 MiB–4 MiB):* Higher memory/DoS surface, more headroom.
- **Recommendation & Rationale (Unapproved):** Adopt `1,048,576` UTF-8 bytes inclusive if operator capacity evidence confirms 10,000 lifetime tombstones is sufficient.
- **Missing Evidence / Owner:** Lifetime key-management capacity evidence — **Parent / Security Operations**.
- **Proposed Owner Approval Wording:** `APPROVE a maximum raw snapshotPayload size of 1,048,576 UTF-8 bytes, inclusive; reject larger inputs before parsing.`
- **Dependencies:** `OD-04`, `OD-06`; capacity evidence.

---

### OD-06 — Tombstone Count
**Classification:** `EXTERNAL-EVIDENCE-REQUIRED`

| Evidence Category | Findings |
|---|---|
| **1. Repository-verified facts** | - No key-identifier inventory, key-rotation rate, or tombstone-count telemetry exists in the repository. |
| **2. Accepted architecture facts** | - `AC-02` requires complete permanent tombstones for the issuer-namespace lifetime.<br>- `OD-28` (approved) requires the complete permanent tombstone set through `authoritativeVersion`, not a delta or partial collection. |
| **3. Technical analysis / inference** | - Pagination, truncation, or partial application directly violates `OD-28` and `AC-04`/`AC-02` (omitting a tombstone could resurrect a compromised key).<br>- Evaluating the `10,000` cap **before** duplicate handling prevents duplicate entries from bypassing parser resource bounds.<br>- Reaching 10,001 elements fails closed until a new schema version (e.g., v2 with pagination/checkpointing) is approved and deployed. |
| **4. External evidence required** | **Lifetime key-management capacity review** (expected normal rotations + compromise incidents over namespace lifetime) from **Parent / KMS Operators**. |

- **Alternatives & Trade-offs:**
  - *R1.1 proposal (max `10,000` raw elements, inclusive, pre-duplicate-handling):* Bounds `O(t log t)` sort and memory; fits inside 1 MiB (`OD-05`).
  - *Lower/higher cap:* Trades memory/sort cost against time-to-exhaustion.
- **Recommendation & Rationale (Unapproved):** Adopt `10,000` raw elements inclusive, subject to lifetime key-management capacity review.
- **Missing Evidence / Owner:** Lifetime key-management capacity review — **Parent / KMS Operators**.
- **Proposed Owner Approval Wording:** `APPROVE at most 10,000 permanentTombstones elements, inclusive; no truncation, pagination, or partial application in v1.`
- **Dependencies:** `OD-02`, `OD-05`, lifetime key-management capacity review.

---

### OD-07 — Tombstone `kid` Grammar
**Classification:** `EXTERNAL-EVIDENCE-REQUIRED`

| Evidence Category | Findings |
|---|---|
| **1. Repository-verified facts** | - No signing-key `kid` inventory or KMS key-ID samples exist in the repository.<br>- `snapshotValidator.js` currently checks only `typeof el === 'string'`. |
| **2. Accepted architecture facts** | - `parent-identity-assertion-interface.md:183` (§6.3): `kid` is case-sensitive, 1–64 ASCII characters, pattern `^[A-Za-z0-9._-]{1,64}$`.<br>- `parent-identity-assertion-owner-decisions.md:286, 645` (Decision 10): Approves the bounded `kid` for signing tokens and JWKS. |
| **3. Technical analysis / inference** | - Reusing `^[A-Za-z0-9._-]{1,64}$` with exact ASCII byte equality and case preservation ensures a 1:1 identity match between JWKS/JWT `kid` and `permanentTombstones` without Unicode confusables or silent normalization.<br>- However, if any historical/legacy KMS key ID in an existing issuer namespace contains characters outside `[A-Za-z0-9._-]` (e.g., `/`, `:`, `+`, `=`) or exceeds 64 chars, v1 snapshots would fail closed. |
| **4. External evidence required** | **Key-identifier inventory** from **Parent / KMS Operators** confirming all active and historical `kid` values conform to `^[A-Za-z0-9._-]{1,64}$`. |

- **Alternatives & Trade-offs:**
  - *R1.1 proposal (reuse `^[A-Za-z0-9._-]{1,64}$`, exact ASCII case-sensitive):* Zero impedance mismatch with Decision 10.
  - *Separate broader tombstone grammar:* Only justified if legacy `kid` inventory proves incompatible IDs exist.
- **Recommendation & Rationale (Unapproved):** Reuse `^[A-Za-z0-9._-]{1,64}$` with exact case-sensitive ASCII equality once key-identifier inventory confirms compatibility.
- **Missing Evidence / Owner:** Key-identifier inventory — **Parent / KMS Operators**.
- **Proposed Owner Approval Wording:** `APPROVE the existing signing-key kid grammar and exact case-sensitive equality for every snapshot tombstone identifier.`
- **Dependencies:** Decision 10; key-identifier inventory.

---

### OD-08 — Namespace Grammar and Equality
**Classification:** `EXTERNAL-EVIDENCE-REQUIRED`

| Evidence Category | Findings |
|---|---|
| **1. Repository-verified facts** | - No production `issuerNamespace` configuration exists in `.env.example` or `server/config/environment.js`.<br>- Illustrative values in architecture/prototype files are visible ASCII: `'cognishelf-parent-dev'` (`prototype-snapshot-v1.test.js:23`) and `'cognishelf-parent-prod'` (`R1.1:447`). |
| **2. Accepted architecture facts** | - `parent-identity-assertion-contract-readiness.md:123`: `issuerNamespace` is a non-empty case-sensitive configured string, never inferred from transport or token. |
| **3. Technical analysis / inference** | - R1.1 proposes `1–256` visible ASCII bytes (`0x21–0x7E`), exact byte equality, no whitespace or normalization.<br>- Excluding `0x20` (space), controls, and non-ASCII avoids hidden whitespace/Unicode normalization bugs while accommodating URI-like or slug-like namespaces up to 256 bytes. |
| **4. External evidence required** | **Namespace inventory** from **Parent / Platform Owners** confirming all planned environment namespaces fit `1–256` visible ASCII bytes (`0x21–0x7E`). |

- **Alternatives & Trade-offs:**
  - *R1.1 proposal (`1–256` visible ASCII `0x21–0x7E`, exact byte equality):* Simple, unambiguous, cross-language identical.
  - *Configured URI grammar / larger bound / Unicode:* More permissive but introduces URI/Unicode canonicalization risks.
- **Recommendation & Rationale (Unapproved):** Adopt `1–256` visible ASCII bytes (`0x21–0x7E`) with exact case-sensitive byte equality after namespace inventory verification.
- **Missing Evidence / Owner:** Environment namespace inventory — **Parent / Platform Owners**.
- **Proposed Owner Approval Wording:** `APPROVE issuerNamespace as 1–256 visible ASCII bytes with exact case-sensitive configured equality and no normalization.`
- **Dependencies:** `OD-02`; namespace inventory.

---

### OD-09 — Depth and Member Limits
**Classification:** `EVIDENCE-SUPPORTED`

| Evidence Category | Findings |
|---|---|
| **1. Repository-verified facts** | - `snapshotValidator.js` enforces the closed 6-member top-level object (`TOP_LEVEL_MEMBERS`) and 3-member `completeness` object (`COMPLETENESS_MEMBERS`), for 9 total object members and 2 nesting levels (`root` + `completeness` / `permanentTombstones`), but cannot detect duplicate JSON keys already discarded by `JSON.parse`. |
| **2. Accepted architecture facts** | - `OD-02` (approved) fixes the exact closed v1 shape (6 top-level members, 3 nested `completeness` members, 1 scalar-string array `permanentTombstones`).<br>- `OD-03` (approved) rejects unknown members. |
| **3. Technical analysis / inference** | - **Schema-derived counts vs. parser hardening:** The v1 schema itself has **exact** 9 object members (6 + 3) and uses 2 container levels (3 if counting scalar array elements? No, array elements are scalar strings, so root object = level 1, `completeness` or `permanentTombstones` = level 2; R1.1's "maximum 3 container levels" gives 1 defensive level beyond the 2-level v1 shape).<br>- **Duplicate object member names:** Standard `JSON.parse()` in Node.js `v22.23.2` silently applies **last-wins** for duplicate keys (e.g. `{"a":1,"a":2}` → `{"a":2}`). Rejecting duplicate object keys requires a token-aware/streaming JSON parser, not plain `JSON.parse()`. |
| **4. External evidence required** | None for policy decision; implementation will require a token-level parser or duplicate-key check. |

- **Alternatives & Trade-offs:**
  - *R1.1 proposal (max 3 container levels, exact 9 object members, 1 scalar-string array, reject duplicate object member names):* Eliminates last-wins parser divergence and recursive DoS.
  - *Higher defensive parser cap only:* Weakens protection against duplicate-key smuggling.
- **Recommendation & Rationale (Unapproved):** Adopt R1.1 depth, member-count, array-shape, and duplicate-member-name rejection rules.
- **Missing Evidence / Owner:** None for policy decision.
- **Proposed Owner Approval Wording:** `APPROVE the Phase 2.4F-R1.1 v1 depth, member-count, and array-shape limits; reject any excess, nested tombstone element, or duplicate object member name.`
- **Dependencies:** `OD-02`, `OD-03`.

---

### OD-10 — Version Lexical Grammar and Range
**Classification:** `EVIDENCE-SUPPORTED`

| Evidence Category | Findings |
|---|---|
| **1. Repository-verified facts** | - `snapshotValidator.js` intentionally checks only `typeof v === 'number' && Number.isFinite(v)`.<br>- `tests/prototype-snapshot-v1.test.js` (lines 203–231) explicitly demonstrates that `1.5` and `-1` are currently accepted when equal, proving `OD-10` is unresolved. |
| **2. Accepted architecture facts** | - `AC-02` and `AC-06` require nonnegative, monotonic revocation versions that never roll back. |
| **3. Technical analysis / inference** | - **Post-parse JS number vs. original JSON token:** `JSON.parse('{"v":1.0}')`, `JSON.parse('{"v":1e0}')`, and `JSON.parse('{"v":1}')` all produce the exact same JS number `1`. Similarly, `JSON.parse('{"v":9007199254740993}')` silently rounds to `9007199254740992` in IEEE-754 binary64 (`Number.isSafeInteger` is `false` for `9007199254740992`, and `9007199254740993` rounds to an even number that *passes* `Number.isSafeInteger`!).<br>- Therefore, **token-level lexical inspection before numeric conversion** is mandatory to reject `1.0`, `1e0`, `-0`, and > `9007199254740991` consistently across JavaScript, Python, Go, Java, and Rust. |
| **4. External evidence required** | None for policy decision (standard IEEE-754 binary64 / RFC 8259 / RFC 8785 semantics). |

- **Alternatives & Trade-offs:**
  - *R1.1 proposal (`^(?:0|[1-9][0-9]*)$`, range `0..9007199254740991`):* Exact cross-language integer representation without lossy float conversion.
  - *Decimal string or arbitrary-precision integer:* Avoids `2^53 - 1` ceiling but breaks JSON-number interoperability and JCS numeric rules.
- **Recommendation & Rationale (Unapproved):** Adopt R1.1's `^(?:0|[1-9][0-9]*)$` token grammar and `0..9007199254740991` inclusive range, enforced on the original JSON token before numeric conversion.
- **Missing Evidence / Owner:** None.
- **Proposed Owner Approval Wording:** `APPROVE the fully anchored unsigned-decimal lexical grammar and inclusive safe-integer range 0 through 9,007,199,254,740,991.`
- **Dependencies:** `OD-02`; JCS interoperability.

---

### OD-11 — Snapshot Generation Timestamp
**Classification:** `EVIDENCE-SUPPORTED`

| Evidence Category | Findings |
|---|---|
| **1. Repository-verified facts** | - `prototype-snapshot-v1.test.js:30` uses `'2026-12-03T00:00:00.000Z'` illustratively.<br>- `snapshotValidator.js` checks only `typeof === 'string'`. |
| **2. Accepted architecture facts** | - `AC-04` requires binding `authoritativeGeneratedAt`; `AC-05` distinguishes snapshot generation time from attestation/heartbeat freshness. |
| **3. Technical analysis / inference** | - **JS `Date.parse()` pitfalls:** In Node.js `v22.23.2`, `new Date('2030-02-29T00:00:00.000Z')` silently overflows to `2030-03-01` instead of rejecting; `Date.parse` also accepts offsets (`+00:00`), missing milliseconds, and lowercase `t`/`z`.<br>- Requiring `^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$` **plus** Gregorian calendar validation (years `0001–9999`, seconds `00–59`, no leap second `60`) **plus** exact parse-and-format round-trip eliminates silent rollover and precision/offset drift across languages. |
| **4. External evidence required** | None for policy decision. |

- **Alternatives & Trade-offs:**
  - *R1.1 proposal (`YYYY-MM-DDTHH:mm:ss.SSSZ`, years `0001–9999`, Gregorian valid, seconds `00–59`, exact round-trip):* Single canonical string, zero JCS ambiguity.
  - *Epoch integer (`NumericDate`):* Compact, but loses human-readable ISO-8601 consistency and introduces `OD-10`-like precision questions.
- **Recommendation & Rationale (Unapproved):** Adopt R1.1's exact UTC-millisecond syntax with calendar validation and exact round-trip check.
- **Missing Evidence / Owner:** None.
- **Proposed Owner Approval Wording:** `APPROVE the exact canonical UTC-millisecond syntax and validation rules in Phase 2.4F-R1.1 for authoritativeGeneratedAt.`
- **Dependencies:** `OD-02`, envelope time design.

---

### OD-12 — Duplicate Tombstones
**Classification:** `OWNER-DECISION-REQUIRED`

| Evidence Category | Findings |
|---|---|
| **1. Repository-verified facts** | - `snapshotValidator.js` does not reject or deduplicate duplicate tombstones; `UNRESOLVED_POLICY_BOUNDARIES['OD-12']` explicitly flags this.<br>- `tests/prototype-snapshot-v1.test.js:193–199` verifies `['key-a', 'key-a']` is neither rejected nor deduplicated. |
| **2. Accepted architecture facts** | - `parent-identity-assertion-security-test-vectors.md:271`: `REV-SNAPSHOT-012` is **Blocked/parameterized** pending owner approval of `SET_NORMALIZATION`.<br>- `AC-03` requires deterministic JCS/SHA-256 over the normalized payload. |
| **3. Technical analysis / inference** | - All four alternatives below are technically implementable, deterministic, and compatible with `OD-28` if specified unambiguously—the choice is a **security vs. availability policy trade-off**. |
| **4. External evidence required** | Owner risk preference between fail-closed producer-defect exposure vs. silent/logged deduplication availability. |

- **Alternatives & Trade-offs:**

| Alternative | Security & Completeness | Determinism & JCS | Auditability & Defect Visibility | Availability (Fail-Closed) | `REV-SNAPSHOT-012` Impact |
|---|---|---|---|---|---|
| **1. Reject entire snapshot** *(R1.1 rec.)* | Highest strictness; no silent mutation | Deterministic (no digest produced) | High; exposes producer bugs immediately | Lower availability if producer emits duplicate | `REV-SNAPSHOT-012` becomes **Reject (Negative)** |
| **2. Deterministic deduplication** | Preserves set semantics if validated first | Deterministic if deduped before sort/JCS | Masks producer defects unless audited separately | Higher availability | `REV-SNAPSHOT-012` becomes **Accept & Normalize** |
| **3. Require producer-canonical input (sorted + unique)** | Highest strictness; rejects unsorted or duplicate | Input already canonical | High; enforces strict producer contract | Lowest availability (any order/dup error closes traffic) | `REV-SNAPSHOT-012` becomes **Reject (Negative)** |
| **4. Reject + alert** | Same as #1 | Same as #1 | Highest | Same as #1 | Same as #1 |

- **Recommendation & Rationale (Unapproved):** R1.1 recommends **Alternative 1 (Reject entire snapshot before sorting)** to prevent silent many-to-one transformations and surface producer defects early.
- **Missing Evidence / Owner:** Explicit owner policy choice — **Project Owner**.
- **Proposed Owner Approval Wording:** `APPROVE / REVISE / REJECT: duplicate tombstone entries shall [reject the snapshot / be handled by this exact alternative: ___].`
- **Dependencies:** `OD-07`, `OD-13`.

---

### OD-13 — Set Validation and Order
**Classification:** `EVIDENCE-SUPPORTED`

| Evidence Category | Findings |
|---|---|
| **1. Repository-verified facts** | - `snapshotValidator.js` preserves input array order and does not sort.<br>- `tests/prototype-snapshot-v1.test.js:53` asserts `permanentTombstones` is not mutated/sorted. |
| **2. Accepted architecture facts** | - `AC-03` requires RFC 8785 JCS + SHA-256; `parent-identity-assertion-contract-readiness.md:146` notes RFC 8785 JCS preserves array order and does **not** define set ordering. |
| **3. Technical analysis / inference** | - **JS `Array.prototype.sort()` default:** In JavaScript, `[].sort()` sorts by **UTF-16 code units** (which happens to match unsigned ASCII byte order for valid `^[A-Za-z0-9._-]{1,64}$` strings, *provided* validation precedes sorting). However, relying on locale-aware `localeCompare` would diverge across environments.<br>- **Order of operations matters:** Validating schema and every decoded `kid` **before** `OD-12` and sorting prevents invalid/non-ASCII strings from entering the comparator. |
| **4. External evidence required** | None for policy decision (depends on `OD-07` and `OD-12`). |

- **Alternatives & Trade-offs:**
  - *R1.1 proposal (validate all → apply `OD-12` → sort by ascending unsigned ASCII bytes → construct JCS payload):* Makes `payloadDigest` independent of producer array order.
  - *Require already-sorted input:* Stricter producer requirement; fails closed on any out-of-order array.
- **Recommendation & Rationale (Unapproved):** Adopt R1.1 proposal (validate first, apply `OD-12`, sort by ascending unsigned ASCII bytes, then JCS).
- **Missing Evidence / Owner:** None.
- **Proposed Owner Approval Wording:** `APPROVE validation before normalization and ascending unsigned-ASCII ordering of the validated tombstone set before JCS.`
- **Dependencies:** `OD-07`, `OD-12`, `AC-03`.

---

## 5. Summary Status & Cross-Decision Dependencies

| Decision | Topic | Classification | Blocking Dependencies |
|---|---|---|---|
| `OD-04` | Raw JSON encoding, BOM, whitespace | `EVIDENCE-SUPPORTED` | `OD-02`, `AC-03` |
| `OD-05` | Raw snapshot size | `EXTERNAL-EVIDENCE-REQUIRED` | `OD-04`, `OD-06`, capacity evidence |
| `OD-06` | Tombstone count | `EXTERNAL-EVIDENCE-REQUIRED` | `OD-02`, `OD-05`, lifetime capacity review |
| `OD-07` | Tombstone `kid` grammar | `EXTERNAL-EVIDENCE-REQUIRED` | Decision 10, key-ID inventory |
| `OD-08` | Namespace grammar and equality | `EXTERNAL-EVIDENCE-REQUIRED` | `OD-02`, namespace inventory |
| `OD-09` | Depth and member limits | `EVIDENCE-SUPPORTED` | `OD-02`, `OD-03` |
| `OD-10` | Version lexical grammar and range | `EVIDENCE-SUPPORTED` | `OD-02`, JCS interoperability |
| `OD-11` | Snapshot generation timestamp | `EVIDENCE-SUPPORTED` | `OD-02`, envelope time design |
| `OD-12` | Duplicate tombstones | `OWNER-DECISION-REQUIRED` | `OD-07`, `OD-13` |
| `OD-13` | Set validation and order | `EVIDENCE-SUPPORTED` | `OD-07`, `OD-12`, `AC-03` |

---

## 6. Explicit List of Decisions Remaining Unapproved

The following remain **unapproved** after this dossier:
- **Snapshot serialization/validation:** `OD-04`, `OD-05`, `OD-06`, `OD-07`, `OD-08`, `OD-09`, `OD-10`, `OD-11`, `OD-12`, `OD-13`.
- **Digest, envelopes, trust, protocol, acknowledgement:** `OD-14`, `OD-15`, `OD-16`, `OD-24`, `OD-29`, `TI-04A`, `TI-05A`.
- **Operational/Gate B & C:** `OD-17`–`OD-22`, `OD-23A`–`23E`, `TI-01`–`TI-03`, `TI-04B`, `TI-05B`, `TI-06`–`TI-11`.

---

## 7. Suggested Next Implementation Gate (Conditional on Owner Approval)

1. **Owner & Operator Actions:**
   - Supply external inventories/capacity evidence for `OD-05`, `OD-06`, `OD-07`, `OD-08`.
   - Issue explicit `APPROVE / REVISE / REJECT` responses for `OD-04`–`OD-13` (especially `OD-12` to unblock `REV-SNAPSHOT-012`).
2. **Conditional Next Prototype Step (only after explicit owner approval of `OD-04`–`OD-13`):**
   - Implement a non-production raw-byte parser + token-level validator + canonicalizer prototype (`OD-04`–`OD-13`) and verify against `REV-SNAPSHOT-*` semantics, while keeping `OD-14`–`OD-16` explicitly deferred until approved.
