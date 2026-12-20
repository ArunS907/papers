# Phase 2.4G — Owner Decision Summary

**Status:** Owner review package; not a contract freeze  
**Implementation authority:** None  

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
- module retention values.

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

## 4. Contract-freeze blockers

Normative freeze is blocked until:

1. Every `OD-*` item in the owner decision register has an explicit answer or an explicitly bounded deferral that does not weaken an approved property.
2. Every `TI-*` selection has the evidence required by the register and an accountable approval.
3. Duplicate tombstone behavior is explicitly chosen.
4. Snapshot, attestation, and heartbeat schemas and authentication profiles are exact and mutually consistent.
5. Numeric security/availability thresholds are supported by measurements and risk objectives.
6. Cross-language canonicalization and envelope evidence is prepared under separate authorization.
7. The accepted test-vector corpus is reconciled under separate authorization without silently converting proposals into accepted vectors.
8. An independent reviewer approves the consolidated normative contract.

## 5. Recommended decision order

1. Schema identity, exact payload, and version compatibility.
2. Raw encoding, resource limits, and field grammars.
3. Duplicate and set-normalization semantics.
4. Digest encoding and exact attestation/heartbeat envelopes.
5. Independent trust, transport, store, and acknowledgement technologies.
6. Evidence-based freshness, clock, heartbeat, propagation, and lifecycle values.
7. Endpoint, workload-identity, operator, rotation, recovery, and retention selections.
8. Normative reconciliation and independent freeze review.

## 6. Artifact availability finding

The workspace contains the four accepted baseline documents and the saved R1/R1.1 review reports. Separate saved files for the Phase 2.4D review, Phase 2.4E-R3 review, and original Phase 2.4F proposal were not found. The current baseline documents contain the reconciled D/E results, and R1/R1.1 preserve the F refinements, but the absent standalone artifacts could not be independently hashed or quoted as files.

No decision was reconstructed from an unavailable artifact. The package relies on available, hash-verified sources only.

## 7. Authorization boundary

This package does not approve any recommendation, freeze the contract, modify the accepted vector corpus, or authorize code, tests, fixtures, keys, migrations, infrastructure, deployment, or Phase 2.4H.
