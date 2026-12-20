# Phase 2.4G-R3 — Decision Granularity Summary

**Status:** Owner review package; not a contract freeze  
**Implementation authority:** None  

## 0. R3 decision accounting

- **54 current unique register items:** 8 already-approved `AC-*` constraints, 33 `OD-*` owner decisions, and 13 `TI-*` technical/operational decisions.
- **Gate A:** 24 pending decisions.
- **Gate B:** 16 pending decisions, counting `TI-11` by its primary ordinary-recovery gate.
- **Gate C:** 6 pending decisions; `TI-11` additionally requires Gate C approval only if exceptional trust reset is designed.
- The 8 `AC-*` constraints are already approved and are not counted as pending gate decisions.

## 1. What is already approved

The owner decision record already approves the principal architecture and security boundaries:

- Parent gateway/BFF topology and module-specific JWT/JWS assertions.
- ES256 as the sole assertion algorithm, conditional on verified managed P-256 custody.
- Strict issuer, audience, `client_id`, workload identity, subject, permission, lifetime, size, and authorization boundaries.
- Parent authentication and ecosystem entitlement; module-owned record authorization.
- Private ingress and ordinary workload authentication, with the bounded bearer-replay limitation explicitly accepted.
- Independent emergency-revocation trust.
- Permanent compromised-key tombstones and issuer-namespace `kid` non-reuse.
- Monotonic revocation state, gap detection, fail-closed reconciliation, and anti-rollback startup/restoration.
- RFC 8785 JCS and SHA-256 over the normalized snapshot payload.
- `payloadDigest` only in the independently authenticated attestation envelope, never in `snapshotPayload`.
- Complete durable snapshot **and** valid bound timestamp attestation **and** valid matching heartbeat/lease; neither evidence mechanism works alone.
- Atomic durable application before applied/current acknowledgement.
- Approved normal JWKS cache rules, including inclusive use at exactly 24 hours for known nonrevoked keys and permanent-tombstone precedence.

These constraints are not reopened by Phase 2.4G.

## 2. What Phase 2.4F-R1.1 refined

R1.1 provides owner-review recommendations rather than approved policy:

- A closed v1 snapshot payload and exact schema identifier.
- A 1 MiB raw UTF-8 input cap.
- Valid UTF-8 only; reject UTF-8 BOM; permit JSON insignificant whitespace.
- Raw whitespace and transport bytes excluded from the JCS digest.
- A maximum of 10,000 tombstone elements.
- Reuse of the exact approved signing-key `kid` grammar for tombstone identifiers.
- A visible-ASCII namespace bound and exact equality.
- Closed depth/member/array limits.
- Fully anchored version grammar `^(?:0|[1-9][0-9]*)$` and safe range `0..9,007,199,254,740,991`.
- Exact UTC-millisecond snapshot timestamp syntax.
- Validation before set normalization and ascending unsigned-ASCII ordering.
- Explicit completeness kind, scope, and through-version bindings in the illustrative attestation envelope.
- Byte-exact JCS and SHA-256 examples.

Standard JSON escape sequences are decoded by parsing before identifier grammar validation. No additional trimming, Unicode normalization, case folding, coercion, or cleanup is proposed.

Duplicate tombstone handling remains deliberately unresolved. R1.1 recommends rejection, but the owner must explicitly choose rejection, deterministic deduplication, producer-canonical input, or another fully specified rule. Accepted vector `REV-SNAPSHOT-012` remains blocked/parameterized.

## 3. What remains undecided

### Snapshot and evidence contract

- Exact v1 schema identifier, members, types, nesting, and compatibility behavior.
- Raw encoding, BOM/whitespace policy, byte cap, collection cap, namespace bound, and parser limits.
- Version and timestamp lexical forms.
- Snapshot tombstone grammar reuse, duplicate behavior, and set ordering.
- Exact permitted completeness kind and scope values, exact through-version equality, complete-set meaning, and attestation binding of those semantics.
- SHA-256 digest text encoding.
- Final timestamp-attestation envelope schema, serialization, authenticated fields, and independent authentication profile.
- Final heartbeat/lease envelope schema, serialization, authenticated fields, and independent authentication profile.

### Numeric operational values

No unsupported number is selected in this package. Evidence is still required before setting:

- `RF_MAX_AGE`;
- `RC_SKEW`;
- `CLOCK_HEALTH_LIMIT`;
- `HEARTBEAT_VALIDITY`;
- `PROPAGATION_SLO` and processing allowance;
- key-rotation propagation duration;
- `LIFECYCLE_SLO`;
- account-lifecycle timing and independently approved Links, Papers, Books, and Notes retention policies under any shared framework.

### Infrastructure and accountable ownership

- Managed P-256 KMS/HSM provider and capability evidence.
- Exact issuer/JWKS URLs.
- Gateway workload-authentication technology and expected identity mappings.
- Independent revocation-control trust mechanism and governance.
- Control-plane transport, event format, replay/retry behavior, and reconciliation cadence.
- Durable store and atomic recovery design.
- Accountable key/security/incident operators and runbooks.
- Hosted-environment marker registry and maintenance evidence.
- Legacy identity reconciliation authority and artifact storage; migration remains unauthorized.
- Exact applied/current acknowledgement wire protocol.

## 4. Separate gates

### 4.0 R1 decisions superseded by R2

| R1 ID | Current R3 IDs |
|---|---|
| `TI-04` | `TI-04A` normative independent trust/authentication profile; `TI-04B` deployed roots, credentials, governance, rotation, incident response, and ownership |
| `TI-05` | `TI-05A` normative control-protocol contract; `TI-05B` production transport deployment |
| `OD-23` | `OD-23A` shared framework; `OD-23B` Links; `OD-23C` Papers; `OD-23D` Books; `OD-23E` Notes |

The R1 identifiers above were superseded in R2 and are not current R3 decisions; the resulting IDs above are the current R3 register IDs.

### A. Normative contract-freeze blockers

These items directly determine interoperable wire representation, validation, authenticated meaning, or protocol state transitions. They must be resolved before the relevant normative contract can be frozen:

- `OD-01–16`: snapshot schema, raw representation, limits, lexical rules, duplicate/set rules, digest encoding, and evidence envelopes.
- `OD-24`: exact applied/current acknowledgement protocol.
- `OD-25–29`: completeness kind, scope, version relation, complete-set meaning, and attestation binding.
- `TI-04A`: exact independent authentication/trust profile required by normative envelope verification, without selecting production credentials, infrastructure, or owners.
- `TI-05A`: event/snapshot/heartbeat/lease wire semantics, ordering, replay, gap, retry, reconciliation, and normative failure/recovery behavior, without selecting a production transport.
- Cross-language normative examples and independent review sufficient to demonstrate that the frozen rules have one interpretation. Executable fixtures still require separate authorization.

The numeric parameters in `OD-17–21` need not block freezing a parameterized protocol grammar if the normative contract defines their units, comparison boundaries, configuration requirements, and fail-closed behavior when absent or invalid. They do block production readiness until exact approved values exist.

### B. Production implementation and deployment readiness blockers

These items select environment-specific values, providers, infrastructure, operational evidence, or accountable roles. They are not automatically blockers to freezing an abstract normative contract:

- `OD-17–21`: exact freshness, skew, clock-health, heartbeat-validity, and emergency-propagation values.
- `OD-22`: exact account-lifecycle propagation SLO for an operating ecosystem.
- `TI-01`: managed P-256 provider/capability evidence; ES256 production use remains conditional on it.
- `TI-02`: production/staging issuer and JWKS endpoint registry.
- `TI-03`: workload-authentication technology and deployed client/workload mappings.
- `TI-04B`: deployed trust roots/identities, governance, rotation, incident ownership, operational custody, and evidence after `TI-04A`.
- `TI-05B`: transport product, topology, capacity, availability, delivery evidence, and operational ownership after `TI-05A`.
- `TI-06`: durable-store product, atomicity, recovery, and access-control evidence.
- `TI-07`: accountable operators, RACI, on-call, and runbooks.
- `TI-08`: hosted-marker registry, ownership, platform coverage, and drift evidence.
- `TI-10`: measured key-rotation propagation duration and rehearsal evidence.
- `TI-11`: ordinary recovery/restore/reconciliation runbooks; exceptional trust reset is separately Gate C.

Production deployment also requires the accepted vector corpus and any subsequently approved vectors to be represented by separately authorized conformance evidence. This package does not create it.

### C. Separate future migration, module-policy, and exceptional-recovery gates

These items are intentionally outside normative assertion-contract freeze and do not block it:

- `TI-09`: legacy identity reconciliation authority and artifact storage. It gates only a separately authorized migration; it is not a contract-freeze prerequisite and does not authorize migration.
- `OD-23A`: shared ecosystem retention framework; it does not approve a module policy.
- `OD-23B`: Links retention policy.
- `OD-23C`: Papers retention policy.
- `OD-23D`: Books retention policy.
- `OD-23E`: Notes retention policy. Each may be independently approved, revised, deferred, or rejected; no policy or period is approved here.
- The retention portion of `OD-22`, where lifecycle events drive module-specific data action rather than assertion validity.
- The exceptional permanent-tombstone removal or issuer trust-reset portion of `TI-11`. It requires a separate high-risk recovery architecture and approval.
- The already deferred `jti` denylist, delegation/token exchange, public module API, and proof-of-possession designs unless their documented triggers occur.

### 4.1 Individual decision gate map

| Items | Gate | Reason |
|---|---|---|
| `OD-01–16` | A | Define snapshot/evidence syntax, canonicalization, validation, and authenticated meaning |
| `OD-17–21` | B | Exact operating values require measurements; normative parameter semantics can freeze first |
| `OD-22` | B, with module-policy effects in C | Needed before operating lifecycle propagation; module data action remains separate policy |
| `OD-23A–23E` | C | Five independently answerable framework/module-policy decisions; not assertion wire contract |
| `OD-24–29` | A | Define acknowledgement and completeness protocol semantics |
| `TI-01–03` | B | Provider, endpoints, and deployed workload identity selections |
| `TI-04A` | A | Normative independent trust/authentication profile without deployment selection |
| `TI-04B` | B | Deployed roots, credentials, custody, governance, rotation, incidents, and evidence |
| `TI-05A` | A | Normative control-protocol wire, ordering, replay, retry, gap, reconciliation, failure, and recovery semantics |
| `TI-05B` | B | Production transport product, topology, capacity, availability, characteristics, ownership, and evidence |
| `TI-06–08` | B | Store, operators, and hosted-marker operational readiness |
| `TI-09` | C | Migration-only gate; expressly not contract freeze |
| `TI-10` | B | Rotation measurement and deployment evidence |
| `TI-11` | B for ordinary recovery; C for exceptional trust reset | Routine readiness differs from separately approved destructive recovery |

## 5. Recommended decision order

1. Schema identity, exact payload, version compatibility, and completeness semantics (`OD-01–03`, `OD-25–29`).
2. Raw encoding, resource limits, and field grammars (`OD-04–11`).
3. Duplicate and set-normalization semantics (`OD-12–13`).
4. Digest encoding, exact attestation/heartbeat envelopes, and normative trust profile (`OD-14–16`, `TI-04A`).
5. Normative event/reconciliation and acknowledgement semantics (`OD-24`, `TI-05A`).
6. Independent review of the normative contract; do not treat this package as freeze approval.
7. Evidence-based operating values and production technologies (`OD-17–22`, `TI-01–03`, `TI-04B`, `TI-05B`, `TI-06–08`, `TI-10–11`).
8. Independently handle migration (`TI-09`), ecosystem/module retention (`OD-23A–23E`), and any exceptional trust reset (`TI-11`) under separate approvals.

## 6. Artifact availability finding

The workspace contains the four accepted baseline documents and the saved R1/R1.1 review reports. Separate saved files for the Phase 2.4D review, Phase 2.4E-R3 review, and original Phase 2.4F proposal were not found. The current baseline documents contain the reconciled D/E results, and R1/R1.1 preserve the F refinements, but the absent standalone artifacts could not be independently hashed or quoted as files.

No decision was reconstructed from an unavailable artifact. The package relies on available, hash-verified sources only.

## 7. Authorization boundary

This package does not approve any recommendation, freeze the contract, modify the accepted vector corpus, or authorize code, tests, fixtures, keys, migrations, infrastructure, deployment, or Phase 2.4H.
