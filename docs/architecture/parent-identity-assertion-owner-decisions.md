# CogniShelf Parent Identity Assertion Owner Decision Pack

## 1. Document status

| Field | Value |
|---|---|
| Phase | 2.4C-B |
| Status | **Explicit owner decisions recorded; unresolved operational items remain open** |
| Source | `docs/architecture/parent-identity-assertion-interface.md` |
| Source revision | Phase 2.4B-R5 decisions with Phase 2.4E authoritative documentation reconciliation, pending independent review |
| Purpose | Record the owner's explicit response to each primary decision and Decision 13 sub-decision |

This pack summarizes the decisions in Section 18 of the source specification and records the owner's explicit responses made in the Phase 2.4C-B conversation on 2026-11-23. The recorded responses approve the stated architecture and security properties subject to their preserved conditions and open operational details. Historical recommendations remain visible as the basis presented for review; the explicit owner-response fields and consolidated record are authoritative for decision status.

Phase 2.4E reconciles the already recorded decisions into consistent interface/vector wording for permissions, JWKS equality, conjunctive freshness, digest placement, and hosted-marker governance. It does not add a new owner approval, authorize implementation, or close the operational items listed below; the reconciled documents remain pending independent review.

No implementation, test-fixture creation, identity migration, database migration, key creation, deployment, or production change is authorized by this document.

## 2. Decision summary

Classification meanings: **Foundational** defines the contract shape; **Security-critical** controls a material threat; **Operational** selects deployable infrastructure or service behavior; **Deferred** establishes that a capability remains out of the initial contract.

| No. | Short title | Category | Classification | Depends on | Blocks contract finalization? |
|---:|---|---|---|---|---|
| 1 | Initial gateway topology | Trust boundary | Foundational | — | Yes |
| 2 | Assertion protocol | Protocol | Foundational | 1, 8 | Yes |
| 3 | ES256 and P-256 support | Cryptography | Security-critical | 2, 11 | Yes |
| 4 | Issuer and JWKS endpoints | Environment/configuration | Operational | 2, 3, 11 | Yes |
| 5 | Audience registry | Authorization isolation | Security-critical | 1, 2, 4 | Yes |
| 6 | Gateway workload and signer policy | Issuance authorization | Security-critical | 1, 5, 21 | Yes |
| 7 | Lifetime and clock skew | Temporal validation | Security-critical | 2, 20 | Yes |
| 8 | Offline residual exposure | Revocation model | Security-critical | 1, 2, 7, 12, 13, 14 | Yes |
| 9 | `jti` and future denylist | Replay/revocation | Security-critical | 2, 8 | Yes for `jti`; denylist may be deferred |
| 10 | Token and claim bounds | Input hardening | Security-critical | 2 | Yes |
| 11 | Signing-key service and owners | Key management | Operational, security-critical | 3 | Yes |
| 12 | JWKS cache and outage policy | Key distribution | Operational, security-critical | 3, 4, 7, 11, 13 | Yes |
| 13 | Emergency revocation system | Revocation control | Security-critical, operational | 3, 4, 7, 8, 11, 12, 14 | Yes |
| 14 | Private ingress and bearer binding | Transport/workload trust | Security-critical | 1, 6, 8, 15 | Yes |
| 15 | Direct public module APIs | Exposure boundary | Foundational | 1, 14, 19 | Yes; “no” can finalize initial scope |
| 16 | Account lifecycle propagation | Identity lifecycle | Operational, security-critical | 7, 8, 13, 21 | Yes |
| 17 | Legacy owner mapping authority | Migration safety | Security-critical | 21 | No for assertion contract; yes for migration |
| 18 | Development identity variable | Development contract | Operational | Canonical Parent subject UUIDv4 contract (§7.3 of source) | Yes for development profile |
| 19 | Delegation/token exchange trigger | Future delegation | Deferred | 1, 2, 5, 15 | No if explicitly deferred |
| 20 | Exact temporal inequalities | Temporal contract | Security-critical | 7 | Yes |
| 21 | Parent/module authorization boundary | Authorization ownership | Foundational, security-critical | 5, 6, 16, 17 | Yes |

## 3. Individual decision briefs

### Decision 1 — Initial browser-to-module topology

**Exact decision question:** Approve gateway/BFF as the initial browser-to-module topology.

**Why it matters:** This fixes the primary trust boundary: browsers authenticate to Parent, while Parent obtains and sends module-specific assertions over an internal upstream request. It determines token exposure, CSRF responsibilities, module ingress, and gateway availability dependencies.

**Source-supported options:**

1. **Parent gateway/BFF — recommended in the source.** Advantages: keeps assertions and Parent sessions out of browser storage; preserves CSRF protection at Parent; enables private module ingress. Disadvantages: gateway availability and proxy operations become critical; a compromised gateway remains powerful.
2. **Direct browser access with Parent-issued module tokens — deferred in the source.** Advantages: reduces Parent proxying and may support future mobile/public clients. Disadvantages: requires a complete authorization-code with PKCE/public-client design and increases XSS, storage, and replay exposure.

**Security and operational consequences:** Gateway selection requires workload authentication, header stripping, private ingress, signer-side authorization, and token-safe logging. Direct browser access cannot reuse the gateway assertion path without a separate design.

**Dependencies:** Decisions 6, 14, and 15; influences Decisions 2 and 19.

**Recommended default:** APPROVE the gateway/BFF for the initial contract.

**Change the recommendation if:** Direct mobile/public clients are an immediate requirement and a separately reviewed public-client flow is funded before contract finalization.

**Owner response (2026-11-23):** **APPROVE.**

**Recorded owner wording:** Parent gateway/BFF is the initial browser-to-module topology.

**Owner rationale:** No additional rationale supplied.

### Decision 2 — Assertion protocol

**Exact decision question:** Approve JWT/JWS rather than PASETO or opaque introspection.

**Why it matters:** The protocol choice fixes verification semantics, interoperability, key discovery, revocation coupling, and the conformance-test surface.

**Source-supported options:**

1. **Strict JWT/JWS profile — recommended.** Advantages: standard issuer/audience/time semantics, local verification, JWKS support, and broad cross-language tooling. Disadvantages: requires strict algorithm, type, header, claim, and substitution defenses.
2. **PASETO v4.public.** Advantages: fixed version/purpose and modern signatures. Disadvantages: smaller ecosystem and a custom issuer, audience, discovery, and rotation contract.
3. **Opaque token plus RFC 7662 introspection.** Advantages: current centralized active-state decisions. Disadvantages: Parent availability and latency on requests, introspection credentials, caching trade-offs, and additional state.

**Security and operational consequences:** JWT preserves short Parent outages but retains bounded bearer replay and event-dependent exposure. Introspection improves current-state control but centralizes runtime dependency. PASETO does not eliminate the need for the surrounding authorization and key lifecycle contract.

**Dependencies:** Decisions 1 and 8; constrains Decisions 3–10, 12, and 20.

**Recommended default:** APPROVE the strict JWT/JWS profile described by the source.

**Change the recommendation if:** Decision 8 rejects offline residual exposure, or supported P-256/JWKS operations cannot be established.

**Owner response (2026-11-23):** **APPROVE.**

**Recorded owner wording:** Use the strict JWT/JWS assertion profile.

**Owner rationale:** No additional rationale supplied.

### Decision 3 — Signing algorithm and managed-key support

**Exact decision question:** Approve ES256 and confirm production P-256 KMS/HSM support.

**Why it matters:** The verifier permits only one algorithm. The choice must match production key custody rather than forcing exported keys or an unsafe multi-algorithm fallback.

**Source-supported options:**

1. **ES256 with managed P-256 key support — proposed.** Advantages: asymmetric verification, compact assertions, JOSE/JWKS interoperability, and no shared signing secret in modules. Disadvantages: depends on reliable P-256 support and correct ECDSA/JOSE handling.
2. **Revisit the algorithm explicitly if the selected key service cannot protect P-256 keys.** The source does not select a replacement algorithm; this is unresolved, not permission to enable several algorithms.

**Security and operational consequences:** Production private keys should be non-exportable in KMS/HSM where available. Modules hard-allowlist the approved algorithm and reject `none`, HMAC, and every unapproved algorithm.

**Dependencies:** Decisions 2 and 11.

**Recommended default:** APPROVE ES256 only after documented production P-256 managed-key confirmation.

**Change the recommendation if:** The selected production key service lacks suitable P-256 signing, availability, audit, or rotation support.

**Owner response (2026-11-23):** **APPROVE — CONDITIONAL.**

**Recorded owner wording:** Use ES256/P-256 only if production managed P-256 signing support is confirmed. This does not approve an unsupported or export-only production key arrangement.

**Owner rationale:** No additional rationale supplied.

### Decision 4 — Environment issuer and JWKS endpoints

**Exact decision question:** Define exact production/staging issuer URIs and JWKS URLs.

**Why it matters:** Modules perform exact issuer equality and obtain keys only from trusted configuration. Ambiguous or overlapping environment identifiers create cross-environment token substitution risk.

**Source-supported options:** Exact HTTPS issuer and JWKS URLs must be assigned for production and staging. The source supports separate issuers and disjoint keys; it does not supply real URLs or authorize discovery from token fields.

**Advantages and disadvantages:** Stable, environment-specific endpoints enable pinning and deterministic validation but require DNS, TLS, ownership, availability, and change-control commitments. Deferring real values prevents a complete deployable contract.

**Security and operational consequences:** Trailing-slash differences fail. Modules must never follow `jku`, `x5u`, or other token-provided URLs. Test/local issuers and keys remain disjoint from staging/production.

**Dependencies:** Decisions 2, 3, and 11; coordinates with Decisions 5 and 12.

**Recommended default:** Define separate HTTPS issuers and statically configured JWKS URLs per deployed environment.

**Change the recommendation if:** An approved pinned metadata mechanism is designed; token-driven discovery remains unsupported.

**Owner response (2026-11-23):** **APPROVE.**

**Recorded owner wording:** Use separate HTTPS issuer and JWKS endpoints per environment. Exact URLs remain deployment decisions.

**Owner rationale:** No additional rationale supplied.

### Decision 5 — Module audience registry

**Exact decision question:** Approve the audience registry: `papers-api`, `links-api`, `books-api`, and `notes-api`.

**Why it matters:** Exact, single-module audiences prevent an assertion issued for one module from being accepted by another.

**Source-supported options:**

1. **Approve the four stable audience strings — proposed.** Advantages: simple registry and exact conformance tests. Disadvantages: naming changes later require coordinated rollout.
2. **Use environment-specific suffixes.** Supported only as optional defense if issuer separation is not sufficient. Advantages: additional environment isolation. Disadvantages: more configuration and drift risk.

A generic or multi-audience value is explicitly prohibited and is not an available option.

**Security and operational consequences:** `aud` is one JSON string, selected by server configuration and signer policy—not client input. Cross-module calls require a new destination-specific assertion.

**Dependencies:** Decisions 1, 2, 4, and 6.

**Recommended default:** APPROVE the four stable values with environment isolation supplied by distinct issuers and keys.

**Change the recommendation if:** Issuer separation cannot be guaranteed; then approve explicit environment-suffixed audiences consistently.

**Owner response (2026-11-23):** **APPROVE.**

**Recorded owner wording:** Use the single audiences `papers-api`, `links-api`, `books-api`, and `notes-api`.

**Owner rationale:** No additional rationale supplied.

### Decision 6 — Gateway workload authentication and signer authorization

**Exact decision question:** Approve gateway workload-authentication technology, signer authorization policy, signed `client_id`, and the narrow Parent entitlement vocabulary/claim name.

**Why it matters:** A signer that trusts caller-supplied subjects, audiences, or permissions would turn gateway access into unrestricted token minting.

**Source-supported options:** For workload authentication, the source supports mTLS, cloud workload identity, or an equivalent cryptographic mechanism. Exact technology is unresolved. The proposed signer policy resolves the Parent session/account itself, permits registered audiences only, derives `client_id`, and emits only `<module>:access` entitlements in a proposed `permissions` array. Alternative claim names or vocabulary are unresolved rather than source-supported designs.

**Security and operational consequences:** The signer must revalidate session, active account, and entitlement; reject arbitrary UUIDs/claims; and audit issuance without tokens. These controls reduce but cannot eliminate harm from a fully compromised gateway with access to valid sessions.

**Dependencies:** Decisions 1, 5, 14, and 21.

**Recommended default:** Approve a cryptographic workload identity available on the deployment platform plus the narrow signer policy, derived `client_id`, and `<module>:access` vocabulary.

**Change the recommendation if:** Platform constraints require a different cryptographic workload mechanism or the claim vocabulary needs a separately reviewed interoperable profile.

**Owner response (2026-11-23):** **APPROVE.**

**Recorded owner wording:** Require cryptographic gateway workload authentication and strict signer authorization. The exact workload-authentication technology remains open.

**Owner rationale:** No additional rationale supplied.

### Decision 7 — Maximum lifetime and verifier clock skew

**Exact decision question:** Approve the proposed 300-second maximum lifetime and 30-second clock skew.

**Why it matters:** Lifetime limits bearer exposure; skew tolerates modest clock differences. Larger values improve tolerance or reduce issuance load but extend acceptance.

**Source-supported options:** Approve `L = 300` seconds and `S = 30` seconds, or revise the values explicitly. The source provides no endorsed alternative values and prohibits using skew to permit `exp - iat > L`.

**Security and operational consequences:** With the proposed values, final acceptance is strictly before `exp + S`; from `iat` it is less than 330 seconds, and total earliest-to-latest acceptance is less than 360 seconds. Poor clock health must alert and fail closed rather than be hidden with excessive skew.

**Dependencies:** Decision 20 defines the exact inequalities; Decisions 8, 12, 13, and 16 rely on the result.

**Recommended default:** APPROVE 300/30 with reliable time synchronization and explicit clock-health monitoring.

**Change the recommendation if:** Measured infrastructure clock behavior or an approved risk assessment justifies different explicit values.

**Owner response (2026-11-23):** **APPROVE.**

**Recorded owner wording:** Set maximum assertion lifetime `L = 300` seconds and clock skew `S = 30` seconds.

**Owner rationale:** No additional rationale supplied.

### Decision 8 — Acceptance of offline-verification residual exposure

**Exact decision question:** Decide whether the proposed offline-verification bounds—less than `L + S` from `iat` to final acceptance, less than `L + 2S` across earliest-to-latest acceptance, and event-dependent suspension/theft exposure—are acceptable or online introspection is mandatory.

**Why it matters:** This is the central availability-versus-current-state trade-off. Short-lived locally verified assertions do not become invalid instantly after account suspension, permission change, or theft.

**Source-supported options:**

1. **Accept bounded offline verification — recommended for the initial small ecosystem.** Advantages: local verification and limited Parent-outage tolerance. Disadvantages: ordinary bearer replay and event-dependent residual exposure.
2. **Require authenticated online introspection.** Advantages: current centralized active-state decisions. Disadvantages: Parent availability/latency, credentials, privacy-sensitive responses, and caching that can recreate delay.
3. A reliable revocation/version service is mentioned as a stronger mechanism, but its design belongs primarily to Decision 13 and cannot be assumed complete.

**Dependencies:** Decisions 1, 2, 7, 12–14, and 20.

**Recommended default:** Accept the documented initial offline bounds only with Decisions 12–14 fully resolved and residual risk explicitly recorded.

**Change the recommendation if:** Near-immediate account/token revocation is a business or regulatory requirement.

**Owner response (2026-11-23):** **APPROVE — CONDITIONAL.**

**Recorded owner wording:** Accept the bounded offline-verification residual exposure, conditional on the approved JWKS and emergency-revocation controls being satisfied.

**Owner rationale:** No additional rationale supplied.

### Decision 9 — `jti`, replay semantics, and future denylist

**Exact decision question:** Approve required UUIDv4 `jti`, acknowledge that it is not single-use, and define any future reliably consulted denylist plus outage behavior.

**Why it matters:** `jti` aids correlation and targeted revocation but is frequently mistaken for replay prevention or idempotency.

**Source-supported options:** Require a unique canonical lowercase UUIDv4 `jti` for audit/correlation. Do not require a denylist initially. If a denylist is later mandatory, every verifier must consult equivalent current state and the owner must choose fail-closed outage behavior or explicitly accept a documented exposure window. Single-use tokens require a separate atomic shared consumed-token store and are not proposed.

**Security and operational consequences:** Repeated use of the same otherwise-valid bearer token remains allowed. `jti` is never an idempotency key, and unsafe domain operations still need separate idempotency controls.

**Dependencies:** Decisions 2, 8, and potentially 13.

**Recommended default:** APPROVE required UUIDv4 `jti`, explicitly document non-single-use semantics, and DEFER a denylist until a concrete requirement exists.

**Change the recommendation if:** Selective token revocation or single-use behavior becomes mandatory and a consistent, fail-safe shared service can be operated.

**Owner response (2026-11-23):** **APPROVE, with an explicit partial deferral.**

**Recorded owner wording:** Require a canonical lowercase UUIDv4 `jti`; replay remains allowed and `jti` is not single-use. **DEFER** an initial denylist. Any future denylist still requires a separately approved consistency and outage policy.

**Owner rationale:** No additional rationale supplied.

### Decision 10 — Token size and claim collection bounds

**Exact decision question:** Approve the 8 KiB token cap and claim collection bounds.

**Why it matters:** Early bounds constrain parsing cost, header abuse, logging/proxy limits, and unbounded authorization data.

**Source-supported option:** Approve a maximum encoded bearer value of 8,192 bytes excluding the `Bearer ` prefix, the proposed `kid` length/pattern, and a required non-empty `permissions` array containing at most 32 unique entries. Every permission is a non-empty ASCII string of at most 64 characters. Any malformed member rejects the entire claim; valid members cannot mask malformed ones. Unknown but well-formed entries grant no authority, and only the exact destination module's approved `<module>:access` entitlement permits module entry. The source does not propose alternative numeric bounds or administrative entitlements.

**Advantages and disadvantages:** Fixed bounds simplify interoperable rejection tests and reduce resource abuse. They also require coordinated revision if a future legitimate contract outgrows them.

**Security and operational consequences:** Oversized values are rejected before decoding. Unknown claims cannot grant authorization, and duplicate JSON members are rejected.

**Dependencies:** Decision 2 and the entitlement portion of Decision 6.

**Recommended default:** APPROVE the proposed bounds for the initial narrow assertion profile.

**Change the recommendation if:** A documented claim set cannot fit after measurement; revise deliberately rather than removing limits.

**Owner response (2026-11-23):** **APPROVE.**

**Recorded owner wording:** Use the 8 KiB encoded-token cap and proposed `kid` bounds. `permissions` is a required non-empty array of at most 32 unique non-empty ASCII strings of at most 64 characters each. Any malformed entry rejects the entire assertion; unknown well-formed entries grant no authority; only the matching destination `<module>:access` entitlement grants entry. Module authorization remains module-owned.

**Owner rationale:** No additional rationale supplied.

### Decision 11 — Signing-key service and operational ownership

**Exact decision question:** Select the signing-key service and operational owners.

**Why it matters:** The cryptographic profile is not deployable until key custody, signing permissions, rotation, audit, recovery, and accountable owners are established.

**Source-supported options:** A managed KMS/HSM or equivalent non-exportable signing service is preferred. A secret manager holding an exportable PEM is a less-preferred fallback. The actual provider, operator, security approver, and incident owner are unresolved.

**Security and operational consequences:** Parent alone owns signing capability; modules receive public keys only. Administrative key operations and signer use require separate least privileges and audit. Development/test keys remain disjoint from production.

**Dependencies:** Decision 3; informs Decisions 4, 12, and 13.

**Recommended default:** Select a managed non-exportable P-256 service and name accountable platform and security owners before finalizing the contract.

**Change the recommendation if:** No suitable service exists; any exportable-key fallback requires explicit risk acceptance and strengthened secret handling.

**Owner response (2026-11-23):** **APPROVE, with provider and operator selections open.**

**Recorded owner wording:** Use a managed KMS/HSM or equivalent non-exportable signing service. The provider and accountable operators remain open.

**Owner rationale:** No additional rationale supplied.

### Decision 12 — JWKS refresh, rotation overlap, and outage behavior

**Exact decision question:** Approve the JWKS 15-minute refresh, rotation overlap calculation, and 24-hour stale-if-error proposal.

**Why it matters:** Verifiers need availability during normal refresh outages without accepting unknown or explicitly revoked keys indefinitely.

**Source-supported option:** Refresh at most every 15 minutes; honor shorter safe server cache headers capped at 15 minutes; rate-limit one immediate refresh for unknown `kid`; retain old public keys for the maximum lifetime, skew, and propagation interval after final issuance; and allow a validated last-known-good JWKS for known non-revoked keys only when valid calculated age is `>= 0` and `<= 24 hours`. Use at exactly 24 hours is allowed; use beyond it is prohibited. Failed refresh never resets the last successful authenticated fetch time. Future fetch timestamps, negative age, arithmetic failure, and unhealthy clock state fail closed. Permanent tombstones override the cache at every age.

**Advantages and disadvantages:** This improves resilience to ordinary JWKS outages but can prolong reliance on cached public material. It never overrides emergency tombstones or Decision 13 freshness state.

**Dependencies:** Decisions 3, 4, 7, 11, and 13.

**Recommended default:** APPROVE the proposal subject to operational monitoring and a tested rotation schedule.

**Change the recommendation if:** Availability objectives, propagation measurements, or key-compromise response require shorter explicit limits.

**Owner response (2026-11-23):** **APPROVE.**

**Recorded owner wording:** Use a 15-minute maximum JWKS refresh and the source-specified unknown-key and rotation-overlap rules. During stale-if-error, known nonrevoked cached keys may be used at valid age `0 <= age <= 24 hours`, including equality, and never beyond. Failed refresh does not reset age; future/negative/invalid age and unhealthy clocks fail closed; permanent tombstones override cached keys.

**Owner rationale:** No additional rationale supplied.

### Decision 13 — Emergency revocation system

**Exact decision question:** Select the independent emergency-revocation trust, control plane, durable state, synchronization, snapshot/freshness binding, transport/persistence, restoration, acknowledgement, propagation, and fail-closed policies listed in Section 18.

**Why it matters:** Normal JWKS expiry cannot safely revoke a compromised signing key. This decision determines whether modules can prove that emergency state is authentic, complete, fresh, monotonic, durable, and resistant to rollback or substitution.

**Overall source-supported direction:** Revocation control trust must be independent of assertion-signing trust. Permanent compromised-key tombstones and never-reused `kid` values are mandatory security properties. Version gaps, incomplete/stale/ambiguously bound state, startup without synchronization, and unsafe restore all fail closed. Exact technology and operational values remain unresolved.

**Decision 13 sub-decision register (15 sub-decisions):**

| ID | Sub-decision | Required security property | Can decide now? / implementation detail to defer |
|---|---|---|---|
| 13.1 | Independent trust root and governance | Use a separate revocation-control signing trust root or independently authenticated workload identity; separate credentials, permissions, operators, rotation, storage, and audit from assertion signing | Choose trust model and accountable governance now; provider-specific configuration may follow |
| 13.2 | Authenticated event and reconciliation control plane | Authenticate every event, snapshot, heartbeat, lease, and command through the independent domain | Choose control-plane class now; endpoint/message technology may remain implementation detail |
| 13.3 | Permanent tombstones and monotonic local state | Persist compromised/permanently retired `kid` tombstones for the issuer namespace lifetime; never reuse `kid`; never roll versions backward | Security property must be approved now; storage engine remains implementation detail |
| 13.4 | Initial and post-restore synchronization | First startup and restored modules accept no protected traffic until complete, sufficiently fresh authoritative state is durably established | Approve behavior now; orchestration mechanics may follow |
| 13.5 | Contiguous events and authoritative snapshots | Apply `v + 1`; treat `> v + 1` as a gap; reconcile every missing event or a valid full snapshot | Choose supported reconciliation modes now; wire format may follow |
| 13.6 | Snapshot completeness representation | Snapshot identifies namespace, version `N`, complete permanent-revocation set through `N`, and an unambiguous completeness scope | Approve required semantics now; representation remains unresolved |
| 13.7 | Timestamp attestation and heartbeat/lease | Current/fresh state requires a complete durably applied authoritative snapshot **and** valid bound timestamp attestation **and** valid matching authoritative heartbeat/lease | Conjunctive requirement is frozen; both evidence mechanisms bind the same namespace/exact version; numeric intervals remain open |
| 13.8 | Canonical serialization and digest | Normalize the defined snapshot payload, serialize it with RFC 8785 JCS, and calculate SHA-256 over those canonical bytes | `payloadDigest` exists only in the independently authenticated attestation envelope, not in `snapshotPayload`; exact schema, set normalization, digest text encoding, and envelope encoding remain open |
| 13.9 | Attestation authentication and exact-state binding | Bind namespace, exact `N`, completeness scope, payload, and time/validity in one verifiable statement; prevent snapshot/attestation substitution | Approve property and trust mechanism now; signature/message format may follow |
| 13.10 | Trusted clock and skew | Time evidence uses reliable synchronized time, explicit skew, clock-health alerts, and fail-closed behavior | Approve policy now; numeric freshness/skew thresholds remain unresolved |
| 13.11 | Transport and persistence | Protect delivery; atomically persist version, tombstone union, completeness, bound freshness evidence, and state transition | Approve guarantees now; technology and schema may follow |
| 13.12 | Restore anti-rollback | Reject authoritative snapshot `N` below durable local version; reconcile older local state; restore never refreshes evidence; preserve tombstone union | Approve behavior now; backup tooling/runbook may follow |
| 13.13 | Receipt versus applied/current acknowledgement | Transport receipt is not application; acknowledge applied/current only after authentication, exact binding, completeness, tombstone preservation, freshness, and atomic durable commit | Approve semantics now; protocol fields may follow |
| 13.14 | Propagation and freshness guarantee | Define maximum authoritative-state age/propagation SLO plus processing/clock allowance; do not claim instantaneous revocation | SLO must be owner-approved before deployable finalization; measurements/alerting may follow |
| 13.15 | Fail-closed behavior | Stop protected traffic for gaps, incomplete/stale/ambiguous state, failed binding, rollback, clock failure, or unresolved reconciliation | Approve behavior now; operational recovery runbooks may follow |

**Advantages and disadvantages:** Strong independent revocation state limits reliance on normal JWKS caching after key compromise and prevents silent rollback. It introduces a second high-assurance trust domain, durable security state, synchronization, clocks, failure modes, and deliberate availability loss when safety cannot be proven.

**Security and operational consequences:** A compromised revocation-control domain can cause denial of service or undermine trustworthy state. Canonicalization ambiguity, stale snapshots, substituted attestations, missed versions, restoration rollback, or premature acknowledgement can re-enable compromised keys unless every listed invariant is enforced.

**Dependencies:** Decisions 3, 4, 7, 8, 11, 12, and 14.

**Recommended default presented for review:** Approve all mandatory security properties in 13.1–13.15 and select the independent trust, freshness, binding, persistence, acknowledgement, and fail-closed requirements. The owner response above supersedes the formerly open alternatives by selecting combined timestamp attestation and authoritative heartbeat/lease plus RFC 8785 JCS and SHA-256. Exact schema, envelope, transport, storage, numeric thresholds, and runbooks remain open.

**Change the recommendation if:** The owner chooses mandatory online introspection and a separately reviewed architecture replaces—not silently weakens—the emergency-state design.

**Owner response (2026-11-23):** **APPROVE, including all 15 sub-decisions recorded in Section 6.**

**Recorded owner wording:** Approve the mandatory emergency-revocation architecture and security properties in Decisions 13.1–13.15, including the explicit JCS/SHA-256 and combined timestamp-attestation plus heartbeat/lease selections. Preserved open operational values and technologies are not silently approved.

**Owner rationale:** No additional rationale supplied.

### Decision 14 — Private ingress, workload identity, and bearer binding

**Exact decision question:** Approve private ingress plus ordinary mTLS/equivalent workload identity and explicitly accept its lack of bearer-token binding, or require certificate-bound proof-of-possession.

**Why it matters:** Ordinary mTLS authenticates the connecting workload but does not stop a stolen bearer token from being replayed by an actor with an accepted network/workload path.

**Source-supported options:**

1. **Private ingress plus ordinary mTLS or equivalent workload identity — recommended initially.** Advantages: practical peer authentication and reduced reachability. Disadvantages: no cryptographic token-to-client binding.
2. **Certificate-bound or other proof-of-possession tokens.** Advantages: reduces token-only replay. Disadvantages: confirmation claims, certificate/key lifecycle, proxy preservation, and verifier complexity.

**Security and operational consequences:** TLS remains mandatory on every hop. The initial option requires explicit residual-risk acceptance, short assertion lifetime, audience isolation, and token-safe logging.

**Dependencies:** Decisions 1, 6, 8, and 15.

**Recommended default:** Approve private ingress plus ordinary workload identity and explicitly accept the bearer-binding limitation for the initial small ecosystem.

**Change the recommendation if:** Token replay by an actor with internal reachability exceeds risk tolerance or public module access is approved.

**Owner response (2026-11-23):** **APPROVE.**

**Recorded owner wording:** Use private ingress and ordinary mTLS or equivalent workload identity. Explicitly accept that ordinary bearer assertions are not certificate-bound.

**Owner rationale:** No additional rationale supplied.

### Decision 15 — Direct public module APIs

**Exact decision question:** Decide whether module APIs may ever be directly public.

**Why it matters:** Public reachability materially changes the attack surface, client authentication flow, rate limiting, proof-of-possession case, and operational boundary.

**Source-supported options:**

1. **No direct public module APIs in the initial architecture.** Protected routes remain gateway-only/private. This matches the recommended topology.
2. **Permit a future direct public flow only after a separate design.** The source identifies authorization code with PKCE/public-client requirements; it does not provide a completed public API contract.

**Security and operational consequences:** CORS is not a trust boundary. Even operational endpoints require separate restriction. Public exposure cannot authorize client-controlled owner identity or reuse internal gateway assumptions.

**Dependencies:** Decisions 1, 14, and 19.

**Recommended default:** APPROVE “not directly public” for the initial contract and DEFER any future public-client design.

**Change the recommendation if:** A concrete mobile/public API requirement is prioritized and separately threat-modeled.

**Owner response (2026-11-23):** **APPROVE.**

**Recorded owner wording:** Do not expose module APIs directly to public clients in the initial architecture. Future public-client access requires a separate design and approval.

**Owner rationale:** No additional rationale supplied.

### Decision 16 — Parent account lifecycle propagation

**Exact decision question:** Define Parent account suspension/deletion propagation and retention acknowledgements.

**Why it matters:** Stopping new assertion issuance does not instantly invalidate assertions already accepted or determine how each module handles owned research data after account changes.

**Source-supported requirements and unresolved choices:** Parent stops issuance after suspension, deletion, unlinking, or entitlement removal. UUIDs are permanent and never reused. Modules own domain retention and lifecycle work. The exact propagation mechanism, acknowledgement semantics, restoration behavior beyond issuance, retention deadlines, and module data policy are unresolved. Decision 13 supplies a model for authenticated durable acknowledgement but does not itself define account-data retention.

**Security and operational consequences:** Weak propagation prolongs access; unsafe deletion may destroy domain data; silent restoration or identifier reuse is prohibited. Existing Parent sessions must follow Parent account policy.

**Dependencies:** Decisions 7, 8, 13, and 21.

**Recommended default:** Freeze immediate issuance cessation and permanent UUID semantics now; require an explicit authenticated lifecycle event/acknowledgement and module-specific retention policy before deployment.

**Change the recommendation if:** Applicable legal or product retention requirements dictate different reviewed timelines.

**Owner response (2026-11-23):** **APPROVE, with timing and retention details open.**

**Recorded owner wording:** Parent stops assertion issuance after account suspension, deletion, unlinking, or entitlement removal. Require authenticated lifecycle propagation and acknowledgement. Modules own domain retention. Exact propagation timing and retention values remain open.

**Owner rationale:** No additional rationale supplied.

### Decision 17 — Legacy ObjectId-to-UUID mapping authority

**Exact decision question:** Define the authoritative legacy ObjectId-to-Parent-UUID mapping authority and artifact protection.

**Why it matters:** The assertion contract supplies a UUID but cannot prove which legacy Papers owner it replaces. A bad mapping can transfer private research records to the wrong account.

**Source-supported requirements:** The owner-approved artifact maps every legacy User ObjectId—including owner IDs lacking User documents—to exactly one Parent UUID. Email and Google ID are human-reconciliation evidence only, never automatic keys. The migration stops on missing, ambiguous, automatic-email, unapproved many-to-one, collision, orphan, relationship, or count-check failures. Runtime ObjectId/string fallback is prohibited.

**Options:** The source does not name a storage product or organizational authority. Those are genuine unresolved choices. Automatic mapping by email is expressly unsupported.

**Security and operational consequences:** The artifact contains sensitive identity linkage and needs access control, integrity, audit, review, backup, and approval. This decision blocks migration even if it does not block the assertion protocol itself.

**Dependencies:** Decision 21 and later migration authorization.

**Recommended default:** Name a human-accountable Parent/Papers reconciliation authority and protect a versioned, integrity-checked, access-controlled mapping artifact with dual review.

**Change the recommendation if:** A different approved governance process provides equivalent identity assurance and auditability.

**Owner response (2026-11-23):** **APPROVE, with authority and storage selections open.**

**Recorded owner wording:** Require a human-accountable Parent/Papers reconciliation authority, protected versioned mapping artifact, and dual review. The actual authority and artifact-storage mechanism remain open. This approval does not authorize migration.

**Owner rationale:** No additional rationale supplied.

### Decision 18 — Development owner identity contract

**Exact decision question:** Approve the development variable name and UUID contract, conceptually `DEVELOPMENT_OWNER_ID`.

**Why it matters:** Development identity must exercise the future string owner contract without becoming a hosted authentication bypass.

**Source-supported option:** Use an explicitly configured stable canonical lowercase UUIDv4, conceptually named `DEVELOPMENT_OWNER_ID`, validated exactly like Parent `sub`. Preserve the Phase 2.3 fail-closed rules: explicit development provider, `NODE_ENV` development/test, no hosted/production/staging/preview environment, no client-controlled selection, and no fallback after Parent verification failure.

`HOSTED_MARKER_REGISTRY` is a reviewed, change-controlled inventory of environment signals used to prevent development identity from activating in hosted environments. Security/platform owners maintain it. Missing required evidence, ambiguous/contradictory detection, unhealthy detection, or a recognized hosted marker fails closed. Controlled marker fixtures validate deterministic logic; actual platforms require separate nonproduction integration evidence. No provider list or completed evidence is implied.

**Advantages and disadvantages:** A deterministic UUID supports repeatable local data and tests. It adds configuration that must be rejected outside local/test environments.

**Security and operational consequences:** Missing or contradictory environment data prevents startup. The UUID is not derived from request input and is not a production account authority.

**Dependencies:** The canonical Parent subject UUIDv4 contract specified in Section 7.3 of the source specification. Development identity uses the same lowercase canonical UUIDv4 representation and validation rules as Parent `sub`.

**Recommended default:** APPROVE `DEVELOPMENT_OWNER_ID` and the canonical UUID/fail-closed contract.

**Change the recommendation if:** Naming conflicts with established configuration conventions; security behavior must not weaken.

**Owner response (2026-11-23):** **APPROVE.**

**Recorded owner wording:** Use `DEVELOPMENT_OWNER_ID` as an explicitly configured canonical lowercase UUIDv4 validated like Parent `sub`, retaining every hosted-environment fail-closed restriction. Maintain a reviewed `HOSTED_MARKER_REGISTRY`; missing, ambiguous, contradictory, unhealthy, or recognized-hosted detection fails closed. Unit marker fixtures do not replace hosted-platform integration evidence.

**Owner rationale:** No additional rationale supplied.

### Decision 19 — OAuth token exchange and delegated agents

**Exact decision question:** Decide when OAuth token exchange or delegated agent assertions become necessary.

**Why it matters:** Multi-hop delegation needs actor/subject semantics distinct from a human owner assertion. Adding them prematurely expands the confused-deputy and authorization surface.

**Source-supported options:**

1. **Defer RFC 8693 token exchange until genuine multi-hop agent/service delegation exists — recommended.** Each module-to-module hop obtains a destination assertion; inbound human assertions are not forwarded.
2. **Trigger a separate profile when a concrete delegated workflow exists.** It must distinguish human subject, actor/delegation metadata, and service-only tokens. The source does not define that profile.

**Security and operational consequences:** Service-only activity must never construct a human owner context. Casual forwarding enables cross-module substitution and confused delegation.

**Dependencies:** Decisions 1, 2, 5, and 15.

**Recommended default:** DEFER and define the trigger as an approved multi-hop workflow that cannot be represented safely by a fresh destination assertion.

**Change the recommendation if:** A near-term agent/service workflow has explicit delegation, audit, audience, and authorization requirements.

**Owner response (2026-11-23):** **DEFER.**

**Recorded owner wording:** Defer RFC 8693 token exchange and delegated-agent assertions until a concrete approved multi-hop workflow cannot be safely represented by a fresh destination assertion. This is not approval for implementation.

**Owner rationale:** No additional rationale supplied.

### Decision 20 — Exact temporal validation contract

**Exact decision question:** Approve the Section 7.5 inequalities; accept less than `L + S` from `iat` to final possible acceptance and less than `L + 2S` across earliest-to-latest acceptance—less than 330 and 360 seconds for proposed `L = 300`, `S = 30`—and recognize event-dependent exposure while issued lifetime remains capped at `L`.

**Why it matters:** Small boundary differences cause cross-language inconsistency, unexpected expiry, or longer acceptance than the owner intended.

**Source-supported option:** Approve exactly: `exp > iat`; `exp - iat <= L`; `iat <= now + S`; `now < exp + S`; and, when present, `nbf <= exp` and `now + S >= nbf`. NumericDates are integers. Boundary examples in Section 7.5 are normative for tests.

**Advantages and disadvantages:** Explicit inequalities provide deterministic conformance. The proposed skew permits limited early and late acceptance and therefore affects total exposure.

**Security and operational consequences:** At `now = exp + S`, reject. Skew never increases issued lifetime above `L`. Actual exposure after an event depends on event timing; there is no blanket five-minute revocation guarantee.

**Dependencies:** Decision 7 supplies `L` and `S`; Decisions 8 and 16 consume the bounds.

**Recommended default:** APPROVE the exact inequalities and terminology with 300/30 if Decision 7 is approved.

**Change the recommendation if:** Decision 7 changes numeric values; retain the same strict boundary semantics unless separately revised.

**Owner response (2026-11-23):** **APPROVE.**

**Recorded owner wording:** Approve the exact temporal inequalities in source Section 7.5 with `L = 300` and `S = 30`.

**Owner rationale:** No additional rationale supplied.

### Decision 21 — Parent entitlement versus module authorization

**Exact decision question:** Approve that Parent entitlement grants module entry only and module administrator/operation roles remain module-owned.

**Why it matters:** Authentication and ecosystem access must not be confused with record ownership or administrative authority inside Papers or another module.

**Source-supported option:** Parent owns authentication, permanent identity, account status/lifecycle, and ecosystem `<module>:access` entitlement. Each module owns record-level authorization, ownership checks, domain operations, roles, and administrator state keyed by `ownerId`. Missing module entitlement yields 403 after successful authentication. Parent cannot create a module administrator through the generic assertion claim.

**Advantages and disadvantages:** This preserves bounded contexts and prevents entitlement escalation. Modules must maintain and consistently enforce their own authorization data and policies.

**Security and operational consequences:** Every Papers `UserPaper`, Category, Reminder, and other owner-scoped query still checks the authenticated owner. Client-supplied identity is never authoritative.

**Dependencies:** Decisions 5, 6, 16, and 17.

**Recommended default:** APPROVE the boundary exactly as specified.

**Change the recommendation if:** A future module-specific administrative delegation contract is separately designed and approved; the generic entry entitlement must remain narrow.

**Owner response (2026-11-23):** **APPROVE.**

**Recorded owner wording:** Parent entitlement grants module entry only. Modules own roles, administration, domain permissions, and record-level authorization.

**Owner rationale:** No additional rationale supplied.

## 4. Recommended decision sequence

Original decision numbers remain unchanged. The following is the dependency-aware review order used by the pack, not a renumbering. Explicit responses have now been recorded for every item; the sequence remains useful for resolving the operational details that those responses deliberately left open.

1. **Trust and authorization boundary:** Decide 1, 15, and 21 together. They establish the gateway, public exposure, and Parent-versus-module ownership boundary.
2. **Protocol and revocation posture:** Decide 2 and 8 together. A rejection of offline residual exposure changes the protocol direction toward introspection.
3. **Temporal contract:** Decide 7 and 20 together. Values and inequalities must agree exactly.
4. **Audience and issuance authorization:** Decide 5 and 6 together, after 1, 2, and 21. This fixes audience isolation, signer workload policy, `client_id`, and entry entitlements.
5. **Cryptography and custody:** Decide 3 and 11 together. ES256 approval is conditional on supported managed P-256 custody.
6. **Environment and key distribution:** Decide 4 and 12 after 3 and 11. Endpoints, refresh, rotation, and outage behavior must form one operable plan.
7. **Transport boundary:** Decide 14 after 1, 6, 8, and 15 so bearer residual risk is evaluated in the actual exposure model.
8. **Emergency revocation:** Resolve Decision 13’s mandatory properties and select the principal mechanisms after 3, 4, 7, 8, 11, 12, and 14. Concrete serialization, algorithm, transport, storage, and runbook details may remain explicitly unresolved only until deployable contract finalization.
9. **Assertion hardening:** Decide 9 and 10 after the protocol is fixed. The initial denylist portion of 9 can be explicitly deferred.
10. **Lifecycle and migration governance:** Decide 16 and 17 after 13 and 21. Decision 17 may wait for migration planning but must be resolved before any owner-field migration.
11. **Development profile:** Decide 18 once the permanent subject contract is frozen.
12. **Future delegation:** Explicitly defer or trigger Decision 19. It can safely wait unless a concrete multi-hop workflow is already required.

The primary owner-decision gate is now answered. Deployable contract finalization and value-specific test-vector design still require the applicable items in Section 5.1 to be resolved without weakening an approved property. Decision 19 and the initial denylist portion of Decision 9 are the only explicit functional deferrals recorded here.

## 5. Unresolved risks and assumptions

| Risk or assumption | Why it remains unresolved | Decisions that control it |
|---|---|---|
| Compromised gateway workload | A gateway with valid session access can act for those sessions; signer constraints reduce but do not eliminate impact | 1, 6, 14, 21 |
| Ordinary bearer-token replay | JWT plus ordinary mTLS does not bind the bearer to the gateway certificate | 7–9, 14, 20 |
| Event-dependent residual exposure | Suspension, permission change, or theft does not instantly invalidate an issued offline assertion | 7, 8, 13, 16, 20 |
| Signing-key compromise and permanent tombstones | Safe recovery requires independent trust, permanent tombstones, never-reused `kid`, and durable state | 11–13 |
| Revocation event gaps | Missing version may contain a key revocation and therefore requires immediate fail-closed reconciliation | 13 |
| Snapshot replay and freshness-attestation substitution | Recent receipt or a valid but unbound attestation must not make stale/different state fresh | 13 |
| Heartbeat/version substitution | A heartbeat must attest the latest namespace version and correspond exactly to locally complete state | 13 |
| Canonicalization ambiguity | Different byte representations can break or bypass payload-digest binding | 13 |
| Backup restoration rollback | Restored state may predate revocations or lose tombstones unless independently reconciled | 13 |
| Clock and freshness failures | Time-based assertions and attestations depend on synchronized trustworthy clocks and explicit fail-closed limits | 7, 13, 20 |
| Legacy ObjectId-to-UUID mapping authority | The protocol cannot establish historical record ownership; incorrect mapping can disclose or reassign research data | 17, 21 |
| Parent/JWKS/control-plane outage | Availability behavior depends on selected caching, revocation freshness, and fail-closed policies | 8, 12, 13 |
| Account lifecycle and retention | Identity events do not by themselves decide module data deletion, restoration, or acknowledgement | 16, 21 |

Assumptions retained from the source include: Parent remains the sole assertion issuer; modules independently verify assertions and enforce domain authorization; private keys never enter modules or source control; issuer namespaces never reuse `kid`; CORS is not an identity boundary; and no production identity migration occurs before a separately approved mapping and migration plan.

### 5.1 Outstanding implementation and operational register

The following items remain open after the recorded owner decisions. They are implementation or operational selections, not permission to weaken an approved security property:

| Open item | Preserved boundary |
|---|---|
| Production managed P-256 support and KMS/HSM provider | Decision 3 remains conditional; production must not proceed with ES256 until suitable managed P-256 support is confirmed |
| Exact production and staging issuer/JWKS URLs | Environments still require separate HTTPS issuers, endpoints, and disjoint keys |
| Gateway workload-authentication technology | It must be cryptographic and must support the approved strict signer policy |
| Accountable security, key, and incident operators | Separate governance, least privilege, rotation, audit, and incident ownership remain required |
| Numeric revocation freshness, clock-health, skew, propagation, and processing thresholds | State must remain complete and fresh; clock or threshold failure remains fail closed |
| Exact snapshot schema and deterministic set-like-entry handling | RFC 8785 JCS and SHA-256 are approved, but schema and deterministic semantics must be specified before conformance fixtures |
| Signed/authenticated attestation message envelope | It must bind namespace, exact version, completeness scope, exact SHA-256 payload digest, and generation time/validity in one independently authenticated statement |
| Hosted-environment marker registry | `HOSTED_MARKER_REGISTRY` requires reviewed platform-marker coverage, named maintenance ownership, change control, fail-closed ambiguity/missing-data behavior, and platform integration evidence; deterministic fixtures alone are insufficient |
| Control-plane transport and persistence technology | Delivery is TLS-protected; persistence remains atomic, durable, monotonic, and tombstone-preserving |
| Legacy identity reconciliation authority and artifact storage | Human accountability, protected versioning, and dual review are approved; migration remains unauthorized |
| Account-lifecycle propagation timing and module retention policy | Authenticated propagation/acknowledgement and module-owned retention are approved; exact values remain open |

## 6. Owner decision record

The following responses were explicitly supplied by the owner in the Phase 2.4C-B conversation on 2026-11-23. “No additional rationale supplied” records provenance accurately and does not infer a rationale.

| No. | Decision | Owner response (APPROVE / REVISE / DEFER) | Approved value or revised wording | Rationale | Date | Dependencies or follow-up |
|---:|---|---|---|---|---|---|
| 1 | Initial gateway topology | APPROVE | Parent gateway/BFF initially | No additional rationale supplied | 2026-11-23 | Decisions 6, 14, 15 |
| 2 | Assertion protocol | APPROVE | Strict JWT/JWS profile | No additional rationale supplied | 2026-11-23 | Decision 8 residual-risk condition |
| 3 | ES256 and P-256 support | APPROVE — CONDITIONAL | ES256/P-256 if production managed signing support is confirmed | No additional rationale supplied | 2026-11-23 | Open: provider/support; Decision 11 |
| 4 | Issuer and JWKS endpoints | APPROVE | Separate HTTPS endpoints per environment | No additional rationale supplied | 2026-11-23 | Exact URLs remain open |
| 5 | Audience registry | APPROVE | `papers-api`, `links-api`, `books-api`, `notes-api` | No additional rationale supplied | 2026-11-23 | Exact single audience per assertion |
| 6 | Gateway workload and signer policy | APPROVE | Cryptographic workload authentication and strict signer authorization | No additional rationale supplied | 2026-11-23 | Exact technology remains open |
| 7 | Lifetime and skew | APPROVE | `L = 300`, `S = 30` | No additional rationale supplied | 2026-11-23 | Decision 20 inequalities |
| 8 | Offline residual exposure | APPROVE — CONDITIONAL | Accept bounded exposure with approved JWKS and emergency-revocation controls | No additional rationale supplied | 2026-11-23 | Decisions 12–14 must be satisfied |
| 9 | `jti` and future denylist | APPROVE; DENYLIST DEFERRED | Canonical lowercase UUIDv4 `jti`; replay allowed; not single-use | No additional rationale supplied | 2026-11-23 | Future denylist needs separate policy |
| 10 | Token and claim bounds | APPROVE | 8 KiB cap; bounded `kid`; required non-empty permissions array with max 32 unique non-empty ASCII strings, max 64 characters; malformed member rejects whole assertion | No additional rationale supplied | 2026-11-23 | Unknown well-formed values grant nothing; exact module access only |
| 11 | Signing-key service and owners | APPROVE | Managed KMS/HSM or equivalent non-exportable signing | No additional rationale supplied | 2026-11-23 | Provider and operators remain open |
| 12 | JWKS cache and outage policy | APPROVE | 15-minute refresh; valid nonnegative stale age `<=24h` including equality; beyond/future/negative/invalid age fails closed; failed refresh does not reset age | No additional rationale supplied | 2026-11-23 | Unknown key rules and permanent tombstone override preserved |
| 13 | Emergency revocation system (see 13.1–13.15) | APPROVE | All 15 sub-decisions approved as recorded below | No additional rationale supplied | 2026-11-23 | Operational values/technologies remain open |
| 14 | Private ingress and bearer binding | APPROVE | Private ingress plus ordinary mTLS/equivalent; no certificate binding | No additional rationale supplied | 2026-11-23 | Bearer residual risk explicitly accepted |
| 15 | Direct public module APIs | APPROVE | No initial direct public module APIs | No additional rationale supplied | 2026-11-23 | Future public clients require separate approval |
| 16 | Account lifecycle propagation | APPROVE | Stop issuance; authenticated propagation/ack; module-owned retention | No additional rationale supplied | 2026-11-23 | Timing and retention remain open |
| 17 | Legacy owner mapping authority | APPROVE | Human authority, protected versioned artifact, dual review | No additional rationale supplied | 2026-11-23 | Authority/storage open; migration unauthorized |
| 18 | Development identity variable | APPROVE | `DEVELOPMENT_OWNER_ID`; canonical UUIDv4; reviewed hosted-marker registry; hosted/ambiguous/unhealthy detection fails closed | No additional rationale supplied | 2026-11-23 | Parent subject UUIDv4 contract; platform integration evidence required |
| 19 | Delegation/token-exchange trigger | DEFER | Wait for a concrete approved multi-hop workflow not safely served by a fresh destination assertion | No additional rationale supplied | 2026-11-23 | Not authorized for implementation |
| 20 | Exact temporal inequalities | APPROVE | Source §7.5 inequalities with `L = 300`, `S = 30` | No additional rationale supplied | 2026-11-23 | — |
| 21 | Parent/module authorization boundary | APPROVE | Parent entry entitlement only; module-owned roles and record authorization | No additional rationale supplied | 2026-11-23 | Must remain enforced after authentication |

### Decision 13 detailed owner record

| ID | Sub-decision | Owner response | Approved value or revised wording | Rationale / follow-up |
|---|---|---|---|---|
| 13.1 | Independent trust root and governance | APPROVE — 2026-11-23 | Independent revocation trust root or independently authenticated control-plane identity, with separate governance and credentials | No additional rationale supplied |
| 13.2 | Authenticated event and reconciliation control plane | APPROVE — 2026-11-23 | Independently authenticate every event, snapshot, heartbeat, lease, and reconciliation/control command | No additional rationale supplied |
| 13.3 | Permanent tombstones and monotonic local state | APPROVE — 2026-11-23 | Permanent compromised-key tombstones, never-reused `kid`, durable retention, and monotonic local state; exceptional removal requires separate recovery approval | No additional rationale supplied |
| 13.4 | Initial and post-restore synchronization | APPROVE — 2026-11-23 | Fail closed on first startup and restoration until complete, fresh authoritative state is durably established | No additional rationale supplied |
| 13.5 | Contiguous events and authoritative snapshots | APPROVE — 2026-11-23 | Process contiguous events; fail closed immediately on gaps; reconcile through independently authenticated authoritative snapshots | No additional rationale supplied |
| 13.6 | Snapshot completeness representation | APPROVE — 2026-11-23 | Bind issuer namespace, monotonic `N`, complete permanent-revocation set through `N`, explicit declaration, and unambiguous completeness scope | No additional rationale supplied |
| 13.7 | Timestamp attestation and heartbeat/lease | APPROVE — 2026-11-23 | Require complete durable snapshot **and** valid bound timestamp attestation **and** valid matching heartbeat/lease for the same namespace/exact version; neither evidence mechanism works alone | No additional rationale supplied; numeric validity parameters remain open |
| 13.8 | Canonical serialization and digest | APPROVE — 2026-11-23 | Normalize snapshot payload, apply RFC 8785 JCS, calculate SHA-256, and carry `payloadDigest` only in the independently authenticated envelope | No additional rationale supplied; exact schema, set rules, digest encoding, and envelope remain open |
| 13.9 | Attestation authentication and exact-state binding | APPROVE — 2026-11-23 | One independently authenticated statement binds namespace, exact version, completeness scope, exact payload digest, and generation time/validity; reject mismatch/substitution | No additional rationale supplied; envelope remains open |
| 13.10 | Trusted clock and skew | APPROVE — 2026-11-23 | Require trusted synchronized clock, explicit skew, monitoring, and fail-closed behavior | No additional rationale supplied; numeric thresholds remain open |
| 13.11 | Transport and persistence | APPROVE — 2026-11-23 | Require TLS delivery and atomic durable persistence of version, tombstone union, completeness, and bound freshness evidence | No additional rationale supplied; technology remains open |
| 13.12 | Restore anti-rollback | APPROVE — 2026-11-23 | Reject authoritative rollback, reconcile older local state, preserve tombstone union, and never refresh freshness through restore | No additional rationale supplied |
| 13.13 | Receipt versus durable applied acknowledgement | APPROVE — 2026-11-23 | Acknowledge applied/current only after authentication, binding, completeness, freshness, tombstone preservation, and atomic durable commit | No additional rationale supplied |
| 13.14 | Propagation and freshness guarantee | APPROVE — 2026-11-23 | Require explicit propagation/freshness SLO with processing and clock allowances; never claim instantaneous revocation | No additional rationale supplied; numeric SLO remains open |
| 13.15 | Fail-closed behavior | APPROVE — 2026-11-23 | Fail closed on gaps, incomplete/stale state, ambiguous binding, rollback, clock failure, or unresolved reconciliation | No additional rationale supplied |

## 7. Review boundary

The owner responses above approve the recorded architecture and security properties but do not by themselves resolve the outstanding implementation and operational register. Contract test vectors may be designed only from the approved wording plus separately resolved values where a vector requires those values. Implementation, keys, deployment configuration, Papers migration, and production operations remain outside Phase 2.4C-B and require separate authorization.
