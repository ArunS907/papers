# Phase 2.4G-R3 — Decision Granularity Traceability

**Status:** Evidence map for the owner decision package  
**Verification date:** 2026-11-24  

## 1. Source inventory and integrity

### Independently verified files

| Source | SHA-256 | Verification status |
|---|---|---|
| `docs/architecture/parent-identity-assertion-interface.md` | `5E765B993B2091ADA042AE8C28CADF3FBAFB255E50D1C150ECA3A1CFDA64EBF5` | Independently calculated; matches accepted handover value |
| `docs/architecture/parent-identity-assertion-owner-decisions.md` | `A72C2FDEA133B4E85FC6312B5A4B6C2C3A3A0BFB74A8380AE11D5CEC8CCC3F6D` | Independently calculated; matches accepted handover value |
| `docs/architecture/parent-identity-assertion-security-test-vectors.md` | `9D731DB063B2BCE4DB39C275CDB4BDA5B924C9584FCCDBAA8158846F57D8F033` | Independently calculated; matches accepted R3 handover value |
| `docs/architecture/parent-identity-assertion-contract-readiness.md` | `9C76F7BD1E867F323ABE10266320D131033A3603FD12CC8F84E0519150338691` | Independently calculated; matches accepted handover value |
| `docs/architecture/reviews/phase-2.4f-r1-snapshot-contract-precision-refinement.md` | `4F0B510E63DAAB2FCFF5E42996571235961B72B890AFA64912A31E4E775C0772` | Independently calculated; matches recorded R1 value |
| `docs/architecture/reviews/phase-2.4f-r1.1-independent-review-corrections.md` | `B3E38A9BAFF018E746E5DE212C1CDC544E8798EEA716234A2AFC52DFFA4B2521` | Independently calculated; matches recorded R1.1 value |

### Requested artifacts not available as standalone files

| Requested artifact | Finding | Handling |
|---|---|---|
| Phase 2.4D readiness review artifacts | No separate review file found | Current hash-verified contract-readiness baseline was used; no missing review text was reconstructed |
| Phase 2.4E-R3 review artifacts | No separate review file found | Reconciled hash-verified baseline and interface changelog were used; no standalone review hash can be reported |
| Phase 2.4F original proposal | No saved proposal file found | Preserved R1/R1.1 reports were used for refinements; the original chat proposal was not treated as an independently verifiable file |

### 1.1 Superseded R1 decision mapping

| R1 ID | Current R3 IDs | Gate separation |
|---|---|---|
| `TI-04` | `TI-04A`, `TI-04B` | `TI-04A` Gate A normative trust/authentication profile; `TI-04B` Gate B deployed trust-root and credential operations |
| `TI-05` | `TI-05A`, `TI-05B` | `TI-05A` Gate A normative control protocol; `TI-05B` Gate B production transport deployment |
| `OD-23` | `OD-23A`, `OD-23B`, `OD-23C`, `OD-23D`, `OD-23E` | Five independent Gate C decisions: shared framework, Links, Papers, Books, and Notes |

Superseded IDs are retained only for historical R1-to-R2 mapping and are not current R3 decisions.

## 2. Approved-constraint traceability

| Register ID | Primary source and exact section/heading | Supporting source |
|---|---|---|
| AC-01 | Interface §9.5, **Emergency key-compromise mode**; owner Decision 13.1–13.2 | Readiness §5.3–5.5 and §6 `ATTESTATION_ENVELOPE`, `CONTROL_TRANSPORT` |
| AC-02 | Interface §9.5.1, **Permanent compromised-key tombstones**; §9.5.2 | Owner Decision 13.3, 13.5, 13.12; vectors `REV-SNAPSHOT-013–014`, `FAIL-015` |
| AC-03 | Interface §9.5.2, paragraph beginning **Approved conceptual reconciliation** | Owner Decision 13.8; readiness §5.1 and CONS-004; vectors `REV-SNAPSHOT-001–012` |
| AC-04 | Interface §9.5.2, completeness and timestamp-binding paragraphs | Owner Decision 13.6 and 13.9; readiness §5.1 and §5.3 |
| AC-05 | Interface §9.5.2 heartbeat/lease paragraphs | Owner Decision 13.7; readiness §5.5; vectors `REV-FRESH-007–011`, `REV-HB-001`, `REV-RESTORE-013` |
| AC-06 | Interface §9.5.2, **Startup and restoration anti-rollback sequence** | Owner Decision 13.4, 13.5, 13.12, 13.15; vectors `REV-RESTORE-001–013` |
| AC-07 | Interface §9.5.2 paragraph beginning **Successful delivery is not successful application** | Owner Decision 13.11 and 13.13; readiness §5.5 item 8 |
| AC-08 | Interface §9.3, **Normal rotation**; §9.4, **Normal JWKS outage mode**; §9.5 | Owner Decision 12; readiness CONS-003; vectors `JWKS-006`, `JWKS-016` |

## 3. Snapshot and canonicalization decision traceability

| Register ID | Primary source and exact section/heading | Supporting source / affected vectors |
|---|---|---|
| OD-01 | R1.1 §1 and §12; readiness §5.1, **Non-normative versioned snapshot schema outline** | Owner Decision 13.6/13.8; `REV-SCHEMA-005` remains proposed |
| OD-02 | R1.1 §1; §3.4; §7 examples | Interface §9.5.2; readiness §5.1; accepted `REV-SNAPSHOT-001`, `003–005` |
| OD-03 | R1.1 §3.4, §7.10, §11 R1-14/R1-15 | Readiness §5.1 compatibility paragraph and §5.2 item 5 |
| OD-04 | R1.1 §1.1; §3.1; §7.0 | Accepted AC-03; proposed `REV-CANON-002–004` |
| OD-05 | R1.1 §3 table and §3.1 | Proposed `REV-LIMIT-001–002` |
| OD-06 | R1.1 §3 table and §3.2 | Proposed `REV-LIMIT-003–004` |
| OD-07 | Interface §6.3 token header rules (`kid`); owner Decision 10 | R1.1 §6; proposed `REV-KID-001–004` |
| OD-08 | Readiness §5.1 `issuerNamespace`; R1.1 §3.3 | Proposed `REV-LIMIT-005`; accepted `REV-SNAPSHOT-007` |
| OD-09 | R1.1 §3 table and §3.4 | Proposed `REV-LIMIT-006–007`; accepted `REV-SNAPSHOT-003–005` |
| OD-10 | R1.1 §4, **authoritativeVersion integer representation** | Proposed `REV-VERSION-001–004`; accepted `REV-SNAPSHOT-004`, `007–008` |
| OD-11 | R1.1 §5, **authoritativeGeneratedAt timestamp representation** | Proposed `REV-TIME-001–004`; accepted `REV-SNAPSHOT-008`, `REV-FRESH-001–011` |
| OD-12 | Readiness §5.2 item 2; R1.1 §7.8 and §11 R1-12 | Accepted `REV-SNAPSHOT-012`, explicitly blocked/parameterized |
| OD-13 | Readiness §5.2 items 1, 3, 4, 6; R1.1 §7.3–7.5 and §11 R1-13 | Accepted `REV-SNAPSHOT-011–012`; proposed `REV-CANON-001` |
| OD-14 | Interface §9.5.2 and readiness §5.1/§6 `ATTESTATION_ENVELOPE` | R1.1 §7.7 states digest text encoding is unresolved; accepted `REV-SNAPSHOT-009` |

## 4. Evidence-envelope and operational-value traceability

| Register ID | Primary source and exact section/heading | Supporting source / affected vectors |
|---|---|---|
| OD-15 | Readiness §5.3, **Timestamp attestation**; R1.1 §7.7 | Interface §9.5.2; owner Decision 13.9; accepted `REV-FRESH-001–006` |
| OD-16 | Readiness §5.4, **Authoritative heartbeat/lease** | Interface §9.5.2; owner Decision 13.7; accepted `REV-HB-001–008` |
| OD-17 | Readiness §6 `RF_MAX_AGE` | Interface §9.5.2 freshness paragraphs; vectors `REV-FRESH-001`, `003`, `005`, `007–009` |
| OD-18 | Readiness §6 `RC_SKEW` | Owner Decision 13.10; vectors `REV-FRESH-001`, `003–004`, `007`, `009` |
| OD-19 | Readiness §6 `CLOCK_HEALTH_LIMIT` | Owner Decision 13.10; readiness §5.5 item 7 |
| OD-20 | Readiness §6 `HEARTBEAT_VALIDITY` | Readiness §5.4; vectors `REV-HB-001`, `005–007` |
| OD-21 | Readiness §6 `PROPAGATION_SLO` | Interface §9.5.2 event-failure/exposure paragraph; owner Decision 13.14 |
| OD-22 | Readiness §6 `LIFECYCLE_SLO` | Owner Decision 16 and owner record §5.1 outstanding register |
| OD-23A | Owner Decision 16 separates Parent lifecycle action from module-owned domain retention | Readiness §6 `RETENTION_POLICY`; owner record §5.1 leaves module retention policy open; no shared framework is approved |
| OD-23B | Owner Decision 16: modules own domain retention | Interface module/audience boundary identifies Links as a distinct module; Links policy requires its own data/legal/product evidence |
| OD-23C | Owner Decision 16: modules own domain retention | Interface and Papers module boundary; readiness §6 `RETENTION_POLICY`; Papers policy requires its own data/legal/product evidence |
| OD-23D | Owner Decision 16: modules own domain retention | Interface module/audience boundary identifies Books as a distinct module; Books policy requires its own data/legal/product evidence |
| OD-23E | Owner Decision 16: modules own domain retention | Interface module/audience boundary identifies Notes as a distinct module; Notes policy requires its own data/legal/product evidence |
| OD-24 | Interface §9.5.2 applied/current acknowledgement paragraph | Owner Decision 13.13; readiness §5.5 item 8 and §6 `DURABLE_STORE` |
| OD-25 | Readiness §5.1 `completeness` concept and §5.5 item 1 | Interface §9.5.2 requires an unambiguous complete full-state snapshot; owner Decision 13.6; R1.1 §7.4/§7.7 uses `kind` illustratively, not normatively |
| OD-26 | Interface §9.5.2 completeness declaration and precise scope requirements | Owner Decision 13.6/13.9; readiness §5.3 requires exact completeness declaration and scope; R1.1 §7.7 illustrates scope without approving it |
| OD-27 | Interface §9.5.2 requires exact snapshot version `N` and completeness through `N` | Owner Decision 13.6/13.9; readiness §5.1 `authoritativeVersion`/`completeness` concepts and §5.5 items 3–4 |
| OD-28 | Interface §9.5.2 requires the complete permanent-revocation set through exact `N` and rejects missing locally known tombstones | Owner Decision 13.3/13.6/13.12; accepted vectors `REV-SNAPSHOT-005–006`, `013–014` |
| OD-29 | Interface §9.5.2 requires attestation binding of completeness declaration/scope and exact version | Owner Decision 13.9; readiness §5.3; R1.1 §7.7 explicitly illustrates kind/scope/through-version bindings while leaving final schema open |

## 5. Technical-selection traceability

| Register ID | Primary source and exact section/heading | Supporting source |
|---|---|---|
| TI-01 | Owner Decision 3 and Decision 11; owner record §5.1 | Readiness §6 `Managed P-256/KMS provider`; interface §6.1 and §9.1 |
| TI-02 | Owner Decision 4; owner record §5.1 | Readiness §6 `Issuer/JWKS URLs`; interface §6.2 and §9.2 |
| TI-03 | Owner Decision 6 and 14; interface §5.2, §6.5, §10.2 | Readiness §6 `WORKLOAD_AUTH`, `CLIENT_ID_EXPECTED`, `WORKLOAD_ID_EXPECTED` |
| TI-04A | Owner Decision 13.1–13.2 requires an independent trust domain and authentication for every control artifact; interface §9.5 defines separation from assertion-signing trust | Readiness §5.3–5.4 and §6 `ATTESTATION_ENVELOPE`; supports a normative profile without selecting deployed roots or owners |
| TI-04B | Owner Decision 13.1 requires separate credentials, permissions, operators, rotation, storage, and audit; owner Decision 11 establishes custody/ownership concerns | Owner record §5.1 accountable operators; readiness §6 `Accountable operators`; operational selection must conform to TI-04A |
| TI-05A | Owner Decision 13.2, 13.5, 13.11, 13.13, 13.15; interface §9.5.2 defines ordering, gaps, reconciliation, durable acknowledgement, and failure semantics | Readiness §5.5 and §6 `CONTROL_TRANSPORT`; accepted `REV-GAP-*`, `REV-HB-*`, `REV-ACK-*` semantics |
| TI-05B | Owner Decision 13.11 leaves transport technology open while requiring protected delivery; interface §9.5 and §10 require TLS/authenticated paths | Readiness §6 `CONTROL_TRANSPORT` and `PROPAGATION_SLO`; product/topology/capacity/availability evidence is operational and conforms to TI-05A |
| TI-06 | Owner Decision 13.3, 13.11–13.13; interface §9.5.2 | Readiness §6 `DURABLE_STORE`; vectors `REV-ACK-*`, `REV-RESTORE-*` |
| TI-07 | Owner Decision 11 and 13.1; owner record §5.1 | Readiness §6 `Accountable operators` |
| TI-08 | Interface §3.2 and §4 development-provider fail-closed rules; interface §2.2 unresolved list | Readiness §6 `HOSTED_MARKER_REGISTRY`; deterministic `DEV-IDENTITY-*` vector note |
| TI-09 | Owner Decision 17; owner record §5.1 | Interface §12 legacy migration; migration remains unauthorized |
| TI-10 | Interface §9.3 normal rotation | Owner Decision 12; readiness §6 `Rotation propagation duration` |
| TI-11 | Interface §9.5.1 exceptional-removal boundary and §9.5.2 startup/restoration sequence | Owner Decision 13.12/13.15; vectors `REV-RESTORE-001–013` |

## 6. Coverage and status checks

- Every `AC-*`, `OD-*`, and `TI-*` item in the owner decision register has at least one traceable source above.
- The R3 register contains 54 unique items: 8 approved constraints, 33 owner decisions requiring explicit responses, and 13 technical/operational decisions or selections.
- Gate accounting is 24 pending Gate A decisions, 16 pending Gate B decisions, and 6 pending Gate C decisions; `TI-11` is counted in Gate B for ordinary recovery and separately requires Gate C approval only for exceptional trust reset.
- `AC-*` items are explicitly marked already approved and are not owner questions.
- `OD-*` recommendations are explicitly awaiting owner approval.
- `TI-*` items require evidence and accountable selection; no provider, URL, identity, store, transport, operator, or numeric value is invented.
- Duplicate tombstone behavior remains unresolved; `REV-SNAPSHOT-012` remains blocked/parameterized.
- The fully anchored integer grammar is `^(?:0|[1-9][0-9]*)$`.
- Standard JSON escapes are decoded by JSON parsing before identifier grammar validation; no additional trimming, normalization, case folding, coercion, or cleanup is permitted by the recommendation.
- Accepted security-vector accounting remains 224 unique vectors: 59 positive and 165 negative.

## 7. Non-authoritative references

The Phase 2.4G files are consolidation aids. They do not supersede the interface, owner decision record, accepted vector corpus, or contract-readiness baseline. If any consolidation wording conflicts with an authoritative source, the authoritative source governs and the package must be corrected before owner approval.
