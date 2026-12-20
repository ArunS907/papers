# CogniShelf Parent Identity Assertion Interface Specification

**Status:** Owner-approved architecture and security decisions; deployable contract remains unfrozen and no implementation exists  
**Scope:** CogniShelf Parent and independently deployed CogniShelf modules  
**Date:** 2026-11-23  

## 1. Executive summary

CogniShelf Parent is the authority for permanent account identity, authentication, account status, and ecosystem-level module access. Modules remain the authorities for their own records and must enforce record ownership after authentication. The already-approved permanent subject is a canonical lowercase UUIDv4. A module stores that exact subject as `ownerId`; it never accepts an owner identifier from a browser or other client input.

The owner-approved interface uses a Parent gateway/BFF that authenticates the browser through the Parent session and sends each module a short-lived, module-specific JWT access-token assertion. The assertion is a compact JWS signed only with ES256, conditional on confirmed production managed P-256 signing support. Each module verifies the signature and fixed algorithm, issuer, single audience, token type, time bounds, token ID, configured gateway `client_id`, authenticated connection workload, and canonical UUID subject before constructing a private immutable identity context. An assertion for `papers-api` is invalid at Links, Books, and Notes. Exact issuer/JWKS URLs, workload-authentication technology, configured client/workload identities, and infrastructure evidence remain unresolved operational selections.

The owner-approved deployment architecture makes module APIs unreachable from the public internet and permits ingress only from the Parent gateway over TLS plus cryptographic workload authentication. The exact workload-authentication and private-ingress technologies still require selection and evidence. The Parent signer separately authenticates the gateway workload, derives the account subject from validated Parent session/account state, and independently authorizes the requested audience and narrow ecosystem entitlement. It never signs a caller-supplied subject or arbitrary permission. Cryptographic module verification remains mandatory even on a private network.

Ordinary mTLS authenticates the connecting workload but does not bind an ordinary bearer JWT to its certificate. Anyone who obtains a bearer assertion and can reach the module may replay it until the verifier's effective expiration boundary (`now >= exp + S`) or effective revocation. The owner-approved initial architecture accepts this bounded residual risk subject to the approved JWKS, emergency-revocation, and ingress controls, and relies on private ingress, authenticated TLS, audience isolation, short lifetime, and token-safe logging; certificate-bound proof-of-possession remains deferred.

The owner-approved initial revocation model uses maximum assertion lifetime `L = 300` seconds with no mandatory per-request introspection and clock-skew allowance `S = 30` seconds. From the asserted `iat` to final possible verifier acceptance, the interval is less than `L + S`—less than 330 seconds. When early acceptance caused by clock skew is also included, the total earliest-to-latest verifier acceptance interval is less than `L + 2S`—less than 360 seconds. Actual exposure after suspension, permission change, theft, or another revocation event depends on when that event occurs relative to issuance and acceptance; this specification therefore does not describe a blanket “five-minute revocation window.” Near-immediate revocation would require a separately approved stronger architecture. Revocation-control freshness, heartbeat, clock-health, propagation, and lifecycle timing values remain unresolved and are distinct from approved JWT `L` and `S`.

Emergency signing-key revocation must use trust independent of the compromised assertion-signing key—for example, a separately governed revocation-control signing key/trust root or independently authenticated control-plane workload identity. A compromised or permanently retired signing key creates a permanent `kid` tombstone for the lifetime of that issuer trust namespace; expiration, cache refresh, reconciliation, restart, backup restoration, or ordinary cleanup never restores trust or permits identifier reuse. Modules synchronize complete, durable, monotonic revocation state before accepting protected traffic and fail closed when state is incomplete or exceeds its approved freshness limit. Freshness comes from authenticated evidence generated or attested by that independent trust domain, not from local receipt or restoration time, and that evidence must be cryptographically bound to the exact namespace, version, completeness claim, state payload, and validity period it authenticates. A recent attestation cannot be substituted onto different or stale state. First startup and backup restoration keep protected traffic closed until independent reconciliation establishes complete, fresh state. A version gap triggers immediate authoritative reconciliation and is never treated as current state. A disconnected module can still miss an event and trust the compromised key until its completeness/freshness control stops protected traffic; instantaneous revocation is not claimed.

No Parent UUID, gateway, assertion issuer, verification middleware, key infrastructure, or Papers migration exists today.

## 2. Approved decisions versus proposed decisions

### 2.1 Approved constraints

- Parent owns permanent identity, authentication, account lifecycle, ecosystem permissions, and assertion issuance.
- The permanent subject is a canonical lowercase UUIDv4 matching `^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`.
- The UUID is generated once, is independent of MongoDB/email/provider identifiers, and is never regenerated or reused.
- Modules own domain data, assertion verification, `ownerId` persistence, record authorization, and module permissions.
- Automatic account merging is prohibited.
- Development identity is an explicitly configured canonical UUIDv4, local/test only, client-independent, deterministic, and fail-closed in deployed environments.

### 2.2 Owner-approved decisions, conditions, and unresolved details

The Phase 2.4C-B owner record approves the following architecture and security properties, subject to its recorded conditions:

- Parent gateway/BFF as the browser-facing boundary; no initial direct public module APIs.
- Strict compact JWT/JWS assertions with ES256 as the sole algorithm, conditional on production managed P-256 signing support.
- Exact claims, protected headers, input bounds, `L = 300`, `S = 30`, replay semantics, and per-module single audiences.
- HTTPS JWKS distribution, 15-minute refresh maximum, inclusive valid stale-if-error age through exactly 24 hours, unknown-key behavior, rotation requirements, and permanent-tombstone override.
- Independently trusted emergency revocation with permanent tombstones, monotonic state, conjunctive complete durable snapshot plus timestamp attestation plus matching heartbeat/lease, atomic acknowledgement, restoration safety, and fail-closed behavior.
- RFC 8785 JCS and SHA-256 with `payloadDigest` carried only in the independently authenticated envelope.
- Private module ingress plus ordinary mTLS or equivalent cryptographic workload identity, explicitly without bearer-token certificate binding.
- Signer-side gateway workload authentication and independently enforced subject/audience/entitlement policy.
- Short-lived offline verification and its documented event-dependent residual exposure.
- Parent module-entry entitlement separated from module-owned roles, administration, domain permissions, and record authorization.
- Fail-closed development identity governed by the reviewed `HOSTED_MARKER_REGISTRY` contract.

Conditional selections and unresolved operational details remain explicit: managed P-256 support/provider, exact issuer/JWKS URLs, workload-authentication technology and identities, complete snapshot schema, set-normalization rules, digest/envelope encoding and authentication profile, clock/freshness/heartbeat/propagation values, transport, durable storage, lifecycle/retention values, hosted-marker inventory/evidence, migration authority/storage, and accountable operators. Decision 9's initial denylist and Decision 19's delegation/token-exchange profile remain deferred.

Approval of architecture and security properties does not freeze the complete deployable contract and does not authorize implementation, executable fixtures, keys, migration, infrastructure, deployment, production configuration, or operational readiness. Historical **PROPOSED** and **OPEN** labels elsewhere preserve R5 drafting context; current decision status is governed by `parent-identity-assertion-owner-decisions.md` and the Phase 2.4E reconciliations.

## 3. Current-state findings

### 3.1 CogniShelf Parent/original repository

The original repository is not yet a Parent identity service. Google OAuth authentication occurs in `server/config/passport.js:5-29`. The strategy finds or creates a MongoDB `User` by `googleId`; `server/config/passport.js:31-44` serializes the User ObjectId into the session and reloads the document. `server/models/User.js:3-30` contains Google ID, email, profile fields, and no permanent Parent UUID.

`server/config/session.js:5-28` uses a Mongo-backed Express session with a seven-day cookie, HTTP-only, SameSite Lax, and Secure in production. `server.js:27-33` installs sessions, Passport, and CSRF before API routes. `server/middleware/csrf.js:6-29` requires a session-bound header token on unsafe requests. These controls describe the present monolithic browser-to-Express flow, not a Parent-to-module assertion interface.

The approved planning direction is visible in `docs/architecture-planner.md:38-44` and decision D-002 at line 103, but `docs/architecture-planner.md:181-182` still lists identity and canonical user IDs as open design questions. No gateway, UUID account field, assertion endpoint, JWKS endpoint, or workload identity was found.

### 3.2 Papers

Papers currently supports Passport and a fail-closed development provider. `server/middleware/identityContext.js:10-46` stores a private frozen `{ provider, subjectId }`; the current subject is an ObjectId. `server.js:29-38` installs session, optional Passport, identity resolution, and CSRF. Research routes require normalized identity, and controllers retrieve the subject through `getResearchSubjectId`.

Current owner fields remain ObjectIds: `UserPaper.userId`, `Category.userId`, and `Reminder.user`. `server/middleware/externalRateLimit.js:25-36` assumes a 24-hex owner key and lowercases it. `server/services/academic/classificationHandoff.js:9-43` likewise restricts and lowercases the owner used for HMAC binding. These assumptions must change only during the separately authorized owner migration.

The package manifest contains Passport, Express sessions, and connect-mongo. It contains no JWT, PASETO, or OAuth authorization-server library. This document does not select a package.

### 3.3 Direct access and forgeable input

Today `server.js:25` installs default CORS middleware and exposes the same Express application. No verified network gateway restriction exists. Any ordinary HTTP header received from a browser or public client—including `X-User-Id`, `X-Owner-Id`, `X-Identity-Provider`, or a claimed gateway header—is forgeable. A future module must not derive identity from such fields. `Authorization` is meaningful only after cryptographic verification of the contained assertion.

## 4. Target trust boundary

```mermaid
flowchart LR
    C[Browser or client] -->|HTTPS; Parent session cookie; CSRF on unsafe requests| P[CogniShelf Parent gateway/BFF]
    P -->|Authenticated session reference + requested audience| I[Parent identity/assertion service]
    W[Gateway workload identity] -->|mTLS or cloud workload identity| I
    I -->|ES256 signed, single-audience, short-lived assertion| P
    P -->|TLS + workload authentication + Authorization: Bearer| M[Papers or another module]
    K[Parent public JWKS] -->|Pinned issuer/JWKS configuration| M
    M --> V[Assertion verification middleware]
    V -->|Private immutable identity context| A[Module authorization]
    A -->|ownerId-scoped query| D[(Module-owned data)]
    C -. no trusted identity headers; no ownerId authority .-> M
```

The trust boundary is not “behind a proxy.” A module trusts a request only when all of these are true:

1. The assertion signature validates with a key obtained from the module's statically configured Parent issuer/JWKS location.
2. Every header and claim rule in this specification succeeds.
3. The assertion audience equals that module's configured audience.
4. The transport came through an allowed ingress path; in the preferred topology, the caller also presents valid Parent gateway workload identity.
5. Module authorization permits the requested domain operation and owner-scoped record.

Network controls and mTLS are defense in depth; they never replace assertion validation. Conversely, a valid bearer assertion does not grant access to arbitrary records.

The signer is its own authorization boundary. It authenticates the gateway workload through **PROPOSED** mTLS identity, cloud-native workload identity, or an equivalent cryptographic service credential—not a `client_id` header or JSON field. It resolves the human subject from server-side Parent session/account state, confirms the account is active and entitled to the requested module, restricts that workload to configured audiences, and constructs the entitlement list itself. The gateway may request an operation for its authenticated browser session; it may not choose an arbitrary UUID, audience, or permission.

These controls are distinct: user authentication establishes the account; gateway workload authentication establishes the calling service; signer authorization determines what assertion that workload may obtain; module verification establishes whether the resulting assertion is acceptable; module authorization governs operations and records.

## 5. Authentication and assertion sequence

```mermaid
sequenceDiagram
    actor B as Browser
    participant P as Parent gateway/BFF
    participant S as Parent session/account service
    participant J as Parent assertion signer
    participant M as Papers API
    participant D as Papers database

    B->>P: HTTPS request + Parent session cookie
    P->>S: Validate session, account status, module access
    S-->>P: Active account + canonical Parent UUID
    Note over P: Unsafe cookie-authenticated request also passes Parent CSRF validation
    P->>J: Workload-authenticated request: session reference + papers-api
    J->>S: Resolve subject; verify active account and Papers entitlement
    S-->>J: Canonical UUID + authorized papers:access
    J-->>P: ES256 at+jwt (short-lived)
    P->>M: TLS/workload-authenticated request + Authorization: Bearer assertion
    M->>M: Parse strictly; select configured JWKS key; verify signature
    M->>M: Validate typ, alg, kid, iss, sub, aud, iat, exp, jti
    M->>M: Create private frozen {provider: parent, subjectId: UUID}
    M->>D: Query with ownerId = subjectId
    D-->>M: Owner-scoped result
    M-->>P: Domain response
    P-->>B: Browser response
```

The Parent cookie is never forwarded to a module. The bearer assertion is never returned to, stored by, or exposed to browser JavaScript in the gateway model.

## 6. Protocol comparison

| Option | Security and operation | Fit |
|---|---|---|
| JWT/JWS | Standard issuer/audience/time semantics, local verification, JWKS rotation, broad Node and cross-language support. Requires a strict profile to avoid algorithm confusion and cross-JWT substitution. | **Recommended** for independent modules. |
| PASETO v4.public | Fixed version/purpose avoids algorithm negotiation and uses modern signatures. Smaller standards/tooling ecosystem, no native OAuth/JWKS profile, and would require a custom audience/issuer/rotation contract. | Viable, but custom ecosystem work outweighs its benefit here. |
| Opaque token + RFC 7662 introspection | Immediate central active-status decisions and simple module token handling. Adds Parent availability/latency to every request, introspection client credentials, caching/revocation trade-offs, and more state. | Viable if near-instant revocation is mandatory. |
| OAuth 2.0 token exchange (RFC 8693) | Established way to exchange a broader token for a resource-specific token and represent delegation. | Useful later for multi-hop agent/service delegation; unnecessary for the first gateway-to-module hop. |
| Trusted proxy header | Operationally simple. Without cryptographic binding and unreachable private ingress, a forged header becomes account takeover. | Rejected as the identity mechanism. |

The recommended JWT profile follows the defensive principles in [RFC 8725](https://www.rfc-editor.org/rfc/rfc8725.html) and the resource-server validation model in [RFC 9068](https://www.rfc-editor.org/rfc/rfc9068.html). JWT is recommended because the required safeguards can be specified narrowly and it integrates with JWKS and independent resource servers. It is not recommended because it is merely familiar.

CogniShelf uses a stricter internal profile inspired by RFC 9068, not a claim that the current Parent is already an OAuth authorization server or fully implements that RFC. It restricts `typ` to one spelling, `aud` to one string, `alg` to ES256, requires `jti`, `client_id`, and the proposed `permissions` entitlement claim, rejects unknown protected headers, and imposes tighter lifetime/size rules. These additions do not weaken RFC 9068's required issuer, audience, signature, and expiration validation.

## 7. Recommended assertion contract

### 7.1 Serialization and cryptography

**PROPOSED:** Compact JWS with exactly three base64url segments and an unencrypted JWT claims set.

- Signing algorithm: ES256 (ECDSA P-256 with SHA-256), and only ES256.
- Reason: asymmetric verification, compact tokens, broad JOSE/JWKS and managed-key support, and no shared signing secret in modules.
- `none`, all HMAC algorithms, RSA algorithms, EdDSA, and every other algorithm are rejected for this token profile even if a library supports them.
- Encryption is not required because the token contains identifiers and authorization metadata, not secrets. Confidentiality comes from TLS. Sensitive profile data must not be placed in the assertion.
- Compression and detached/unencoded payloads are prohibited.
- Maximum encoded bearer value: **PROPOSED 8,192 bytes**, including the compact token but excluding the `Bearer ` prefix. Oversized values are rejected before decoding.

ES256 is a proposal. **OPEN — OWNER DECISION REQUIRED:** approve ES256 after confirming production key-management support. If the selected key service cannot protect P-256 signing keys, the algorithm decision must be revisited explicitly rather than enabling multiple algorithms casually.

### 7.2 Protected header

The protected header must contain exactly:

```json
{
  "alg": "ES256",
  "kid": "<parent-managed-key-id>",
  "typ": "at+jwt"
}
```

Rules:

- All three members are required strings.
- `alg` must equal `ES256` before and during cryptographic verification.
- `typ` must equal lowercase `at+jwt` exactly. Other case or `application/at+jwt` is rejected by this stricter ecosystem profile.
- `kid` is case-sensitive, 1–64 ASCII characters, proposed pattern `^[A-Za-z0-9._-]{1,64}$`, and must uniquely identify one active or overlapping Parent verification key.
- Duplicate JSON member names are rejected.
- Unknown protected-header members are rejected.
- `jku`, `jwk`, `x5u`, `x5c`, `crit`, `b64`, and embedded/remote key material are prohibited.
- No unprotected JWS header is permitted.
- The module never follows a URL supplied by a token.

### 7.3 Required claims

Example only; not a real token:

```json
{
  "iss": "https://identity.cognishelf.example",
  "sub": "4f17f8a8-81e9-4e5a-8fe1-9e9958627aed",
  "aud": "papers-api",
  "iat": 1795363200,
  "exp": 1795363500,
  "jti": "d07c556f-b46a-4f74-926f-4a79166e63db",
  "client_id": "cognishelf-parent-gateway",
  "permissions": ["papers:access"]
}
```

| Claim | Type and validation |
|---|---|
| `iss` | Required string; exact byte-for-byte equality with one configured HTTPS Parent issuer; no normalization or discovery from the token. Trailing-slash differences fail. |
| `sub` | Required string; exact approved canonical lowercase UUIDv4; no trimming or normalization. This becomes module `ownerId`. |
| `aud` | Required string, not array; exact equality with one configured module audience. Exactly one module per assertion. |
| `iat` | Required JSON integer NumericDate in seconds; not a string or fractional value; no more than proposed 30 seconds in the future. |
| `exp` | Required JSON integer NumericDate; strictly greater than `iat`; request time must be before `exp` with only the proposed skew rule. `exp - iat` must be no more than proposed 300 seconds. |
| `jti` | Required string; canonical lowercase UUIDv4 generated uniquely per assertion. Used for correlation and optional revocation; never logged with the full token. |
| `client_id` | Required string identifying the gateway workload authenticated by the signer. The signer derives it from cryptographic workload identity; it never trusts a requested claim value. The module requires the expected value in addition to connection workload authentication. It is not an owner. |
| `permissions` | **Approved Parent ecosystem-entitlement namespace.** Required non-empty array with at most 32 unique entries. Every entry is a non-empty ASCII string of at most 64 characters. Any malformed entry rejects the entire assertion; valid entries cannot mask malformed ones. Only the exact destination module's approved `<module>:access` value permits module entry. The signer derives entries from Parent entitlement state; the gateway cannot supply arbitrary entries. Unknown but well-formed values grant no authority. |

`nbf` is optional. If present, it must be an integer NumericDate, must not exceed `exp`, and the current time plus proposed 30-second skew must be at or after it. Parent should normally omit it to reduce clock-related failures.

Unknown payload claims are ignored after successful signature verification and must never grant authorization. Duplicate claim names are rejected. Claims are decoded as UTF-8 JSON only. Arrays/objects are rejected where a scalar is specified. `NaN`, infinity, fractional NumericDates, and numeric strings are invalid.

`permissions` means permission to enter the named module, not permission to administer it or perform every operation. `papers:access`, `links:access`, `books:access`, and `notes:access` are Parent ecosystem entitlements. Module-local roles, administrator status, capabilities, operation policy, and record ownership remain module data evaluated after assertion verification. Parent cannot create a module administrator by adding a claim to this assertion profile. A module administrator is represented in that module's own authorization store, keyed by `ownerId`, unless a later module-specific contract is separately approved. Missing the module's access entitlement produces 403 even when authentication succeeds.

### 7.4 Signer request authorization

Before signing, the Parent signer must:

1. Authenticate the caller as a registered gateway workload using **PROPOSED** mTLS, cloud workload identity, or an equivalent cryptographic mechanism.
2. Map that authenticated workload to a server-side policy containing allowed audiences and assertion profile; a caller-supplied `client_id` is ignored.
3. Accept a server-side Parent session/account reference, not an authoritative UUID from the gateway.
4. Resolve the canonical subject from Parent-controlled session and account state.
5. Revalidate that the session is current, the account is active, and the account has the requested module entitlement.
6. Permit only an audience registered for that workload and derive the matching `<module>:access` entitlement itself.
7. Reject arbitrary subjects, audiences, permissions, service-token types, and claims.
8. Audit the authenticated workload, resolved subject, audience, entitlement decision, `jti`, and outcome without logging the token.

A compromised gateway can act for sessions it can legitimately access and can alter proxied domain requests. The signer limits the blast radius by refusing UUID input, limiting the gateway to registered audiences and the narrow entitlement vocabulary, rechecking account/session state, using short lifetimes, and auditing anomalous issuance. It cannot fully protect users whose valid sessions are available to a fully compromised gateway; gateway hardening and incident response remain critical.

### 7.5 Exact time validation

Let `now` be the verifier's current Unix time in seconds; `iat`, `exp`, and optional `nbf` be JSON integer NumericDates; `L` be the configured maximum issuance lifetime; and `S` be the configured clock-skew allowance. The proposed values are `L = 300` and `S = 30`, both requiring owner approval.

The verifier applies all checks:

1. `iat` and `exp` exist and are integers.
2. `exp > iat`.
3. `exp - iat <= L`.
4. `iat <= now + S`.
5. `now < exp + S`.
6. If `nbf` exists, it is an integer, `nbf <= exp`, and `now + S >= nbf`.

Skew does not permit Parent to issue a token with `exp - iat > L`; the maximum token lifetime remains `L`. The `iat <= now + S` check permits the earliest acceptance at approximately `now = iat - S`. The `now < exp + S` check permits the latest acceptance immediately before `now = exp + S`. Therefore the total earliest-to-latest interval is:

```text
latest boundary - earliest boundary
< (exp + S) - (iat - S)
= (exp - iat) + 2S
<= L + 2S
```

With proposed `L = 300` and `S = 30`, the interval can approach but remains less than `300 + 60 = 360` seconds. Thus `L` is the maximum issued token lifetime, `S` is tolerated on each relevant temporal boundary, and less than `L + 2S` is the maximum total verifier acceptance interval. A verifier clock that differs substantially cannot be made safe by larger leeway: it must alert and fail closed when local time synchronization is unhealthy.

Measured from the assertion's own `iat`, final possible acceptance is:

```text
latest boundary - iat
< (exp + S) - iat
= (exp - iat) + S
<= L + S
```

For proposed `L = 300` and `S = 30`, this is less than 330 seconds. This `iat`-to-final-acceptance bound differs from the less-than-360-second earliest-to-latest bound, which additionally includes acceptance up to `S` before `iat`. Neither bound is a fixed post-event revocation window: actual residual exposure after an event depends on the event time, the assertion's `iat` and `exp`, verifier skew, and when the assertion is presented.

Boundary examples: at `now = exp`, the token is accepted while `S > 0`; at `now = exp + S`, it is rejected. An `iat` exactly `S` seconds in the future is accepted; one beyond `S` is rejected. An `nbf` exactly `S` seconds ahead is accepted; one second further is rejected. These inequalities are used everywhere in this specification.

**OPEN — OWNER DECISION REQUIRED:** workload authentication technology, exact signer policy, issuer URI, gateway `client_id`, entitlement vocabulary/claim name, 300-second `L`, 30-second `S`, 8 KiB size cap, and collection bounds.

## 8. Audience isolation

Proposed audience registry:

| Module | Audience |
|---|---|
| Papers | `papers-api` |
| Links | `links-api` |
| Books | `books-api` |
| Notes | `notes-api` |

- An assertion contains one audience as a JSON string. Arrays and multi-audience assertions are rejected.
- A generic `cognishelf-api` audience is prohibited because it permits cross-module substitution.
- Each module has one configured audience per deployment environment. Configuration, not request input, selects it.
- Development, test, staging, and production issuers/audiences must not overlap accidentally. A recommended form is separate issuers plus the stable audience names; environment-specific audience suffixes are optional if issuer separation is guaranteed.
- A module calling another module must obtain a new assertion for the destination. It must not forward the inbound assertion.
- Human-delegated cross-module calls require the same human `sub` plus separate actor/delegation metadata under a future approved profile. A service-only operation uses a different token type and must not construct a human owner context.
- RFC 8693 token exchange is deferred until genuine multi-hop delegation is needed.

## 9. Key management and rotation

### 9.1 Private signing keys

- Parent alone owns the ES256 private key.
- Production private keys belong in a managed KMS/HSM or equivalent non-exportable signing service where available. A secret manager containing an exportable PEM is a less preferred fallback.
- Keys never enter source control, `.env.example`, images, logs, module configuration, or module deployments.
- Signing permissions are limited to the Parent assertion issuer workload. Administrative key operations require separate privileges and audit logging.
- Development/test keys are separate from staging and production. Production modules must reject nonproduction issuers and keys.

### 9.2 JWKS distribution

- Parent publishes public verification keys at a statically configured HTTPS JWKS URL associated with the configured issuer.
- A module obtains the URL from trusted deployment configuration or pinned Parent metadata, never `jku`, `x5u`, or any token field.
- Each JWK exposes public values only and is constrained to `kty=EC`, `crv=P-256`, `use=sig`, `alg=ES256`, and a distinct case-sensitive `kid`.
- Duplicate `kid` values, private `d` parameters, wrong curves, wrong use, or conflicting algorithm metadata invalidate the JWKS response.
- HTTPS certificate and hostname verification are mandatory.

### 9.3 Normal rotation

**PROPOSED procedure:**

1. Generate a new protected signing key and unique unpredictable `kid`.
2. Publish its public JWK before using it.
3. Wait at least one normal JWKS refresh interval.
4. Begin signing new assertions with the new key.
5. Continue publishing the old public key for at least the maximum token lifetime, clock skew, and cache propagation window after the last old-key token was issued.
6. Remove the old public key only after no valid old-key assertion can remain.

Every new signing key uses a `kid` never previously used within that issuer trust namespace. Normal operational retirement may remove an uncompromised public key from JWKS after overlap, but its identifier is still never recycled. If a key is classified as compromised or permanently retired, the permanent-revocation rules in §9.5 apply and are stronger than ordinary rotation/retirement cleanup.

Approved normal cache policy: refresh JWKS at most every 15 minutes; honor shorter safe server cache headers but cap them at 15 minutes. On an unknown `kid`, perform one rate-limited immediate refresh, then reject if still unknown. Never repeatedly fetch per hostile request.

### 9.4 Normal JWKS outage mode

- A previously validated last-known-good JWKS may be used during stale-if-error only for known, non-revoked `kid` values when calculated age is valid, nonnegative, and **less than or equal to 24 hours**. Use at exactly 24 hours is permitted; use when age exceeds 24 hours is prohibited. Age is measured from the last successful authenticated JWKS fetch. Failed, malformed, unauthenticated, or rejected refreshes never reset that timestamp. A future last-successful-fetch timestamp, negative calculated age, arithmetic failure, or unhealthy clock state fails closed under the clock-health policy. Token time validation still applies, and these JWKS rules do not change `L = 300` or `S = 30`.
- An unknown `kid` triggers one rate-limited refresh. If refresh fails or the key remains unknown, the request fails closed; the module never guesses or selects another key.
- After the stale interval, the module stops accepting assertions until it obtains authenticated current key/revocation state.
- Modules alert on refresh failure, increasing JWKS age, entry into stale mode, unknown-key storms, and approach to the fail-closed deadline.
- This mode addresses availability only. It must not override explicit local revoked-key state.

### 9.5 Emergency key-compromise mode

Ordinary JWKS cache expiry is not an emergency-revocation mechanism. Emergency revocation must remain trustworthy when the ES256 assertion-signing private key is compromised. The assertion-signing key is therefore explicitly unauthorized for revocation-control events, state snapshots, or commands; possessing it cannot revoke, un-revoke, replace, or roll back emergency state.

**PROPOSED:** Parent maintains an independently trusted control plane using either (a) a separate revocation-control signing key anchored in a distinct pinned trust root or (b) independently authenticated control-plane workload identity such as separately governed mTLS/cloud workload credentials. Revocation-control credentials, trust configuration, permissions, operators, storage, rotation, and audit access are separate from assertion-signing credentials and signer operations. A revocation event contains issuer, revoked `kid`, event ID, issued time, and monotonically increasing revocation-state version. Each module validates the independent control-plane identity/signature, durably records the revoked `kid` and version locally, immediately evicts it from usable cache, and rejects it even if it remains in a cached JWKS.

Parent also publishes authoritative revocation state through a periodically reconciled endpoint authenticated by the same independent revocation trust domain. A module must complete initial synchronization, establish completeness, and durably record a current monotonic state version before it accepts protected traffic. Modules then reconcile on a proposed frequent interval.

#### 9.5.1 Permanent compromised-key tombstones

- A signing key classified as compromised or permanently retired remains revoked for the lifetime of that issuer's trust namespace. Its revocation is not bounded by assertion expiry, JWKS cache duration, public-key removal, audit retention, or a general tombstone-retention period.
- A permanently revoked `kid` is never trusted or issued again. All replacement keys use new, unique identifiers. Modules reject the `kid` even if a later JWKS, event, or snapshot advertises its public key.
- The permanent tombstone survives process restart, cache refresh, JWKS replacement, ordinary reconciliation, backup/restore, and operational cleanup. It is part of authoritative security state, not an expiring cache entry.
- Temporary operational retirement may stop use of an uncompromised key without classifying it as compromised, but it never permits `kid` reuse and cannot weaken or overwrite an existing permanent tombstone.
- Removing a permanent tombstone is not an ordinary cleanup, retention, or rollback action. Any exceptional removal requires a separately approved recovery protocol with independent authorization, explicit auditability, and a clearly defined issuer trust-reset boundary. This specification does not design that protocol.

#### 9.5.2 Version completeness, gaps, and snapshots

Revocation state is current only when its completeness is established. A module stores a durable accepted version `v` and permanent-tombstone set. For contiguous event processing, an event for `v + 1` may be applied; a duplicate or older event cannot roll state back. If the next observed event has version greater than `v + 1`—for example, local version 10 receives version 12—the module has a gap and must assume a missing version may contain a revocation.

On a gap, the module immediately marks revocation state incomplete, stops protected traffic, and begins authoritative reconciliation. It does not mark version 12 current merely because it is newer. Protected traffic resumes only after the module has established a complete authenticated state.

**Approved conceptual reconciliation:** the independently trusted control plane provides an authenticated authoritative full-state snapshot containing the issuer trust namespace, a monotonic snapshot version `N`, the complete permanent-revocation set through `N`, an unambiguous declaration that it is complete through `N`, and authoritative generation time. The snapshot payload contains those authoritative state fields and does **not** contain `payloadDigest`. After the still-to-be-frozen semantic normalization of set-like fields, the defined snapshot payload is serialized with RFC 8785 JSON Canonicalization Scheme (JCS), and SHA-256 is calculated over those exact canonical payload bytes. `payloadDigest` exists only in the independently authenticated timestamp-attestation envelope, which binds the digest to the namespace, exact `N`, completeness declaration/scope, authoritative generation time, and attestation validity information. This non-self-referential representation prevents the digest from being part of the bytes it represents. Exact schema field names beyond the selected concepts, array normalization semantics, digest text encoding, envelope encoding, independent authentication/signature profile, transport, and storage technology remain open.

The module validates the independent control-plane trust and namespace, requires `N >= v`, verifies that the snapshot contains every locally known permanent tombstone, recalculates the JCS/SHA-256 digest, verifies the timestamp attestation's exact-state binding, and verifies the matching heartbeat/lease described below. It atomically persists the union of authoritative and locally known permanent tombstones with the snapshot/version and bound evidence, and only then marks state complete and eligible to become current/fresh. A snapshot or event with a lower version is rejected for state transition. No snapshot, event, JWKS response, restore, or cleanup can remove a permanent tombstone already accepted locally.

Snapshot completeness and snapshot freshness are separate requirements. A snapshot may be complete through `N` yet too old to establish current revocation state. Freshness must be based on authenticated evidence generated or attested by the independent revocation-control authority, not on the module's local `receivedAt`, file timestamp, process start time, cache insertion time, or backup-restoration time. Replaying or redelivering an old snapshot never resets its freshness.

If timestamp-based freshness attestation is used, the independently authenticated attestation must bind unambiguously, in one verifiable security statement, to all of the following:

- the issuer trust namespace;
- exact snapshot version `N`;
- the snapshot's completeness declaration and the precise scope through which completeness is claimed;
- the exact snapshot payload, preferably by a cryptographic digest over a precisely specified canonical representation; and
- the authenticated generation/attestation time or validity interval.

The module recalculates or otherwise verifies the payload binding and confirms that every bound field matches the exact snapshot proposed for application. Authentication of a timestamp or attestation alone is insufficient: a valid recent signature over time data cannot authenticate an unrelated, modified, incomplete, differently scoped, or older snapshot. Namespace, version, completeness scope, payload binding, or time mismatch causes rejection. Evidence for one issuer trust namespace cannot be reused for another. The snapshot and its bound attestation form one logically consistent state transition; neither is applied independently.

The module distinguishes authenticated generation/attestation time from receipt time, validates time-based evidence using a trusted synchronized clock and an explicit allowed skew, and rejects stale or implausibly future evidence. Replayed evidence cannot extend freshness beyond its authenticated validity interval. RFC 8785 JCS and SHA-256 are approved as specified above. The exact schema, set normalization, digest encoding, attestation authentication/signature mechanism and envelope encoding, freshness age, clock-health threshold, and revocation-control skew values remain open owner decisions.

A valid independently authenticated heartbeat or lease is **mandatory in addition to** the complete durably applied snapshot and its valid independently authenticated timestamp attestation. It binds the issuer trust namespace, latest authoritative revocation-state version `N`, generation time or validity interval, unique event/lease identity, and an explicit assertion that `N` remains the latest authoritative version for that namespace. The heartbeat/lease, snapshot, and timestamp attestation must name the same namespace and exact `N`. Neither timestamp attestation nor heartbeat/lease alone establishes completeness or freshness. Mere delivery, transport liveness, or a newly signed wrapper around old state is insufficient.

A heartbeat referencing `N` contributes to current/fresh status only when the module has authenticated, completely applied, and durably persisted the exact snapshot state through `N` and validated the matching timestamp attestation. If local complete state is older than `N`, or cannot be shown to correspond to `N`, the module immediately stops protected traffic and reconciles the missing state. A heartbeat reporting a newer version likewise stops traffic and triggers reconciliation; it never extends freshness for an older local snapshot. A heartbeat for another namespace, an older or mismatched version, an ambiguous latest-version assertion, or an invalid interval is rejected. Protected traffic opens only when the complete durable snapshot, bound timestamp attestation, matching heartbeat/lease, trusted-clock health, and all anti-rollback/completeness checks are simultaneously valid.

An implementation may instead account for every missing contiguous event, but it must prove that all versions through the resulting current version were authenticated and durably applied. Exact event and snapshot formats, storage, frequency, and service levels remain open owner decisions.

Successful delivery is not successful application. Receipt may be acknowledged only as transport receipt. An “applied/current” acknowledgement for version `N` is sent only after independent authentication of the evidence, verification that namespace/version/completeness/payload/time bindings match the exact state, preservation of all permanent tombstones, freshness checks, and atomic durable persistence of the logically consistent snapshot-and-attestation transition succeed. Any ambiguity or verification failure leaves revocation state incomplete or unusable and protected traffic fail closed. A crash before durable commit produces no applied acknowledgement; after restart the module resumes from its last durable complete version and reconciles any gap.

If reconciliation cannot establish completeness, protected traffic remains stopped. If complete state cannot be refreshed before the approved freshness deadline, the existing freshness fail-closed rule also applies. Completeness and freshness are both required.

**Startup and restoration anti-rollback sequence:**

1. On first startup or after restoring any backup, keep protected traffic disabled.
2. Load durable local version and permanent tombstones, if present, as locally known security state, but do not treat their load or restoration time as proof of completeness or freshness.
3. Obtain independently authenticated authoritative events or a full snapshot with valid completeness and freshness evidence.
4. If the restored/local durable version is greater than authoritative snapshot version `N`, reject that snapshot as a rollback and remain fail closed pending authoritative reconciliation. If the restored/local version is lower, account for every missing event or accept a valid complete snapshot under the rules above.
5. Preserve the union of all locally known permanent tombstones and all authoritative permanent tombstones. No restore, reconciliation, snapshot, JWKS response, or cleanup may remove a locally accepted tombstone.
6. Atomically durably persist the reconciled version, unioned tombstone set, completeness state, and authenticated freshness evidence; only afterward may an applied/current acknowledgement be sent.
7. Open protected traffic only while the persisted state remains both complete and within the approved authenticated freshness bound.

A recent restore of old state or old evidence does not make it fresh. Restored state alone never authorizes protected traffic.

If event delivery fails, the module continues accepting a not-yet-revoked cached key only until it learns the revocation or its revocation-state freshness deadline expires; instantaneous revocation cannot be guaranteed. A disconnected module may miss the emergency event and trust a compromised assertion key until that deadline, at which point protected traffic fails closed even if its JWKS cache is otherwise usable. The guaranteed exposure window is therefore the approved maximum independent-control-plane propagation/freshness interval plus bounded processing/clock allowance—not the normal 24-hour JWKS stale window. If no such guarantee can be operated, the safer fallback is to stop protected traffic during a declared key compromise.

Incident procedure: stop the signer, create the permanent `kid` tombstone, publish/send authenticated revocation state, confirm each module's durable applied/current acknowledgement rather than mere receipt, activate a replacement key with a new identifier, rotate implicated workload credentials, and inspect issuance audit records by `jti`, subject, audience, and time without logging tokens.

**APPROVED SECURITY PROPERTIES; OPERATIONAL DETAILS OPEN:** independent revocation trust, permanent tombstones, monotonic/gap behavior, complete durable snapshot state, mandatory bound timestamp attestation **and** matching authoritative heartbeat/lease, RFC 8785 JCS/SHA-256 with envelope-only digest, anti-rollback, atomic durable acknowledgement, and fail-closed behavior are approved. Key service, JWKS URL, normal cache/overlap evidence, independent trust mechanism/root and governance, event/endpoint technology, durable storage, exact snapshot schema and set normalization, digest/envelope encoding and authentication profile, trusted-clock/skew/freshness values, transport, reconciliation interval, propagation SLO, and operational runbooks remain open.

## 10. Gateway and transport security

### 10.1 Browser to Parent

- Browser authenticates only to Parent using the Parent-managed session cookie or a future approved public-client flow.
- Current cookie-authenticated unsafe requests retain CSRF protection. Parent integration must not weaken `server/middleware/csrf.js` behavior without a separate design.
- Session cookies are not bearer assertions and are never forwarded to modules.
- Assertions are not placed in browser storage, HTML, JavaScript variables, URLs, query parameters, localStorage, sessionStorage, or readable cookies.

### 10.2 Parent to module

- Use `Authorization: Bearer <assertion>` on the internal upstream request.
- TLS is mandatory on every network hop, including after load-balancer termination.
- Preferred production ingress is private-network/gateway-only plus mTLS workload authentication between Parent and module, or a platform workload-identity mechanism with equivalent peer authentication.
- The assertion still provides end-to-end issuer, subject, audience, entitlement, and expiry validation. Ordinary mTLS authenticates the connecting workload and restricts who can reach the module, but it does not cryptographically bind this bearer JWT to the client certificate. Anyone with the token and an accepted network/workload path may replay it.
- Parent strips inbound `Authorization`, `Forwarded`, `X-Forwarded-*`, `X-User-*`, `X-Owner-*`, `X-Identity-*`, and any internal actor header from the browser-facing request before constructing the upstream request. It sets only explicitly supported forwarding metadata.
- Module ingress/proxy also removes or ignores all identity headers. Only verified assertion claims construct identity.

Direct browser-to-module access is not supported by this proposed first architecture. If a module remains publicly reachable for health checks or operational reasons, protected routes still require the complete assertion and should be network-restricted separately.

Certificate-bound access tokens or another proof-of-possession design could bind use to a key held by the gateway and reduce replay by a token-only thief. That design requires confirmation/key-binding claims, certificate rotation, proxy preservation, and verifier support. It is deferred as disproportionate for the initial small ecosystem unless the owner rejects the ordinary-bearer residual risk.

### 10.3 Logging and observability

- Never log the Authorization header, compact JWT, session cookie, private key, or raw JWKS response containing unexpected private material.
- Reverse proxies, APM agents, error reporters, request dumps, and traces must redact these values before production.
- Audit logs may record `jti`, canonical subject, issuer, audience, gateway client ID, decision, route template, and timestamp subject to privacy policy. Hashing the subject for general operational metrics is preferable where identity is unnecessary.
- Error bodies never include token fragments, decoded claims, key material, or detailed validation cause.

## 11. Expiration, revocation, replay, and lifecycle

### 11.1 Proportionate initial model

**PROPOSED:** assertions live no longer than 300 seconds, modules verify locally, and Parent does not provide mandatory per-request introspection initially.

Consequences:

- Suspension, deletion, provider unlinking, and permission changes stop new assertion issuance immediately at Parent.
- An already issued assertion may remain usable until immediately before `exp + S`. The issued lifetime is capped at `L`; from `iat` to final possible acceptance the interval is less than `L + S`, while the complete earliest-to-latest interval including early skew acceptance is less than `L + 2S`. Actual post-event exposure depends on event timing. This does not make revocation instantaneous.
- Provider unlinking does not change the permanent UUID. Existing Parent sessions are re-evaluated or revoked according to Parent account policy.
- Restoration resumes assertion issuance for the same UUID after Parent authorizes restoration.
- Account deletion never reuses the UUID and triggers module-specific lifecycle work outside the assertion protocol.

### 11.2 Stronger alternatives

- A `jti` denylist can revoke selected tokens but requires a shared low-latency store or distribution feed and cleanup.
- An account/session authorization version can invalidate families of assertions only if modules receive the current version through introspection or a reliable event/cache mechanism.
- RFC 7662 introspection can provide current `active` state but adds Parent availability and latency to each authorization decision; caching recreates a revocation window.
- Sender-constrained/proof-of-possession tokens reduce replay but add certificate/key lifecycle and client complexity. They are deferred for this small ecosystem.

**OPEN — OWNER DECISION REQUIRED:** whether the proposed offline-verification residual exposure is acceptable: less than `L + S` from `iat` to final possible acceptance, less than `L + 2S` across the full earliest-to-latest interval, and event-dependent exposure after suspension or theft. If it is not, online introspection or a reliable revocation/version service is a prerequisite, not a later enhancement.

### 11.3 `jti`, replay, retry, and idempotency

`jti` uniquely identifies an assertion for audit and possible targeted revocation. It does not make a bearer assertion single-use. Under the proposed initial model, repeated requests carrying the same still-valid assertion are allowed.

- **Token replay** is reuse of a captured assertion by an unauthorized party or in an unintended request.
- **HTTP retry** is a client/gateway repeating a request after timeout or failure; it may be legitimate but can duplicate effects.
- **Idempotency** is a domain guarantee that repeating an unsafe operation with the same approved idempotency key does not repeat its effect.
- **Single-use token semantics** require a reliably shared consumed-token store checked atomically by every verifier and are not proposed.

A `jti` denylist helps only if every relevant verifier reliably consults equivalent current state before authorization. If a future denylist is mandatory, its outage policy must be explicit: fail closed for protected requests when current denylist state cannot be established, or accept a documented revocation window. The initial recommendation avoids a distributed replay store because no current workflow requires single-use assertions; it uses short lifetime and reserves `jti` for audit and emergency targeted revocation if reliable distribution is later approved.

Unsafe domain operations still need their own idempotency design. Neither `jti` nor bearer verification prevents duplicate writes caused by retries.

### 11.4 Outages and clocks

- Parent outage: existing unexpired assertions can be accepted; new gateway requests requiring issuance fail. Modules do not extend expiry.
- JWKS outage: known cached keys follow the approved stale-if-error policy; unknown keys fail closed.
- Module outage: Parent returns a generic upstream-unavailable response and must not retry unsafe operations unless the domain operation is idempotent or carries an approved idempotency key.
- Clock drift: all services use authenticated/reliable time synchronization and the exact Section 7.5 inequalities. Skew never permits `exp - iat > L`, although it extends verifier acceptance to just before `exp + S`.

## 12. Module verification interface

### 12.1 Middleware contract

A common module adapter should conceptually expose:

```js
verifyParentAssertion(options) // Express middleware
getIdentityContext(req)        // private immutable context
getOwnerId(req)                // canonical UUID string or throws
requireParentEntitlement(name) // Parent module-entry authorization
requireModuleCapability(name)  // independently evaluated module-local authorization
```

After successful verification, the private context is conceptually:

```js
Object.freeze({
  provider: 'parent',
  subjectId: '<canonical-lowercase-uuid-v4>'
})
```

It should be stored under a module-private `Symbol` or equivalent non-client-visible request slot, non-enumerable, non-writable, and non-configurable, following Papers' current `server/middleware/identityContext.js:3-14` pattern. Controllers obtain the owner only through `getOwnerId`/the established research accessor. They never parse JWTs or branch on provider.

Verified assertion metadata and Parent entitlements remain separate from the core identity. Module-local roles/capabilities are loaded and evaluated independently:

```js
{
  assertion: Object.freeze({ issuer, audience, issuedAt, expiresAt, tokenId, clientId }),
  parentEntitlements: Object.freeze(['papers:access'])
}
```

Service-only assertions must use a different explicit `typ`, audience/policy profile, and context. They must not call `getOwnerId` or synthesize a human UUID. A future delegated agent assertion must preserve the human subject and separately identify the actor.

### 12.2 Processing order

1. Enforce request/header and token-size bounds.
2. Extract exactly one Bearer credential; reject duplicates or alternate locations.
3. Strictly parse compact JWS and JSON, rejecting duplicates.
4. Validate protected-header profile and choose only a configured JWKS key by `kid`.
5. Verify ES256 signature.
6. Validate issuer, audience, subject, times, token ID, client ID, and claim types.
7. Require the module's Parent ecosystem entitlement; treat unknown entries as no authority.
8. Construct private contexts.
9. Apply independently stored module-local role, capability, operation, and record checks.
10. Execute owner-scoped domain queries.

### 12.3 HTTP failure contract

| Condition | Status | Safe response |
|---|---:|---|
| Missing assertion on protected route | 401 | Generic authentication-required code |
| Malformed, oversized, duplicate, expired, bad signature, wrong issuer/audience/type/algorithm/subject | 401 | Generic invalid-assertion code; no validation detail |
| Unknown `kid` after successful JWKS refresh | 401 | Generic invalid-assertion code |
| JWKS unavailable and no usable cached key for an otherwise unverified token | 503 | Generic identity-verification-unavailable code |
| Authenticated but missing Parent module entitlement | 403 | Generic module-access-denied code |
| Parent-entitled but missing module-local role/capability | 403 | Generic insufficient-permission code |
| Account known suspended/deleted through an approved current-status mechanism | 403 | Generic account-unavailable code |
| Owner-scoped record belongs to another owner or is absent | 404 | Same not-found response to avoid existence disclosure |
| Internal verifier/configuration failure | 500 or startup failure | Generic error; fail closed |

Responses set `Cache-Control: no-store`. Detailed reasons go only to access-controlled structured security logs without the token. Do not reveal whether an issuer, subject, account, key, or record exists.

Authentication answers “who Parent verified and whether this assertion is usable.” Authorization answers “may this identity use this module/operation/record.” Both are required.

## 13. Papers migration implications

The assertion design supplies a canonical UUID string but does not create the legacy mapping required for migration.

### 13.1 Identity context and controllers

- Add a future `parent` resolver that verifies the assertion and produces the same private `{provider, subjectId}` shape with a string subject.
- Change the controller-facing accessor to return the approved string without ObjectId conversion.
- Controllers remain provider-neutral; ownership queries change fields, not authentication branches.
- Passport remains transitional until Parent integration and migration acceptance. There must be no fallback from failed Parent verification to Passport or development identity.

### 13.2 Schemas and indexes

- `UserPaper.userId:ObjectId` becomes required string `ownerId`; unique index becomes `{ownerId:1,paperId:1}`.
- `Category.userId:ObjectId` becomes required string `ownerId`; unique index becomes `{ownerId:1,name:1}`.
- `Reminder.user:ObjectId` becomes required string `ownerId`; scheduling index begins with `ownerId`.
- `Paper` remains shared and owner-independent.
- Runtime dual reads and ObjectId/string fallback are prohibited.

### 13.3 Classification handoffs and rate limiting

- `classificationHandoff.js` must bind the exact UUID without lowercasing, trimming, or 24-hex validation. Existing handoffs expire rather than receiving a dual verifier.
- `externalRateLimit.js` must key on the exact UUID and stop ObjectId conversion/case folding.

### 13.4 User, Passport, and development identity

- Owner fields stop referencing the local User model after migration.
- Passport/User account behavior is retired only after Parent authentication and profile/account dependencies are accounted for.
- Development configuration changes from a stable ObjectId to a stable canonical UUID using the same validator as Parent subjects, while retaining all Phase 2.3 hosted-environment prohibitions. A maintained `HOSTED_MARKER_REGISTRY` defines the reviewed environment signals used to recognize hosted, production, staging, and preview execution. Security/platform owners maintain that inventory under change control. Missing required marker evidence, ambiguous or contradictory detection, unhealthy detection, or any recognized hosted marker causes development identity startup to fail closed. Deterministic unit tests may inject controlled marker fixtures, but they do not prove real hosted enforcement; every maintained platform requires separate nonproduction integration evidence. No hosting-provider list or completed integration evidence is asserted by this specification.

### 13.5 Authoritative mapping gate

Migration requires an owner-approved artifact mapping each legacy User ObjectId (including owner IDs without a User document) to exactly one Parent UUID. Email and Google ID are evidence for a human reconciliation process, never automatic keys.

Migration stops if any legacy owner is unmapped, ambiguous, maps automatically by email, maps many-to-one without an approved merge migration, creates unique-index collisions, produces orphan/mismatched Reminder relationships, or fails source/target and per-owner count checks. Parent assertion implementation alone does not satisfy this gate.

## 14. Threat model and residual risks

| Threat and scenario | Impact | Mitigation | Residual risk |
|---|---|---|---|
| Forged identity header | Attacker submits `X-Owner-Id` or similar | Strip/ignore identity headers; identity only from verified assertion | Gateway/proxy misconfiguration could expose an unreviewed bypass path |
| Direct module access | Public caller bypasses Parent UI/gateway | Private ingress; workload auth; module always verifies JWT | Public endpoints still face DoS and token-replay attempts |
| Stolen assertion | Token copied from memory, proxy, logs, or trace | TLS, no browser exposure, redaction, issued lifetime `L`, bounded skew, audience restriction | Bearer can remain usable until immediately before `exp + S`; total earliest-to-latest acceptance is less than `L + 2S` |
| Replay | Attacker reuses a captured valid bearer assertion | Short issued lifetime, bounded skew, audience restriction, TLS, private ingress, token-safe logs; use a denylist only if every verifier reliably consults it | mTLS does not bind the bearer token; repeated use is allowed until `exp + S`/effective revocation |
| Gateway forges signer request | Gateway submits another UUID, audience, or permissions | Signer authenticates workload, resolves subject from Parent session state, and derives allowed audience/entitlement server-side | A compromised gateway can abuse valid sessions it controls until detected/revoked |
| Gateway workload credential theft | Attacker calls signer as gateway | mTLS/cloud workload identity, least privilege, rotation, audience policy, audit | Stolen workload credential plus session access expands blast radius |
| Parent entitlement confused with module admin | `papers:access` treated as administrative authority | Claim is entry entitlement only; module roles/admin state remain module-owned | Module implementation error can still over-authorize |
| Cross-module substitution | Papers token sent to Notes | Exact single audience and per-module validation | Issuer/audience misconfiguration remains dangerous |
| Wrong audience accepted | Library treats audience loosely or accepts array/generic value | Exact configured string; no generic/multi-audience tokens | Configuration drift requires contract tests |
| Signing-key compromise | Attacker mints valid assertions and may try to forge its own revocation status | KMS/HSM, signer isolation, revocation trust independent of the signing key, durable monotonic local state, initial sync, periodic reconciliation | Exposure lasts until independently authenticated revocation reaches a module or it fails closed at the approved freshness deadline |
| Revocation-control credential compromise | Attacker forges revocations or attempts rollback | Separate trust root/workload identity, least privilege, monotonic versions, durable state, audit, separate rotation and operators | Control-plane compromise can cause denial of service or suppress future trustworthy state until recovered |
| Permanent tombstone removed or `kid` reused | Compromised private key becomes trusted again or collides with a replacement | Lifetime-of-issuer tombstone, issuer-namespace-unique never-reused `kid`, durable preservation across restart/JWKS/reconciliation, no ordinary removal | Exceptional trust reset remains a separately approved high-risk recovery action |
| JWKS compromise | Attacker changes published public keys | HTTPS, issuer/JWKS pinning, protected deployment, audit; consider metadata pinning | Full Parent infrastructure compromise defeats this control |
| JWKS outage | New key cannot be resolved | Last-known-good cache for known non-revoked keys only; unknown kid fails closed; bounded stale mode | Availability loss after stale deadline |
| Emergency event missed | Disconnected module retains compromised cached key | Durable versioned revocation state, reconciliation, freshness deadline, fail closed | No instantaneous guarantee; exposure is bounded only by the approved propagation/freshness SLO |
| Revocation version gap | Module at version 10 receives 12 and misses a revocation in 11 | Mark state incomplete, stop protected traffic, reconcile every missing event or authenticated complete snapshot | Reconciliation outage causes deliberate availability loss |
| Stale snapshot replay or receipt-time refresh | Attacker or outage redelivers a previously complete snapshot and local receipt time makes it appear current | Require complete durable snapshot plus independently authenticated bound timestamp attestation **and** matching authoritative current-version heartbeat/lease; never derive freshness from receipt or restore time | Independent control-plane or trusted-clock failure causes deliberate availability loss |
| Freshness-attestation substitution | Attacker or faulty intermediary pairs a valid recent attestation with a stale, modified, incomplete, differently scoped, or different-namespace snapshot | Cryptographically bind namespace, exact version, completeness scope, exact payload, and validity to one authenticated statement; verify every binding before atomic application | Canonicalization or binding-design errors can cause false acceptance or fail-closed outages |
| Heartbeat/version substitution | A current heartbeat for version or namespace different from local complete state is used to refresh that state | Bind namespace, latest authoritative version, and validity; require exact local version correspondence; reconcile newer or missing state | Control-plane compromise or ambiguous version semantics remains high impact |
| Backup rollback or unsafe restore | Restored version/tombstones predate revocations, or a lower-version snapshot overwrites newer local state | Start fail closed; reconcile independently; reject `N` below the durable local version; persist the union of local and authoritative permanent tombstones | Lost/corrupt local state requires authoritative recovery and may prolong outage |
| Premature acknowledgement | Module acknowledges receipt before durable application, then crashes | Separate receipt from applied/current acknowledgement; acknowledge applied only after atomic durable commit | Storage failure keeps module fail closed |
| Algorithm confusion/`none` | Token changes ES256 to HMAC or none | Hard allowlist ES256; key type/curve checks; reject unknown headers | Vulnerable JOSE library or wrapper misuse remains possible |
| Embedded attacker key | Token supplies `jwk`/`jku` | Prohibit them; keys only from configured JWKS | None if parser and configuration follow contract |
| UUID manipulation | Uppercase, whitespace, alternate UUID, email used as sub | Exact canonical UUIDv4 regex; no normalization | Parent account mapping can still be wrong operationally |
| Suspended-token reuse | Pre-suspension token used | Stop issuance and short expiry; add introspection if immediate revocation required | Token may remain usable until immediately before `exp + S`, not merely for `L` |
| Permission change delay | Old permission claim remains | Short expiry; optional introspection/version feed | Same `exp + S` stale-authorization boundary |
| Clock drift | Valid rejected or expired accepted | Reliable time sync and exact `L`/`S` inequalities | Bad host clock can cause outage or extend real-world acceptance despite syntactically correct checks |
| Client-controlled development identity | Client selects development subject/provider | Server configuration only; private context; no fallback | Local operator can intentionally configure any development UUID |
| Hosted development misconfiguration | Development mode activated in deployment | Explicit mode + exact local/test env + comprehensive hosted-marker rejection + startup failure | Unknown hosting markers require ongoing maintenance; deployment policy should also prohibit mode |
| Logs leak tokens | Proxy/APM/error dump records Authorization | Default redaction, tests, restricted logs, incident monitoring | Third-party agents need independent verification |
| Parent gateway compromise | Gateway obtains assertions for users or alters requests | Least privilege, workload identity, issuance policy, audit, secure deployment | Gateway compromise is a major trust-boundary compromise |
| Module verification bypass | Route registered before verifier or alternate handler skips it | Central protected router, fail-closed startup, route-order/negative tests | Future routes can regress without architectural tests |
| Client uses another user's UUID | UUID placed in body/query | Controllers ignore it; owner always from private context | Domain bugs that omit owner filters remain possible |

## 15. Failure behavior and operational requirements

- Verification configuration is mandatory at startup: issuer, audience, JWKS URL/pinned keys, algorithm, size/lifetime/skew policy, and environment identity mode. Missing or contradictory configuration prevents protected routes from starting.
- Health endpoints disclose no identity configuration, key IDs beyond operational necessity, tokens, or account state.
- Modules measure counts of missing/invalid/expired/wrong-audience/unknown-kid assertions using bounded labels; never label metrics by raw token, subject, or unbounded `kid`.
- Alerts cover signature failures, audience failures, unknown-kid refresh storms, JWKS staleness, clock drift, token issuance anomalies, and emergency key events.
- Signer audit and alerts cover workload-authentication failures, forbidden audience requests, unresolved/arbitrary subjects, entitlement escalation attempts, abnormal per-session issuance, and gateway compromise indicators.
- Modules complete initial and post-restore independent revocation-state synchronization before accepting protected traffic; permanently persist compromised-key tombstones and the highest complete monotonic version; preserve the union of local and authoritative tombstones; reject a snapshot version below durable local state; detect any version gap; expose completeness/freshness health; derive freshness only from independently authenticated attestation rather than receipt/restore time; verify that timestamp evidence binds the exact namespace, version, completeness scope, payload, and time; require heartbeat/lease namespace and latest-version correspondence with locally complete state; apply snapshot and evidence as one atomic durable transition; distinguish receipt from durable applied/current acknowledgement; reject substitution/rollback/replay/`kid` reuse; and stop protected traffic whenever state is incomplete, ambiguously bound, or exceeds the approved freshness bound.
- Parent and modules maintain compatible contract-test vectors: valid token, each invalid header/claim type, wrong environment, wrong audience/issuer, expired/future, duplicate members, oversized token, unknown/revoked key, and canonical/noncanonical UUIDs.
- Rate limits apply before expensive repeated JWKS refresh and signature abuse, but must not create a client-controlled anonymous path into protected logic.
- No unsafe request is automatically retried across the gateway without an approved idempotency design.
- `jti` is not used as an idempotency key and is not described as replay prevention. Any future denylist has an explicit consistency and outage policy.

## 16. Deployment and environment separation

- Production, staging, test, and local environments use distinct issuer values and disjoint signing keys.
- Production modules configure only the production issuer/JWKS and reject every other environment.
- Development mode does not accept Parent production tokens and Parent mode never falls back to development.
- Local assertion contract tests use committed public fixtures only if private fixture keys are explicitly test-only and cannot be mistaken for deployable secrets; production key generation is outside the repository and deployment build.
- Secrets and private keys are injected by the deployment secret/workload system, not `.env.example` or source.
- Module network policy permits only the Parent gateway/workloads that require access. Operational endpoints are separately authenticated/restricted.
- CORS is not a trust boundary. The current broad `cors()` configuration does not prevent nonbrowser or forged requests and must not be relied upon for identity security.

## 17. Alternatives and trade-offs

### Alternative A — Parent gateway/BFF with module-specific JWT assertions

**Recommended.** Keeps Parent sessions and tokens away from modules, avoids exposing assertions to browsers, supports independent databases/deployments, and allows local verification during short Parent outages. Costs include gateway availability, key/JWKS operations, and a bounded revocation delay.

### Alternative B — Direct browser access with Parent-issued module tokens

Modules independently verify the same audience-specific JWT, but the browser obtains and stores/presents it. This reduces proxying through Parent and may suit future mobile/public API clients. It increases XSS/token-storage/replay exposure and requires a complete OAuth authorization-code with PKCE and public-client design. It is deferred and should not reuse the gateway assertion issuance path casually.

### Alternative C — Opaque token plus online introspection

Modules send the bearer token to an authenticated Parent introspection endpoint and use only an active response intended for that module. It improves immediate revocation/account-state control and conceals token claims, but couples every request to Parent availability and adds caching, credentials, latency, and privacy-sensitive responses. Select this if the owner decides that the proposed offline-verification bounds and event-dependent residual exposure are unacceptable.

### Alternative D — PASETO v4.public

PASETO removes in-token algorithm agility and offers a strong fixed cryptographic suite. It would still require custom issuer, audience, permissions, key discovery, rotation, and resource-server error profiles. JWT's IETF access-token profile, JWKS ecosystem, and multi-language interoperability make strict JWT/JWS the more proportionate choice here.

## 18. Open decisions requiring owner approval

**Status authority:** this section preserves the original R5 decision prompts and is not the current response ledger. Explicit outcomes, conditions, and deferrals are recorded in `parent-identity-assertion-owner-decisions.md`; the Phase 2.4E reconciliations in this interface apply the five documentation selections within scope. Any remaining `OPEN` label below identifies unresolved operational wording or historical prompt context, not an absence of the recorded Phase 2.4C-B response.

1. **OPEN — OWNER DECISION REQUIRED:** approve gateway/BFF as the initial browser-to-module topology.
2. **OPEN — OWNER DECISION REQUIRED:** approve JWT/JWS rather than PASETO or opaque introspection.
3. **OPEN — OWNER DECISION REQUIRED:** approve ES256 and confirm production P-256 KMS/HSM support.
4. **OPEN — OWNER DECISION REQUIRED:** define exact production/staging issuer URIs and JWKS URLs.
5. **OPEN — OWNER DECISION REQUIRED:** approve audience registry (`papers-api`, `links-api`, `books-api`, `notes-api`).
6. **OPEN — OWNER DECISION REQUIRED:** approve gateway workload-authentication technology, signer authorization policy, signed `client_id`, and the narrow Parent entitlement vocabulary/claim name.
7. **OPEN — OWNER DECISION REQUIRED:** approve proposed 300-second maximum lifetime and 30-second clock skew.
8. **OPEN — OWNER DECISION REQUIRED:** decide whether the proposed offline-verification bounds—less than `L + S` from `iat` to final acceptance, less than `L + 2S` across earliest-to-latest acceptance, and event-dependent suspension/theft exposure—are acceptable or online introspection is mandatory.
9. **OPEN — OWNER DECISION REQUIRED:** approve required UUIDv4 `jti`, acknowledge that it is not single-use, and define any future reliably consulted denylist plus outage behavior.
10. **OPEN — OWNER DECISION REQUIRED:** approve 8 KiB token cap and claim collection bounds.
11. **OPEN — OWNER DECISION REQUIRED:** select the signing-key service and operational owners.
12. **OPEN — OWNER DECISION REQUIRED:** approve JWKS 15-minute refresh, rotation overlap calculation, and 24-hour stale-if-error proposal.
13. **APPROVED WITH OPERATIONAL DETAILS OPEN:** emergency revocation uses independent trust, durable permanent tombstones and monotonic state, fail-closed gaps/reconciliation, complete durable snapshot, mandatory timestamp attestation **and** matching heartbeat/lease, RFC 8785 JCS and SHA-256 with envelope-only digest, anti-rollback, durable-before-current acknowledgement, and fail-closed behavior. Exact trust/control technology, schema/set normalization, digest and envelope encoding/authentication profile, clock/freshness/SLO values, transport, persistence, and runbooks remain open.
14. **OPEN — OWNER DECISION REQUIRED:** approve private ingress plus ordinary mTLS/equivalent workload identity and explicitly accept its lack of bearer-token binding, or require certificate-bound proof-of-possession.
15. **OPEN — OWNER DECISION REQUIRED:** decide whether module APIs may ever be directly public.
16. **OPEN — OWNER DECISION REQUIRED:** define Parent account suspension/deletion propagation and retention acknowledgements.
17. **OPEN — OWNER DECISION REQUIRED:** define the authoritative legacy ObjectId-to-Parent-UUID mapping authority and artifact protection.
18. **OPEN — OWNER DECISION REQUIRED:** approve the development variable name and UUID contract, conceptually `DEVELOPMENT_OWNER_ID`.
19. **OPEN — OWNER DECISION REQUIRED:** decide when OAuth token exchange/delegated agent assertions become necessary.
20. **OPEN — OWNER DECISION REQUIRED:** approve the exact Section 7.5 inequalities; accept less than `L + S` from `iat` to final possible acceptance and less than `L + 2S` across the total earliest-to-latest verifier acceptance interval—respectively less than 330 and 360 seconds for proposed `L = 300` and `S = 30`; and recognize that actual post-event exposure depends on event timing while issued token lifetime remains capped at `L`.
21. **OPEN — OWNER DECISION REQUIRED:** approve that Parent entitlement grants module entry only and module administrator/operation roles remain module-owned.

## 19. Recommended next phase and acceptance criteria

The next phase should be **Parent Assertion Contract Approval and Security Test-Vector Design**, not implementation or Papers migration.

Acceptance criteria:

1. Every open owner decision above is approved, revised, or explicitly deferred with a safe default.
2. Issuer, audience, Parent entitlement, module-local authorization boundary, lifetime inequalities, the less-than-`L + S` `iat`-to-final-acceptance bound, the less-than-`L + 2S` total acceptance bound, event-dependent exposure terminology, skew, size, and error contracts are frozen and versioned.
3. Gateway workload authentication, signer subject/audience/entitlement authorization, assertion-key custody, issuer-namespace-unique non-reused `kid` policy, JWKS publication, normal outage/rotation, independently trusted emergency revocation, permanent compromised-key tombstones, initial and post-restore complete synchronization, gap detection, authoritative reconciliation, authenticated freshness evidence distinct from receipt/restore time, cryptographic binding of timestamp evidence to exact namespace/version/completeness/payload/time, heartbeat/lease latest-version binding and local-state correspondence, restore anti-rollback and tombstone-union rules, atomic snapshot-and-attestation application before acknowledgement, freshness fail-closed behavior, and reconciliation runbooks are approved.
4. Threat-model residual risks—especially gateway compromise, ordinary-bearer replay, event-dependent residual exposure, snapshot replay, freshness-attestation or heartbeat substitution, canonicalization ambiguity, and restore rollback—are explicitly accepted or addressed.
5. Language-neutral positive and negative assertion fixtures are specified without creating production keys.
6. Parent, Papers, Links, Books, and Notes can run the same conformance suite against a mock verifier/issuer design.
7. The legacy mapping authority and migration stop conditions are approved before any later Papers owner-field implementation proceeds.
8. Direct browser/mobile token flows remain out of scope unless separately designed.

Only after these criteria should a separately authorized implementation phase select a maintained JOSE library, build the Parent issuer/JWKS and module verifier, add contract tests, and then prepare the offline Papers owner migration.

## 20. Standards references

- [RFC 7515 — JSON Web Signature](https://www.rfc-editor.org/rfc/rfc7515.html): compact JWS and protected-header/signature foundation.
- [RFC 7517 — JSON Web Key](https://www.rfc-editor.org/rfc/rfc7517.html): JWKS and `kid` key-selection representation.
- [RFC 7519 — JSON Web Token](https://www.rfc-editor.org/rfc/rfc7519.html): registered claims and NumericDate semantics.
- [RFC 6750 — Bearer Token Usage](https://www.rfc-editor.org/rfc/rfc6750.html): TLS, bearer transport, leakage, and replay considerations.
- [RFC 7662 — Token Introspection](https://www.rfc-editor.org/rfc/rfc7662.html): online active-state alternative and its caching trade-off.
- [RFC 8693 — OAuth 2.0 Token Exchange](https://www.rfc-editor.org/rfc/rfc8693.html): deferred resource-specific/delegated token exchange.
- [RFC 8725 — JWT Best Current Practices](https://www.rfc-editor.org/rfc/rfc8725.html): algorithm verification, issuer/audience validation, explicit typing, and cross-JWT confusion defenses.
- [RFC 9068 — JWT Profile for OAuth 2.0 Access Tokens](https://www.rfc-editor.org/rfc/rfc9068.html): `at+jwt`, asymmetric signing, and resource-server validation model used as the basis for this stricter internal profile.
- [PASETO specification](https://github.com/paseto-standard/paseto-spec): evaluated alternative with fixed version/purpose cryptography.

These references inform the proposed protocol. They do not imply that CogniShelf currently implements an OAuth authorization server or that the proposal has been approved.

## 21. Revision history

- **2026-11-23 — Phase 2.4B-R1 security review:** clarified signer workload authentication and independent authorization; separated Parent module entitlement from module-local authorization; corrected mTLS and `jti` replay semantics; separated normal JWKS outage behavior from authenticated emergency key revocation with durable local state; specified exact `iat`/`exp`/`nbf` inequalities and boundary examples; and expanded threat, operational, approval, and acceptance criteria. No implementation decision was approved by this revision.
- **2026-11-23 — Phase 2.4B-R2 security review:** corrected the total verifier acceptance bound from less than `L + S` to less than `L + 2S` (less than 360 seconds for proposed `L = 300`, `S = 30`) without changing the validation inequalities; required emergency revocation trust independent of the assertion-signing key; and added initial synchronization, monotonic durable state, freshness fail-closed behavior, and separate revocation-control governance. No implementation decision was approved by this revision.
- **2026-11-23 — Phase 2.4B-R3 security review:** made compromised/permanently retired signing-key revocation and `kid` non-reuse permanent for the issuer trust namespace; prohibited ordinary tombstone cleanup; defined gap detection, contiguous-event or authenticated complete-snapshot reconciliation, startup/completeness fail-closed behavior, and durable application before applied/current acknowledgement. Exceptional trust reset remains undesigned and requires separate approval. No implementation decision was approved by this revision.
- **2026-11-23 — Phase 2.4B-R4 security review:** required independently authenticated snapshot-freshness evidence distinct from receipt or restoration time; defined first-start and backup-restore fail-closed reconciliation, version anti-rollback, and permanent-tombstone union rules; and separated the less-than-`L + S` `iat`-to-final-acceptance bound from the less-than-`L + 2S` earliest-to-latest bound while making post-event exposure explicitly event-dependent. Exact mechanisms and numeric policies remain owner decisions. No implementation decision was approved by this revision.
- **2026-11-23 — Phase 2.4B-R5 security review:** required timestamp-based freshness evidence to cryptographically bind the issuer namespace, exact snapshot version, completeness scope, exact payload, and validity period; required heartbeat/lease evidence to bind the namespace and explicitly attested latest authoritative version; prohibited snapshot/attestation and heartbeat/version substitution; and required bound evidence and state to be verified and durably applied as one logical transition before applied/current acknowledgement. Canonicalization, digest, authentication, timing, transport, and persistence choices remain owner decisions. No implementation decision was approved by this revision.
- **2026-11-23 — Phase 2.4E authoritative reconciliation:** aligned the interface with the recorded owner decisions by making timestamp attestation, heartbeat/lease, and complete durable snapshot state conjunctive; froze explicit permission-claim validation and the inclusive 24-hour JWKS equality convention with negative-age fail-closed rules; selected the non-self-referential RFC 8785 JCS/SHA-256 digest-in-attestation representation; and documented hosted-marker registry governance. Operational thresholds, complete schema/envelope encoding, infrastructure selections, and integration evidence remain open. This reconciliation does not authorize implementation.
