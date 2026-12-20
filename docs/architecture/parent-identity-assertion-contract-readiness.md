# CogniShelf Parent Identity Assertion Contract Readiness

## 1. Document status

| Field | Value |
|---|---|
| Phase | 2.4D |
| Status | Phase 2.4D-R1 assessment reconciled under Phase 2.4E; pending independent review, not accepted/frozen |
| Interface source | `parent-identity-assertion-interface.md`, Phase 2.4B-R5 |
| Decision source | `parent-identity-assertion-owner-decisions.md`, Phase 2.4C-B |
| Vector source | `parent-identity-assertion-security-test-vectors.md`, Phase 2.4C-C, 224 vectors |

This assessment does not modify or supersede the three authoritative sources. It distinguishes approved security properties from unresolved contract wording, operational values, and infrastructure evidence. Passing any gate in this document does not authorize implementation, executable fixtures, keys, migration, deployment, production operation, or Git changes.

## 2. Source consistency audit

### 2.1 Coverage verdict

- All 21 primary owner decisions appear in the decision record and are traced by the vector specification. Decision 19 remains explicitly deferred; Decision 9's initial denylist remains explicitly deferred.
- All 15 Decision 13 sub-decisions appear in the decision record and traceability matrix.
- Parent remains the permanent identity, authentication, account-state, ecosystem-entitlement, and assertion authority. Modules independently verify assertions and retain roles, administration, domain authorization, and record ownership.
- Production endpoint values, workload technology, freshness thresholds, storage technology, lifecycle timing, and migration authority are not presented as selected production facts.
- The vector inventory contains 224 unique vectors: 59 positive and 165 negative.

### 2.2 Reconciliation findings and remaining freeze blockers

| ID | Severity | Evidence | Finding | Required disposition before contract freeze |
|---|---|---|---|---|
| CONS-001 | Reconciled | Interface §9.5.2, owner Decision 13.7, and vectors `REV-FRESH-001`, `REV-HB-001`, `REV-FRESH-007`–`011`, `REV-RESTORE-002`, `REV-RESTORE-013` | All now require complete durable snapshot **and** timestamp attestation **and** matching heartbeat/lease | Numeric freshness/heartbeat/clock values remain open |
| CONS-002 | Reconciled | Interface §7.3, Decision 10/21, vectors `JWT-PERM-001–013` | Required non-empty array; max 32 unique non-empty ASCII strings; max 64 characters; malformed member rejects whole assertion; unknown well-formed values grant nothing; exact module access only | No entitlement vocabulary expansion occurred |
| CONS-003 | Reconciled | Interface §9.4, Decision 12, `JWKS-006`, `JWKS-016` | Valid nonnegative age `<=24h` including equality may be used; beyond/negative/future/invalid/unhealthy age fails closed; failed refresh never resets age; tombstones override cache | Rotation propagation and clock-health thresholds remain open |
| CONS-004 | Partially reconciled | Interface §9.5.2, Decision 13.8/13.9, `REV-SNAPSHOT-001`–`014` | Non-self-referential representation is fixed: normalized `snapshotPayload` → RFC 8785 JCS → SHA-256; `payloadDigest` exists only in authenticated envelope | Exact schema, set semantics, digest encoding, envelope encoding/authentication profile remain blockers |
| CONS-005 | Reconciled | Interface §7.3 remains an example; vectors use configured `CLIENT_ID_EXPECTED`/`WORKLOAD_ID_EXPECTED` | Configured values, not the example string, are authoritative | Actual values and workload technology remain deployment selections |
| CONS-006 | Reconciled as contract dependency | Interface §13.4, Decision 18, vectors `DEV-IDENTITY-001–011`, operational register | `HOSTED_MARKER_REGISTRY`, ownership, fail-closed ambiguity/missing-data behavior, unit-vs-integration distinction are explicit | Registry contents and platform integration evidence remain open |

No vector silently implements the deferred denylist, delegation/token exchange, direct public-client flow, proof-of-possession, or identity migration. Ordinary mTLS is not described as bearer binding; `jti` is not described as replay prevention; no source claims instantaneous revocation.

## 3. Primary-decision freeze readiness

This table classifies all 21 primary decisions exactly once. “Freeze-ready” means the security contract can be frozen without selecting a vendor or inventing an operational number. A conditional classification preserves the stated condition.

| Decision | Contract property | Classification | Reason / remaining action |
|---:|---|---|---|
| 1 | Parent gateway/BFF topology | **1 — Freeze-ready** | Trust boundary and no-browser-token behavior are explicit |
| 2 | Strict compact JWT/JWS | **1 — Freeze-ready** | Serialization and strict profile are defined; algorithm condition is isolated in D3 |
| 3 | ES256/P-256 | **2 — Freeze-ready with explicit condition** | Freeze as the only algorithm, conditional on production managed P-256 evidence |
| 4 | Separate issuer/JWKS endpoints | **3 — Requires owner-approved operational value** | Separation is frozen; exact production/staging URLs must be supplied |
| 5 | Exact module audiences | **1 — Freeze-ready** | Four exact single audiences are approved |
| 6 | Gateway workload/signer policy | **4 — Requires infrastructure evidence** | Signer policy is ready; cryptographic `WORKLOAD_AUTH`, client/workload mapping, and enforcement evidence remain open |
| 7 | `L=300`, `S=30` | **1 — Freeze-ready** | Values and inequalities are explicit |
| 8 | Bounded offline exposure | **2 — Freeze-ready with explicit condition** | Conditional on approved JWKS, independent revocation, and ingress controls operating as specified |
| 9 | UUIDv4 `jti`; replay allowed | **1 — Freeze-ready** | Initial denylist remains explicitly deferred |
| 10 | Token, `kid`, and permissions bounds | **1 — Freeze-ready** | CONS-002 wording is reconciled across interface, decision record, and vectors |
| 11 | Managed non-exportable signing | **4 — Requires infrastructure evidence** | Provider, P-256 support, non-exportability, permissions, audit, and accountable operators must be demonstrated |
| 12 | JWKS cache/rotation/outage | **1 — Freeze-ready** | Inclusive exact-24h convention and invalid-age behavior are reconciled; rotation propagation and clock-health evidence remain operational |
| 13 | Emergency revocation system | **3 — Requires owner-approved operational value** | Security invariants are approved; conjunctive wording, schema/envelope, thresholds, transport, storage, and SLO remain open |
| 14 | Private ingress and ordinary mTLS/equivalent | **2 — Freeze-ready with explicit condition** | Bearer nonbinding is explicitly accepted; actual workload/private-ingress evidence remains required |
| 15 | No initial public module API | **1 — Freeze-ready** | Future public clients require separate approval |
| 16 | Account lifecycle propagation/retention | **3 — Requires owner-approved operational value** | Issuance cessation and ownership are frozen; propagation/ack timing and retention policy remain open |
| 17 | Legacy reconciliation governance | **3 — Requires owner-approved operational value** | Human authority, protected artifact, and dual review are frozen; actual authority/storage must be selected; migration remains unauthorized |
| 18 | Development identity isolation | **1 — Freeze-ready** | Explicit provider, canonical UUID, hosted fail-closed, and no-fallback rules are fixed |
| 19 | Delegation/token exchange | **5 — Deferred/out of scope** | No implementation until a separately approved qualifying workflow exists |
| 20 | Exact temporal inequalities | **1 — Freeze-ready** | Boundary semantics and 300/30 arithmetic are explicit |
| 21 | Parent entry vs module authorization | **1 — Freeze-ready** | Parent entry entitlement and module-owned roles/records are clearly separated |

Counts: **11 freeze-ready**, **3 freeze-ready with explicit conditions**, **4 requiring owner-approved operational values**, **2 requiring infrastructure evidence**, and **1 deferred/out of scope**. Fourteen decisions remain broadly freeze-ready when their recorded conditions are preserved.

### 3.1 Freeze-ready contract-property checklist

| Property | Readiness | Freeze statement |
|---|---|---|
| Compact JWS and ES256 | Conditional | Exactly three compact base64url segments, no compression/detached/unencoded payload, ES256 only; production use requires managed P-256 evidence |
| Protected header | Ready | Exactly string `alg`, `kid`, `typ`; `alg=ES256`, `typ=at+jwt`; bounded `kid`; no unprotected or unknown members/key URLs |
| Issuer/environment separation | Ready structure / values open | Exact configured HTTPS issuer equality and disjoint environment keys; URLs supplied later |
| Canonical subject | Ready | Exact lowercase UUIDv4; no normalization, provider IDs, ObjectIds, or client owner authority |
| Audience | Ready | One exact configured string from the approved registry; arrays/generic audience rejected |
| `client_id` and connection workload | Conditional | Required signed expected client ID plus matching authenticated workload; configured values/technology open |
| `jti` | Ready | Required canonical lowercase UUIDv4; not single-use, replay prevention, or idempotency; denylist deferred |
| Permissions | Ready | Required **non-empty** array; every entry a non-empty ASCII string; max 32 unique entries and 64 characters each; any malformed entry rejects the entire claim; unknown well-formed values grant no authority; only matching `<module>:access` grants entry |
| Bearer limit | Ready | 8,192 encoded bytes excluding `Bearer `; 8,193 rejected before expensive work |
| JWT time | Ready | Exact §7.5 inequalities with `L=300`, `S=30`; distinct from revocation clocks |
| JWKS refresh/stale | Ready policy / evidence open | Refresh no later than 15 minutes, honor shorter safe headers, cap longer headers, one rate-limited unknown-key refresh; valid age `0..24h` inclusive; invalid/future/negative/beyond/unhealthy age fails closed |
| Independent revocation trust | Ready property / evidence open | Assertion signing cannot authorize revocation; separate trust/governance required |
| Tombstones and `kid` | Ready | Permanent namespace-lifetime tombstones; union preservation; no `kid` reuse or ordinary removal |
| Monotonic events | Ready | Apply `v+1`; duplicate/older cannot roll back; gap immediately closes traffic and reconciles |
| JCS/SHA-256 | Ready algorithms / schema open | RFC 8785 JCS and SHA-256 selected; schema and set semantics must be frozen |
| Snapshot/attestation/heartbeat binding | Representation ready / operational contract required | Envelope-only digest binds same namespace/version/scope/generation/validity; heartbeat latest-version assertion; exact schema/normalization/encoding/authentication profile open |
| Atomic persistence/ack | Ready semantics / evidence open | Receipt differs from current; current only after complete authenticated atomic durable commit |
| Startup/restoration | Ready | Closed until complete, conjunctively fresh, durable, nonrollback state; tombstone union preserved |
| Development identity | Ready | Explicit local/test-only provider and UUID; contradictory/hosted/client-controlled/fallback cases fail closed |
| Module authorization | Ready | Parent grants entry only; module owns roles, administration, operations, and record ownership |

## 4. Reconciled JWKS 24-hour equality convention

### 4.1 Authoritative documentation convention pending independent review

Define `jwksAge = trustedNow - lastSuccessfulAuthenticatedJwksFetchTime` using the approved clock representation:

1. A validated last-known-good JWKS may be used for a known, nonrevoked `kid` while `jwksAge <= 24 hours`.
2. It must not be used when `jwksAge > 24 hours`.
3. A failed, malformed, unauthenticated, or rejected refresh never changes `lastSuccessfulAuthenticatedJwksFetchTime` and never resets age.
4. An unknown `kid` receives at most the permitted rate-limited configured-JWKS refresh and remains rejected if unresolved, regardless of cached-JWKS age.
5. Permanent tombstones and current emergency-revocation state override a cached key at every age, including zero.
6. At equality, the key may be used for the request whose trusted evaluation time is exactly the boundary; the next representable instant is beyond the maximum and fails closed.
7. A calculated `jwksAge < 0` is invalid. A `lastSuccessfulAuthenticatedJwksFetchTime` in the future must never make a JWKS appear newly fetched or fresh.
8. Negative age, future fetch time beyond the approved clock tolerance, arithmetic overflow, or unhealthy clock state fails closed or invokes the already-approved clock-health failure behavior; it never clamps age to zero or extends stale use.

### 4.2 Consequences

- **Security:** Inclusive equality maximizes exposure by at most one clock quantum compared with a strict `<24h` rule. It never permits use beyond 24 hours, never revives tombstoned keys, and does not help unknown keys. Trusted time, future-timestamp rejection, nonnegative overflow-safe age arithmetic, and clock-health enforcement remain mandatory. These rules do not change JWT `L=300` or `S=30`.
- **Availability:** Inclusive equality avoids rejecting a request exactly on the boundary and gives a deterministic last usable instant. Failed refreshes cannot indefinitely slide the window.
- **Reconciliation status:** Interface §9.4, owner Decision 12, and vectors `JWKS-006`/`JWKS-016` now use this convention, including negative-age, future-successful-fetch-timestamp, arithmetic, unhealthy-clock, unknown-key, failed-refresh, and tombstone behavior. Independent review is still required before the reconciled contract is accepted.

## 5. Snapshot and freshness contract recommendations

### 5.1 Non-normative versioned snapshot schema outline

This subsection is candidate design guidance only. `SNAPSHOT_SCHEMA` remains unresolved in the authoritative owner record, so the outline does not approve field names, concrete types, encoding, compatibility behavior, or a wire format. The selected security concepts that a future owner-approved schema must represent are:

| Candidate concept label | Illustrative conceptual type | Security property requiring later schema expression |
|---|---|---|
| `schema` | non-empty version identifier string | A future schema must define its supported identifier/version and explicit unknown-version behavior; `SNAPSHOT_SCHEMA_V1` is illustrative only |
| `issuerNamespace` | non-empty case-sensitive string | Exact configured namespace; never inferred from transport or token |
| `authoritativeVersion` | nonnegative monotonic integer | Exact `N`; overflow-safe; no rollback below durable local version |
| `completeness` | object | Explicit declaration that state is complete through `N`, plus an unambiguous scope identifier/description |
| `permanentTombstones` | semantic set of valid `kid` strings | Complete permanent-revocation set through `N`; must contain every locally known tombstone |
| `generatedAt` | integer NumericDate | Authoritative snapshot generation time; not receipt or restore time |

Compatibility behavior for unknown versions, missing fields, duplicate members, wrong types, numeric ranges, and unknown fields remains unresolved and requires explicit approval with the complete schema. No behavior in this subsection is normative until that approval occurs.

**Reconciled conceptual representation:** `payloadDigest` is **not a field in `snapshotPayload`**. The snapshot payload consists only of the future owner-approved versioned security-state fields. After applying the separately approved schema validation and `SET_NORMALIZATION` rules, the producer serializes the resulting `snapshotPayload` with RFC 8785 JCS and calculates SHA-256 over those exact canonical bytes. `payloadDigest` exists only in the independently authenticated `ATTESTATION_ENVELOPE`, where it is bound to the namespace, exact authoritative version, completeness declaration/scope, authoritative generation time, and attestation validity information.

This single-location model is non-self-referential: the digest is not part of the bytes it digests, and there is no second untrusted or duplicate digest field whose mismatch policy could diverge across languages. The exact digest byte-to-text encoding and envelope cryptographic profile remain to be frozen; the payload/envelope separation does not select an algorithm beyond the already approved SHA-256 or invent production key material.

### 5.2 Non-normative candidate questions for set normalization

`SET_NORMALIZATION` remains unresolved. The following list identifies decisions that must be made explicitly; it does not select or approve their outcomes:

1. **Ordering:** define whether set-like entries must arrive in one order, are sorted before canonicalization, or use another deterministic representation. No ordering is currently approved.
2. **Duplicates:** choose whether duplicate tombstone entries are rejected, deduplicated under an exact rule, or handled another approved way. Duplicate rejection is candidate guidance only and is not yet normative; silent deduplication is likewise not approved.
3. **Case:** decide whether the future schema requires exact case-sensitive `kid` preservation or another explicitly defined behavior. No case folding is approved or implied.
4. **Empty or invalid entries:** define validation and failure behavior for empty, malformed, out-of-grammar, whitespace-bearing, or otherwise invalid values. Rejection, transformation, and normalization policies remain undecided.
5. **Unknown fields:** define whether unknown fields are rejected, authenticated as part of the payload, or handled through a versioned extension mechanism. No unknown-field policy is approved.
6. **Canonicalization boundary:** define the exact semantic transformation, if any, that produces the payload input to RFC 8785 JCS and SHA-256.

RFC 8785 JCS canonicalizes JSON syntax and object member order; it does not decide array ordering, duplicate-set semantics, case handling, input cleanup, or schema extension behavior. Those semantics require explicit owner approval before becoming normative or before byte-exact fixtures can be authored.

### 5.3 Timestamp attestation

One independently authenticated statement must bind:

- attestation schema/profile identifier;
- exact issuer trust namespace;
- exact authoritative snapshot version `N`;
- exact completeness declaration and scope;
- exact SHA-256 digest of the normalized JCS snapshot payload;
- authoritative snapshot generation time;
- attestation generation time if distinct;
- validity/freshness start and end or equivalent approved bounded-age semantics;
- unique attestation identity for audit/replay handling;
- independent revocation-control signer/workload identity and authentication metadata required by the selected envelope.

Authentication of time alone is insufficient. Any namespace, version, scope, digest, or time mismatch rejects the transition.

### 5.4 Authoritative heartbeat/lease

The independently authenticated heartbeat/lease must contain:

- heartbeat/lease schema/profile identifier;
- issuer trust namespace;
- latest authoritative revocation-state version;
- explicit assertion that this is the latest version for that namespace;
- authenticated generation time;
- validity start/end or bounded validity duration;
- unique event/lease identity;
- independent authentication identity/metadata.

It must match the namespace and exact version of the complete durably applied snapshot and its timestamp attestation. A heartbeat for a newer version stops protected traffic and triggers reconciliation; an older/different-namespace heartbeat is rejected. Receipt time cannot extend validity. A heartbeat cannot establish completeness, replace a snapshot, validate a missing timestamp attestation, or refresh state beyond its authenticated interval.

### 5.5 Conjunctive current/fresh gate

A module may mark revocation state current/fresh and open protected traffic only when all conditions are true simultaneously:

1. An independently authenticated authoritative snapshot is complete under the supported schema.
2. Snapshot, timestamp attestation, heartbeat/lease, and configured module use the same issuer namespace.
3. All identify the exact same authoritative version `N`, and heartbeat explicitly attests it is latest.
4. Completeness declaration/scope and SHA-256 digest match the normalized RFC 8785 JCS payload exactly.
5. Timestamp attestation is independently authenticated, within `RF_MAX_AGE`/validity under `RC_SKEW`, and bound to the snapshot.
6. Heartbeat/lease is independently authenticated and within `HEARTBEAT_VALIDITY` under the approved clock rules.
7. Trusted clock health is within `CLOCK_HEALTH_LIMIT`.
8. Version, tombstone union, completeness, bound attestation/freshness evidence, and state transition have been atomically durably applied.
9. No version gap, rollback, unresolved reconciliation, binding ambiguity, or persistence failure exists.

Any false, missing, ambiguous, stale, or unverifiable condition keeps protected traffic closed. Neither timestamp attestation nor heartbeat/lease independently establishes current/fresh state.

## 6. Operational parameter register

The register contains **20** unresolved operational or infrastructure dependencies. None is evidence of a selected production value.

| Parameter | Why it exists | Too loose: security consequence | Too tight: availability/operation consequence | Decision method / proposed default | Required evidence | Owner approval? |
|---|---|---|---|---|---|---|
| `RF_MAX_AGE` | Bounds snapshot-attestation age | Longer compromised-key exposure | Frequent fail-closed outages/reconciliation | Derive from incident-response objective and measured control-plane delivery; no numeric default yet | Delivery latency/error distributions, incident objective, clock data | Yes |
| `RC_SKEW` | Tolerates revocation-control clock difference | Future/stale evidence accepted longer | Valid evidence rejected during small drift | Use measured authenticated time-sync error plus reviewed margin; distinct from JWT `S` | Time-sync telemetry and failure tests | Yes |
| `CLOCK_HEALTH_LIMIT` | Defines when local time is untrustworthy | Bad clock validates wrong intervals | Minor drift stops traffic | Select from time-source guarantees and monitoring resolution | Production-like time telemetry/fault injection | Yes |
| `HEARTBEAT_VALIDITY` | Bounds authoritative latest-version lease | Old latest-version claims remain trusted | Transient heartbeat delay closes modules | Tie to heartbeat cadence and delivery SLO with measured margin | Delivery availability/latency and outage drills | Yes |
| `PROPAGATION_SLO` | States emergency-event exposure objective | Revocations propagate too slowly | Unrealistic SLO causes chronic outage | Choose from threat/risk objective, then prove control plane can meet it | Load/failure measurements and incident exercises | Yes |
| `SNAPSHOT_SCHEMA` | Makes complete state interoperable | Ambiguity/substitution or missed tombstones | Overly rigid evolution blocks rollout | Approve versioned outline in §5.1; exact field encoding still required | Cross-language schema review and canonical examples | Yes |
| `SET_NORMALIZATION` | Makes semantic sets digest-identical | Different states can collide semantically or disagree | Unnecessary rejection of harmless producer variance | Reject duplicates/invalid entries; sort validated case-sensitive ASCII `kid` values | Cross-language normalization corpus | Yes |
| `ATTESTATION_ENVELOPE` | Authenticates exact snapshot and time | Mix-and-match or signer confusion | Unsupported envelope blocks all modules | Select independently trusted signed/authenticated profile with strict type/algorithm/key rules | Cryptographic review and cross-language verification evidence | Yes |
| `WORKLOAD_AUTH` | Authenticates gateway/control workloads | Unauthorized issuance/control access | Credential/platform outage blocks traffic/control | Select platform mTLS/workload identity that supports rotation and policy mapping | Platform capability, rotation, proxy-path, failure evidence | Yes |
| `HOSTED_MARKER_REGISTRY` | Prevents development identity from activating in any recognized hosted, production, staging, or preview environment | Missing/stale marker permits an authentication bypass in a deployed environment | Overbroad/incorrect marker causes legitimate local/test startup failure | Maintain an explicit platform-marker inventory with named security/platform owner; contradictory, unknown-required, or missing marker evidence fails closed | Inventory review, platform-by-platform nonproduction startup tests, drift monitoring, ownership/change-control evidence | Yes |
| `CLIENT_ID_EXPECTED` | Pins signed gateway identity | Unexpected gateway tokens accepted | Misconfiguration rejects valid gateway | Choose registered stable nonsecret identifier; no production default invented | Configuration ownership and contract tests | Yes |
| `WORKLOAD_ID_EXPECTED` | Pins authenticated connection identity | Token valid from unauthorized caller | Rotation/config mismatch rejects service | Map platform identity to approved client ID under change control | Platform identity inventory and mapping test | Yes |
| Issuer/JWKS URLs | Pin environment trust endpoints | Cross-environment/key-source substitution | DNS/TLS outage blocks issuance/verification | Assign separate controlled HTTPS endpoints per environment | DNS/TLS ownership, availability, certificate and access evidence | Yes |
| Rotation propagation duration | Determines old-key overlap | Early removal rejects valid tokens or unsafe overlap assumptions | Excessive overlap increases key-management burden | Measure maximum refresh/cache propagation; overlap at least lifetime+skew+propagation | Rotation rehearsal and cache telemetry | Yes |
| `DURABLE_STORE` | Persists monotonic state/tombstone union atomically | Rollback/lost tombstone/premature ack | Strong consistency outage closes traffic | Select store with atomic commit, durable recovery, monotonic compare, backup controls | Crash/restore/atomicity tests and access-control evidence | Yes |
| `CONTROL_TRANSPORT` | Delivers authenticated events/snapshots/heartbeats | Tampering, loss, replay, or long exposure | Strict dependency may reduce availability | Select TLS-protected independently authenticated transport with replay/audit support | Threat model, delivery SLO, outage/replay tests | Yes |
| `LIFECYCLE_SLO` | Bounds account-event propagation/ack | Suspended/deleted accounts persist too long | Aggressive target causes false operational failure | Derive from account-risk/legal requirements and measured delivery | Product/legal requirement and delivery telemetry | Yes |
| `RETENTION_POLICY` | Governs module-owned data after lifecycle events | Over-retention/privacy exposure | Premature deletion/data loss | Decide per module with legal/product review; no default | Data inventory, legal/product approval, restore/deletion evidence | Yes |
| Managed P-256/KMS provider | Satisfies conditional ES256 approval | Exportable/weak custody compromises issuer | Unsupported service blocks signing | Prefer non-exportable managed signing with least privilege/audit | Capability proof, access/rotation/audit evidence | Yes |
| Accountable operators | Assigns security/key/incident responsibility | Unowned rotation/incident response | Excessive separation may slow response | Name roles with separation of duties and escalation | RACI/on-call/runbook review | Yes |

## 7. Executable-test readiness matrix

Each of the 224 vector IDs is assigned to exactly one category below. Ranges are inclusive; comma-separated IDs are additional members. The assignment is about what evidence is needed next, not vector severity.

### 7.1 Ready for deterministic executable fixtures — 118

`JWT-HDR-001–018`; `JWT-ISS-001–008`; `JWT-SUB-001–008`; `AUTH-OWNER-001–003`; `JWT-AUD-001–006`; `JWT-PERM-001–013`; `AUTH-ROLE-001–003`; `GW-SIGN-004–007`; `JWT-CLIENT-002–003`; `JWT-TIME-001–014`; `JWT-JTI-001–007`; `JWKS-001–007`, `JWKS-010–012`, `JWKS-016`; `REV-TRUST-002`, `REV-TRUST-004`, `REV-TRUST-006–007`; `LIFE-001`, `LIFE-006–007`; `AUTH-PAPER-001–004`; `DEV-IDENTITY-001–005`, `DEV-IDENTITY-008–009`; `FAIL-001–003`.

These need language-neutral serialized fixture definitions and test-only cryptographic material later, but no unresolved operational number changes their expected logic.

Within development identity, `DEV-IDENTITY-001–005` and `008–009` are deterministic configuration/validation scenarios using an injected marker registry. Passing them proves local fail-closed logic only; it does not prove that real hosted platforms expose all required markers.

### 7.2 Pending snapshot/envelope contract specification — 22

`REV-SNAPSHOT-001–014`; `REV-FRESH-002`, `REV-FRESH-006`, `REV-FRESH-010–011`; `REV-HB-002–004`, `REV-HB-008`.

Blockers are the exact snapshot schema/set normalization, digest text encoding, and attestation/heartbeat envelope encoding and independent authentication profile. The equality rule and conjunctive interface wording are reconciled.

### 7.3 Blocked on operational parameter — 15

`JWT-TIME-015`; `JWKS-008–009`; `REV-FRESH-001`, `REV-FRESH-003–005`, `REV-FRESH-007–009`; `REV-HB-001`, `REV-HB-005–007`; `LIFE-002`.

These require approved clock/freshness/heartbeat/propagation/lifecycle or rotation values. Their invariants are fixed; boundary numbers are not.

### 7.4 Requires infrastructure/integration evidence — 24

`GW-SIGN-001–003`, `GW-SIGN-008–010`; `JWT-CLIENT-001`, `JWT-CLIENT-004–005`; `JWKS-013–015`; `REV-TRUST-001`, `REV-TRUST-003`, `REV-TRUST-005`, `REV-TRUST-008–009`; `LIFE-003–005`; `DEV-IDENTITY-006–007`, `DEV-IDENTITY-010–011`.

These require actual workload identity, proxy/header stripping, logging, scheduler/cache-header behavior, independent control authentication, TLS/control-plane, or lifecycle integration evidence.

`DEV-IDENTITY-006–007` and `010–011` specifically require integration against every platform in `HOSTED_MARKER_REGISTRY`, including contradictory/missing-marker cases. Actual hosted enforcement is not proven by deterministic fixtures alone.

### 7.5 Requires authoritative fixture or recovery simulation — 45

`REV-EVENT-001–011`; `REV-RESTORE-001–013`; `REV-ACK-001–009`; `FAIL-004–015`.

These require a defined authoritative event/state corpus and controlled crash, persistence, backup, rollback, gap, and reconciliation simulations.

### 7.6 Accounting proof

| Category | Count |
|---|---:|
| Deterministic fixture-ready | 118 |
| Pending snapshot/envelope contract specification | 22 |
| Blocked on operational parameter | 15 |
| Infrastructure/integration evidence | 24 |
| Authoritative fixture/recovery simulation | 45 |
| **Total** | **224** |

No vector is intentionally assigned to more than one category. Some vectors will eventually need multiple supporting artifacts, but the matrix assigns each to its dominant next blocker so accounting remains exact.

## 8. Acceptance gates

### Gate 1 — Contract freeze

Pass only when:

- the Phase 2.4E reconciliations for CONS-001, CONS-002, CONS-003, CONS-005, and CONS-006 pass independent review;
- the remaining CONS-004 schema, normalization, digest encoding, envelope encoding, and independent authentication profile are approved;
- conjunctive Decision 13.7, inclusive 24-hour JWKS behavior, permission whole-claim validation, and configured `client_id`/workload matching remain explicit and cross-document consistent;
- snapshot schema, set normalization, attestation, heartbeat, and combined-gate semantics are versioned and internally consistent;
- deferred features remain explicitly out of scope.

### Gate 2 — Operational parameter approval

Pass only when every applicable §6 parameter has an accountable owner, approved value/technology, evidence basis, environment scope, change-control rule, and safe failure behavior. Proposed numbers based only on preference do not pass.

### Gate 3 — Test-fixture specification

Pass only when:

- canonical positive/negative JWT/JWS byte representations and duplicate-member parser cases are specified;
- hosted-marker unit fixtures use the approved registry, while real hosted-platform evidence remains assigned to the integration gate;
- test-only keys are governed and unmistakably nonproduction (creation remains separately authorized);
- exact snapshot schema, normalized JCS payloads, SHA-256 digest encoding, attestation/heartbeat envelope, and event corpus are frozen;
- clock instants and boundary representation are deterministic;
- no fixture contains production identity, endpoint, key, credential, or personal data.

### Gate 4 — Executable conformance-test readiness

Pass only when all 224 vectors have executable input definitions, expected results, parameter instantiations, and cross-language runner semantics; category 7.2 and 7.3 blockers are cleared; recovery simulations are designed; and traceability remains one-to-one with the frozen contract. This gate authorizes neither application implementation nor production deployment.

### Gate 5 — Infrastructure/integration evidence readiness

Pass only when controlled nonproduction evidence demonstrates managed non-exportable P-256 signing, workload/private-ingress enforcement, issuer/JWKS TLS ownership, cache scheduling, independent revocation trust, atomic durable storage, restoration behavior, logging redaction, clock health, lifecycle delivery, operator ownership, monitoring, incident recovery, and development-identity rejection on every maintained hosted-platform marker. Document review and deterministic marker mocks alone cannot satisfy this gate.

## 9. Remaining blockers and next authorized decision work

1. Submit the reconciled conjunctive freshness, permission, JWKS, digest-placement, and hosted-marker wording for independent review; do not treat reconciliation as acceptance.
2. Approve the exact versioned snapshot payload schema, set normalization, digest text encoding, attestation envelope, heartbeat envelope, and independent authentication profile.
3. Select evidence-based freshness, heartbeat, clock, propagation, lifecycle, and rotation parameters.
4. Define the contents of and assign maintenance ownership for `HOSTED_MARKER_REGISTRY`; prove fail-closed behavior on each hosted platform and on contradictory/missing marker evidence.
5. Select and evidence managed P-256 custody, workload identity, independent control trust, transport, durable storage, endpoints, and accountable operators.
6. Preserve the denylist, delegation, public-client, proof-of-possession, migration, and implementation boundaries unless separately authorized.

Phase 2.4E stops at authoritative documentation reconciliation. Independent review is required before acceptance. Executable testing, implementation, key generation, migration, deployment, production operations, and Phase 2.4F are not authorized.
