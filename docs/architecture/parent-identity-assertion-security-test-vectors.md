# CogniShelf Parent Identity Assertion Security Conformance Vectors

## 1. Status and scope

| Field | Value |
|---|---|
| Phase | 2.4C-C vectors reconciled under Phase 2.4E |
| Status | Design-only conformance specification; pending independent review, not executable fixtures |
| Protocol source | `parent-identity-assertion-interface.md`, Phase 2.4B-R5 plus Phase 2.4E authoritative reconciliation |
| Decision source | `parent-identity-assertion-owner-decisions.md`, Phase 2.4C-B |
| Intended consumers | Parent, Papers, Links, Books, Notes, independent reviewers |

This document specifies language-neutral scenarios and outcomes. It contains no executable tests, fixtures, private keys, credentials, production endpoints, or implementation authorization. The Phase 2.4C-B owner record supersedes historical recommendations where it selected a concrete option.

## 2. Conventions and deterministic baselines

Every row is one test vector. Columns satisfy the required vector fields:

- **ID**: unique identifier.
- **Pol.**: `P` positive or `N` negative.
- **Refs**: source section and/or owner decision.
- **Objective / preconditions**, **input/scenario**, and **execution** define the test.
- **Expected** is mandatory unless explicitly parameterized.
- **Invariant** and **severity** state security impact.
- **Parameter** identifies unresolved operational dependencies; `None` means fully determined.

Severity is the consequence of violating the invariant, not the expected HTTP status: **Critical** may permit account takeover or compromised-key trust; **High** may bypass authentication/authorization or materially extend acceptance; **Medium** primarily weakens hardening, auditability, or bounded availability.

### 2.1 Assertion baseline `A0`

Unless a vector overrides a field, `A0` is a compact JWS whose protected header is exactly `{"alg":"ES256","kid":"k-active-1","typ":"at+jwt"}` and whose payload contains:

- `iss = ISS_PROD` (configured production HTTPS issuer placeholder);
- `sub = 4f17f8a8-81e9-4e5a-8fe1-9e9958627aed` (canonical lowercase UUIDv4);
- `aud = papers-api`;
- integer `iat = 1_795_363_200`, `exp = 1_795_363_500`;
- `jti = d07c556f-b46a-4f74-926f-4a79166e63db`;
- `client_id = CLIENT_ID_EXPECTED` (configured placeholder for the expected gateway workload);
- `permissions = ["papers:access"]`.

`A0` is correctly signed by the private counterpart of configured public key `k-active-1`. No actual key material is defined. Unless overridden, verifier time is `now = 1_795_363_300`, the JWKS and independent revocation state are authenticated, complete, fresh, and durable, and Papers authorizes the requested owner-scoped operation.

### 2.2 Revocation baseline `R0`

The issuer trust namespace is `NS_PROD`; durable local version is `10`; permanent tombstones are the set `{k-compromised-a}`; revocation-control authentication uses an independent approved trust domain. A valid `snapshotPayload` declares itself complete through version `N` and carries the full permanent-tombstone set through `N`. It does not contain `payloadDigest`. After `SET_NORMALIZATION`, RFC 8785 JCS serializes the payload and SHA-256 is calculated over those canonical bytes. `payloadDigest` exists only in the independently authenticated `ATTESTATION_ENVELOPE`, which binds it to namespace, exact `N`, completeness scope, authoritative generation time, and validity information. Matching valid timestamp attestation and heartbeat/lease plus complete durable snapshot state are all required. Exact schema, set rules, digest encoding, and envelope encoding/authentication profile remain parameters.

### 2.3 Unresolved parameters

| Symbol | Unresolved owner/operational value |
|---|---|
| `ISS_PROD`, `ISS_STAGE`, `JWKS_PROD`, `JWKS_STAGE` | Exact configured HTTPS endpoints |
| `WORKLOAD_AUTH` | Selected cryptographic gateway/control-plane workload technology |
| `CLIENT_ID_EXPECTED`, `WORKLOAD_ID_EXPECTED` | Configured expected assertion client ID and authenticated connection workload identity; no production value is invented |
| `HOSTED_MARKER_REGISTRY` | Reviewed, maintained inventory of hosted/production/staging/preview environment signals; no provider list or evidence is invented |
| `RF_MAX_AGE` | Maximum authenticated revocation-freshness age |
| `RC_SKEW` | Revocation-control attestation clock tolerance; distinct from JWT `S=30` |
| `CLOCK_HEALTH_LIMIT` | Clock-health failure threshold |
| `HEARTBEAT_VALIDITY` | Authenticated heartbeat/lease validity |
| `PROPAGATION_SLO` | Revocation propagation/freshness SLO including approved allowances |
| `SNAPSHOT_SCHEMA` | Exact snapshot fields and types |
| `SET_NORMALIZATION` | Deterministic semantic ordering/deduplication rules before JCS |
| `ATTESTATION_ENVELOPE` | Independently authenticated exact-state statement format |
| `CONTROL_TRANSPORT`, `DURABLE_STORE` | Selected transport and atomic durable persistence technology |
| `LIFECYCLE_SLO`, `RETENTION_POLICY` | Account-event timing and module retention policy |

JWT assertion values are fixed: `L=300` seconds and `S=30` seconds. They must never be replaced by `RF_MAX_AGE`, `RC_SKEW`, or another revocation parameter.

## 3. Test vectors

### A. Assertion protected-header and signature validation

| ID | Pol. | Refs | Objective / preconditions | Input or scenario | Execution conditions | Expected result | Security invariant | Severity | Parameter |
|---|---|---|---|---|---|---|---|---|---|
| JWT-HDR-001 | P | R5 §7.1–7.3; D2,D3 | Accept approved profile; `A0` | Exact `A0` header/signature | Verify size, structure, header, configured key, signature | Authentication continues to claims | Only strict ES256 profile accepted | High | Production P-256 support condition |
| JWT-HDR-002 | N | R5 §7.2 | Require `typ` | Omit `typ`, then use `JWT`, `application/at+jwt`, or `AT+JWT` as separate subcases | Process each independently | Reject each before authorization | Cross-JWT substitution prevented | High | None |
| JWT-HDR-003 | N | R5 §7.2, §9.2 | Require valid `kid` | Missing, empty, >64 chars, invalid character, or unknown `kid` | Execute normal unknown-key policy once | Reject; unknown may trigger one rate-limited refresh only | No guessed/default key | Critical | None |
| JWT-HDR-004 | N | R5 §7.1 | Reject unsecured token | `alg=none`, empty signature | Parse under strict allowlist | Reject before claims trust | Signature mandatory | Critical | None |
| JWT-HDR-005 | N | R5 §7.1 | Stop algorithm substitution | Replace with HS256 and sign using public-key bytes as HMAC secret | Verify with strict profile | Reject; never reinterpret EC public key as HMAC secret | Algorithm confusion prevented | Critical | None |
| JWT-HDR-006 | N | R5 §7.1 | Reject other asymmetric algorithms | `alg=RS256` or `EdDSA` with otherwise valid claims | Process each independently | Reject even if library supports it | One approved algorithm | High | None |
| JWT-HDR-007 | N | R5 §7.2–7.3 | Reject ambiguous JSON | Duplicate `alg`, `kid`, `typ`, `sub`, or `aud` members; malformed UTF-8/JSON | Decode without last-member-wins behavior | Reject entire assertion | Unique unambiguous members | Critical | None |
| JWT-HDR-008 | N | R5 §7.1 | Reject invalid signature | Valid serialization but signature from unrelated key | Verify against selected JWK | Reject; no owner context | Authentic issuer proof | Critical | None |
| JWT-HDR-009 | N | R5 §7.1 | Detect tampering | Flip one bit in protected header or payload without resigning | Verify signature over received signing input | Reject | Signed content integrity | Critical | None |
| JWT-HDR-010 | P | R5 §7.1; D10 | Accept exact size boundary | Encoded bearer is exactly 8,192 bytes excluding `Bearer ` and otherwise valid | Apply byte cap before decode | Size check passes; normal verification continues | Deterministic cap | Medium | None |
| JWT-HDR-011 | N | R5 §7.1; D10 | Reject oversized token early | Encoded bearer is 8,193 bytes | Measure before JSON/base64/signature/JWKS work | Reject without expensive processing or refresh | Resource-abuse bound | High | None |
| JWT-HDR-012 | N | R5 §7.2 | Prohibit token-controlled keys | Add `jku`, `x5u`, `jwk`, or `x5c` separately | Validate exact protected-header member set | Reject; perform no network fetch | Key source fixed by configuration | Critical | None |
| JWT-HDR-013 | N | R5 §7.2 | Reject unknown protected header | Add `foo:"bar"` or `crit` | Validate exact member set | Reject | Profile cannot be extended by attacker | High | None |
| JWT-HDR-014 | P | R5 §7.3 | Unknown payload claim is non-authoritative | Add signed `admin:true` and `role:"owner"` | Verify assertion, then evaluate known claims/module policy | Authentication may succeed; added claims grant nothing | Unknown claims never authorize | Critical | None |
| JWT-HDR-015 | N | R5 §7.1 | Reject compressed token content | JWS/token declares or carries compressed payload content | Validate strict compact uncompressed profile before claims trust | Reject | Compression is prohibited | High | None |
| JWT-HDR-016 | N | R5 §7.1 | Reject detached payload | Compact JWS omits payload segment content and supplies payload out of band | Validate exactly three populated compact segments | Reject; never attach external payload | Signed input cannot be substituted | Critical | None |
| JWT-HDR-017 | N | R5 §7.1–7.2 | Reject unencoded payload | Protected header includes `b64=false` with unencoded JWS payload | Validate prohibited `b64`/`crit` and compact profile | Reject | Only base64url compact JWS accepted | Critical | None |
| JWT-HDR-018 | N | R5 §7.2 | Reject unprotected header | JWS supplies any unprotected header member, even if protected header is otherwise valid | Validate serialization/profile | Reject | All accepted metadata is integrity protected | Critical | None |

### B. Issuer and environment validation

| ID | Pol. | Refs | Objective / preconditions | Input or scenario | Execution conditions | Expected result | Invariant | Severity | Parameter |
|---|---|---|---|---|---|---|---|---|---|
| JWT-ISS-001 | P | R5 §7.3, §16; D4 | Exact configured issuer | `iss=ISS_PROD`, production key, production verifier | Compare byte-for-byte | Continue | Issuer pinned | Critical | `ISS_PROD` |
| JWT-ISS-002 | N | R5 §7.3 | Reject mismatch | `iss=ISS_STAGE` at production | Exact comparison | Reject | Environment isolation | Critical | `ISS_*` |
| JWT-ISS-003 | N | R5 §7.3 | Reject normalization | Configured `https://id.example`; token uses trailing slash (and inverse subcase) | No URL normalization | Reject | Exact issuer identity | High | Actual issuer placeholder |
| JWT-ISS-004 | N | R5 §16 | Reject production at staging | Production issuer/key at staging | Staging trusts only staging configuration | Reject | Disjoint environments | Critical | Endpoints/keys |
| JWT-ISS-005 | N | R5 §16 | Reject staging at production | Staging issuer/key at production | Production trusts only production configuration | Reject | Disjoint environments | Critical | Endpoints/keys |
| JWT-ISS-006 | N | R5 §9.1, §16 | Reject local/test material hosted | Local/test issuer or key at production, staging, or preview | Hosted trust set excludes it | Reject and alert configuration fault | Nonproduction trust excluded | Critical | Hosted markers |
| JWT-ISS-007 | P | R5 §16 | Prove separation | Same canonical subject receives separately signed prod and stage assertions | Present each only to matching verifier | Each accepted only in matching environment | No cross-environment trust | High | Endpoints/keys |
| JWT-ISS-008 | N | R5 §9.2 | No token discovery | Token contains plausible attacker HTTPS `jku` | Observe outbound requests | Reject and make zero requests to token URL | Configuration-only key discovery | Critical | None |

### C. Subject and identity validation

| ID | Pol. | Refs | Objective / preconditions | Input or scenario | Execution conditions | Expected result | Invariant | Severity | Parameter |
|---|---|---|---|---|---|---|---|---|---|
| JWT-SUB-001 | P | R5 §7.3; D21 | Accept canonical UUIDv4 | `sub=4f17f8a8-81e9-4e5a-8fe1-9e9958627aed` | Exact regex/version/variant validation | Construct immutable owner context with exact string | Stable canonical identity | Critical | None |
| JWT-SUB-002 | P | R5 §7.3 | Validate version/variant edges | Canonical UUIDs with version nibble `4` and variant nibble each of `8`,`9`,`a`,`b` | Validate each | Accept each if otherwise valid | Correct UUIDv4 domain | High | None |
| JWT-SUB-003 | N | R5 §7.3 | Reject uppercase | Uppercase any hex letter | No lowercasing | Reject | No alias normalization | High | None |
| JWT-SUB-004 | N | R5 §7.3 | Reject noncanonical forms | Braces, `urn:uuid:`, missing hyphens, leading/trailing whitespace | Process each unchanged | Reject each | One identity representation | High | None |
| JWT-SUB-005 | N | R5 §7.3 | Reject wrong UUID version | Validly shaped UUIDv1 and UUIDv7 | Check version nibble | Reject | Subject type fixed | High | None |
| JWT-SUB-006 | N | R5 §7.3, §13 | Reject legacy identifier | 24-hex MongoDB ObjectId | Validate before owner context | Reject | No runtime dual identity | Critical | None |
| JWT-SUB-007 | N | R5 §7.3 | Reject provider identifiers | Email or Google provider ID as `sub` | Validate exact UUID contract | Reject | Provider-neutral permanent subject | Critical | None |
| JWT-SUB-008 | N | R5 §7.3 | Require nonempty subject | Missing `sub`, `null`, or empty string | Process each independently | Reject | Authenticated owner required | Critical | None |
| AUTH-OWNER-001 | N | R5 §4, §12; D21 | Ignore client owner authority | Valid `A0`; body/query/header supplies different `ownerId` | Construct identity only from verified `sub` | Supplied value ignored or request rejected; never changes owner context | No IDOR via client identity | Critical | None |
| AUTH-OWNER-002 | P | R5 §4, §8 | Preserve identity across modules | Parent issues separate Papers and Links assertions with same `sub` and exact audiences | Verify independently | Both contexts carry identical exact subject; tokens are not interchangeable | Stable ecosystem identity, isolated audience | High | None |
| AUTH-OWNER-003 | N | R5 §12 | Prevent mutable context | Downstream code attempts to replace verified subject | Use private immutable context contract | Mutation fails/has no authorization effect | Verified identity cannot be overwritten | Critical | None |

### D. Audience and entitlement validation

| ID | Pol. | Refs | Objective / preconditions | Input or scenario | Execution conditions | Expected result | Invariant | Severity | Parameter |
|---|---|---|---|---|---|---|---|---|---|
| JWT-AUD-001 | P | R5 §8; D5 | Accept registered audience | Test `papers-api`, `links-api`, `books-api`, `notes-api` against matching verifier separately | Exact string comparison | Each accepted only by matching module | Resource isolation | Critical | None |
| JWT-AUD-002 | N | R5 §8 | Reject cross-module substitution | Papers token at Links (repeat all unequal pairs) | Verify destination audience | Reject | No cross-module token reuse | Critical | None |
| JWT-AUD-003 | N | R5 §8 | Reject unknown/generic | `aud=unknown-api` then `aud=cognishelf-api` | Exact registry validation | Reject each | No broad audience | Critical | None |
| JWT-AUD-004 | N | R5 §7.3 | Require audience | Missing, empty, or `null` `aud` | Validate type/presence | Reject | Intended resource required | Critical | None |
| JWT-AUD-005 | N | R5 §8 | Reject multi-audience | `aud=["papers-api","links-api"]` | Reject array despite containing expected value | Reject | Exactly one module | Critical | None |
| JWT-AUD-006 | N | R5 §7.4 | Block client-selected audience | Gateway request asks signer for unauthorized `notes-api` | Signer maps authenticated workload policy | Refuse issuance; no assertion | Audience derived by server policy | Critical | `WORKLOAD_AUTH` |
| JWT-PERM-001 | P | R5 §7.3; D21 | Accept entry entitlement | Papers assertion contains unique `papers:access` | Verify claim then module policy | Module entry permitted; operation still independently authorized | Entry only | High | None |
| JWT-PERM-002 | N | R5 §7.3 | Require non-empty claim and matching entitlement | `permissions=[]`, or a non-empty well-formed array containing only `links:access` at Papers | Validate whole claim, then exact destination entitlement | Empty array rejects the assertion; wrong-module-only array authenticates no Papers entry and is denied | Required claim and exact Parent entry entitlement | Critical | None |
| JWT-PERM-003 | N | R5 §7.3; D10 | Reject duplicate permissions | `["papers:access","papers:access"]` | Validate uniqueness | Reject assertion | Canonical bounded entitlements | High | None |
| JWT-PERM-004 | P | R5 §7.3 | Unknown permission grants nothing | `["papers:access","future:unknown"]` within bounds | Evaluate only recognized entry entitlement | Entry from `papers:access`; unknown value has no effect | Unknown values non-authoritative | High | None |
| JWT-PERM-005 | P | R5 §7.3; D10 | Accept exact collection boundary | `permissions` contains `papers:access` plus 31 unique well-formed ASCII entries `p01` through `p31` | Validate type, uniqueness, count, per-entry syntax/length | Claim passes structural bounds; unknown entries grant nothing beyond `papers:access` | Maximum is inclusive and unknown values non-authoritative | High | None |
| JWT-PERM-006 | N | R5 §7.3; D10 | Reject excess collection size | 33 unique well-formed ASCII entries including `papers:access` | Count before authorization | Reject entire assertion | Permission collection bounded | High | None |
| JWT-PERM-007 | P | R5 §7.3; D10 | Accept exact entry-length boundary | One otherwise permitted unknown ASCII permission is exactly 64 characters; matching module entitlement also present | Validate every entry | Structural validation passes; 64-char unknown grants nothing | Entry maximum inclusive | Medium | None |
| JWT-PERM-008 | N | R5 §7.3; D10 | Reject oversized entry | One permission is 65 ASCII characters | Validate before entitlement evaluation | Reject entire assertion | Entry size bounded | High | None |
| JWT-PERM-009 | N | R5 §7.3; D10 | Reject non-ASCII entry | Claim includes `papers:access` and a permission containing a non-ASCII code point | Validate every entry | Reject entire assertion; do not ignore malformed entry | ASCII-only vocabulary | High | None |
| JWT-PERM-010 | N | R5 §7.3 | Require permissions claim | Omit `permissions` | Validate required claims | Reject assertion before module entry | Entry entitlement must be explicit | Critical | None |
| JWT-PERM-011 | N | R5 §7.3 | Reject wrong claim type | `permissions` is string, object, number, `null`, or nested array as separate cases | Validate exact array-of-strings type | Reject each | Typed authorization input | Critical | None |
| JWT-PERM-012 | N | R5 §7.3 | Reject empty entry | Array contains `""` with or without valid `papers:access` | Validate every member | Reject entire assertion | Malformed entries are not ignored | High | None |
| JWT-PERM-013 | N | R5 §7.3 | Reject mixed valid/malformed claim | Valid `papers:access` plus any malformed entry from JWT-PERM-008,009,011,012 | Validate complete collection before entitlement use | Reject entire assertion; valid member cannot mask malformed member | Whole-claim validity required | Critical | None |
| AUTH-ROLE-001 | N | R5 §7.3; D21 | Parent cannot mint admin | Add `papers:admin`, `admin`, or unknown admin claim; module role absent | Run module authorization | Deny admin operation | Module owns administration | Critical | None |
| AUTH-ROLE-002 | P | R5 §7.3; D21 | Module role remains authoritative | Valid entry entitlement plus module-owned approved role | Verify both layers | Permit role-gated operation | Layered authorization | High | None |
| AUTH-ROLE-003 | N | R5 §7.3; D21 | Enforce record ownership | Valid entry token for owner A requests owner B record | Query/authorize by verified owner A | Deny/not found; no B data | Record-level isolation | Critical | None |

### E. Gateway signer authorization

| ID | Pol. | Refs | Objective / preconditions | Input or scenario | Execution conditions | Expected result | Invariant | Severity | Parameter |
|---|---|---|---|---|---|---|---|---|---|
| GW-SIGN-001 | P | R5 §7.4; D6 | Issue for authenticated registered gateway | Valid workload, current Parent session, active account, Papers entitlement | Signer resolves server-side state | Issue narrow Papers assertion; audit metadata only | Authorized issuance | Critical | `WORKLOAD_AUTH` |
| GW-SIGN-002 | N | R5 §7.4 | Reject bad workload | Missing/invalid cryptographic workload proof | Authenticate before request data | No assertion | Only registered service may mint | Critical | `WORKLOAD_AUTH` |
| GW-SIGN-003 | N | R5 §7.4 | Reject unregistered workload | Valid platform identity absent from signer policy | Map identity to registry | No assertion | Least privilege | Critical | `WORKLOAD_AUTH` |
| GW-SIGN-004 | N | R5 §7.4 | Ignore arbitrary subject | Gateway supplies victim UUID while session belongs to A | Resolve subject from Parent session/account | Token, if issued, uses A; victim request rejected/ignored | Gateway cannot choose subject | Critical | None |
| GW-SIGN-005 | N | R5 §7.4 | Reject arbitrary audience/permissions | Caller requests unauthorized audience or `papers:admin` | Apply server-side workload/entitlement policy | No broadened assertion | Signer bounds claims | Critical | None |
| GW-SIGN-006 | N | R5 §7.4, §11 | Stop inactive lifecycle issuance | Account inactive, suspended, deleted, unlinked without valid method, or entitlement removed | Revalidate immediately before signing | No new assertion for each case | Parent account state enforced | Critical | `LIFECYCLE_SLO` only for propagation, not issuance |
| GW-SIGN-007 | P | R5 §7.3–7.4 | Derive `client_id` | Caller supplies false `client_id`; authenticated workload maps to gateway ID | Ignore caller value | Signed claim equals mapped workload ID | Workload identity bound | High | `WORKLOAD_AUTH` |
| GW-SIGN-008 | N | R5 §10.2 | Strip untrusted identity headers | Browser sends Authorization and `X-Owner-Id`/`X-User-*` | Parent strips before upstream construction; module ignores any residual | Identity remains assertion-derived only | Proxy headers cannot impersonate | Critical | None |
| GW-SIGN-009 | P | R5 §10.3 | Token-safe audit | Successful and refused issuance | Capture logs/traces/errors | Record bounded metadata (`jti`, subject, audience, outcome) but no token/cookie/key | Secret-safe observability | High | Logging platform |
| GW-SIGN-010 | N | R5 §10.3 | Detect leakage | Force validation and upstream errors | Inspect all log/trace/error sinks | Test fails if compact token, Authorization, cookie, private material, or claim dump appears | Bearer secrecy | Critical | Logging platform |
| JWT-CLIENT-001 | P | R5 §7.3, §10.2; D6 | Require both assertion and connection workload identity | Assertion has `client_id=CLIENT_ID_EXPECTED`; authenticated connection identity equals `WORKLOAD_ID_EXPECTED` and configured mapping links the two | Module verifies connection workload and exact signed `client_id` | Continue to remaining verification | Assertion client and transport workload agree | Critical | `CLIENT_ID_EXPECTED`,`WORKLOAD_ID_EXPECTED`,`WORKLOAD_AUTH` |
| JWT-CLIENT-002 | N | R5 §7.3 | Require `client_id` | Omit `client_id` from otherwise valid assertion | Module validates required claims | Reject | Gateway identity claim mandatory | Critical | `CLIENT_ID_EXPECTED` |
| JWT-CLIENT-003 | N | R5 §7.3 | Reject wrong signed client | Signed `client_id` differs byte-for-byte from `CLIENT_ID_EXPECTED` | Compare configured expected value | Reject | Only authorized gateway assertion accepted | Critical | `CLIENT_ID_EXPECTED` |
| JWT-CLIENT-004 | N | R5 §7.3, §10.2 | Reject unexpected connection workload | Valid signature and expected `client_id`, but authenticated connection workload is not `WORKLOAD_ID_EXPECTED` | Verify workload before domain routing | Reject | Valid token alone does not bypass workload boundary | Critical | `WORKLOAD_ID_EXPECTED`,`WORKLOAD_AUTH` |
| JWT-CLIENT-005 | N | R5 §7.3, §10.2 | Reject assertion/connection mismatch | Signed `client_id` maps to gateway A while authenticated connection is gateway B | Compare configured mapping | Reject and audit mismatch | Claim is bound operationally to authenticated caller | Critical | Client/workload mapping |

### F. Temporal validation

Use integer seconds. “Immediately before” means the greatest representable verifier instant below the strict boundary; implementations restricted to integer `now` use `exp+S-1`.

| ID | Pol. | Refs | Objective / preconditions | Input or scenario | Execution conditions | Expected result | Invariant | Severity | Parameter |
|---|---|---|---|---|---|---|---|---|---|
| JWT-TIME-001 | P | R5 §7.5; D7,D20 | Accept maximum lifetime | `iat=t`, `exp=t+300`, `now=t` | Apply all inequalities | Accept time checks | `exp-iat <= L` | High | None |
| JWT-TIME-002 | N | R5 §7.5 | Reject excessive lifetime | `exp=iat+301` | Check lifetime before authorization | Reject | Issued lifetime capped | High | None |
| JWT-TIME-003 | N | R5 §7.5 | Require increasing time | `exp=iat`, then `exp<iat` | Process separately | Reject both | Positive lifetime | High | None |
| JWT-TIME-004 | P | R5 §7.5 | Accept future-iat boundary | `iat=now+30`; valid `exp` | Evaluate `iat <= now+S` | Accept boundary | Exact inclusive skew | High | None |
| JWT-TIME-005 | N | R5 §7.5 | Reject beyond future boundary | `iat=now+31` | Same clock | Reject | No excessive pre-issuance acceptance | High | None |
| JWT-TIME-006 | P | R5 §7.5 | Accept just before expiry boundary | `now=exp+29` for integer clock (or `<exp+30`) | Apply `now < exp+S` | Accept time check | Strict upper boundary | High | None |
| JWT-TIME-007 | N | R5 §7.5 | Reject at expiry boundary | `now=exp+30` | Apply strict inequality | Reject | No acceptance at boundary | High | None |
| JWT-TIME-008 | N | R5 §7.5 | Reject after boundary | `now=exp+31` | Apply time check | Reject | Expired token denied | High | None |
| JWT-TIME-009 | P | R5 §7.5 | Accept `nbf` skew boundary | `nbf=now+30`, `nbf<=exp` | Apply `now+S >= nbf` | Accept | Exact inclusive not-before skew | High | None |
| JWT-TIME-010 | N | R5 §7.5 | Reject future `nbf` | `nbf=now+31` | Apply skew | Reject | No premature use | High | None |
| JWT-TIME-011 | N | R5 §7.5 | Reject inconsistent `nbf` | `nbf=exp+1` | Validate relationship | Reject | Valid temporal ordering | High | None |
| JWT-TIME-012 | N | R5 §7.3, §7.5 | Require timestamps | Omit `iat` or `exp` separately | Validate presence | Reject each | Bounded assertion mandatory | High | None |
| JWT-TIME-013 | N | R5 §7.3 | Reject noninteger NumericDate | String, fraction, NaN/infinity representation, object, or array for a time claim | Process each | Reject | Unambiguous arithmetic | High | None |
| JWT-TIME-014 | N | R5 §7.3 | Reject malformed/unsafe time | Negative, out-of-supported-range, or arithmetic-overflow value | Validate safely before arithmetic | Reject, no crash/wrap | Safe time processing | High | Supported integer range must be documented |
| JWT-TIME-015 | N | R5 §7.5, §11.4 | Fail on unhealthy clock | Clock monitor exceeds `CLOCK_HEALTH_LIMIT` | Attempt protected request with otherwise valid `A0` | Protected route fails closed and alerts | Time trust prerequisite | Critical | `CLOCK_HEALTH_LIMIT` |

### G. `jti` and replay behavior

| ID | Pol. | Refs | Objective / preconditions | Input or scenario | Execution conditions | Expected result | Invariant | Severity | Parameter |
|---|---|---|---|---|---|---|---|---|---|
| JWT-JTI-001 | P | R5 §7.3, §11.3; D9 | Accept canonical `jti` | `A0` UUIDv4 `jti` | Validate exact form | Continue; audit may correlate by `jti` | Unique correlation ID | Medium | None |
| JWT-JTI-002 | N | R5 §7.3 | Require valid `jti` | Missing, empty, uppercase, wrong UUID version, malformed | Process each separately | Reject each | Assertion identity required | High | None |
| JWT-JTI-003 | N | R5 §7.3 | Reject duplicate JSON member | Two `jti` members | Parse without last-wins | Reject | Unambiguous token ID | High | None |
| JWT-JTI-004 | P | R5 §11.3; D9 | Confirm replay semantics | Present same valid assertion twice before expiry | No denylist; both requests otherwise authorized | Both may authenticate; domain authorization runs each time | `jti` is not single-use | Medium | None |
| JWT-JTI-005 | P | R5 §11.3 | Confirm concurrent reuse | Submit same valid assertion concurrently | No atomic consumed-token store | Both may authenticate | No false replay-prevention claim | Medium | None |
| JWT-JTI-006 | N | R5 §11.3 | Do not use as idempotency key | Repeat unsafe operation with same `jti`, no approved domain idempotency key | Observe domain operation contract | Conformance fails if system claims deduplication solely from `jti`; normal domain safeguards apply | Auth token ID is not operation key | High | None |
| JWT-JTI-007 | N | D9 | Preserve denylist deferral | Configure/test assumes mandatory initial denylist | Inspect conformance configuration | Mark unsupported/out of approved initial scope; must not fail valid token solely for absent denylist | No invented architecture | Medium | Future denylist explicitly deferred |

### H. JWKS caching and key rotation

| ID | Pol. | Refs | Objective / preconditions | Input or scenario | Execution conditions | Expected result | Invariant | Severity | Parameter |
|---|---|---|---|---|---|---|---|---|---|
| JWKS-001 | P | R5 §9.2–9.4; D12 | Verify known active key | Authenticated cached JWK matches `k-active-1` and constraints | Verify `A0` | Accept signature | Known trusted key only | Critical | `JWKS_PROD` |
| JWKS-002 | N | R5 §9.3–9.4 | Unknown-key behavior | Token has unknown `kid` | Permit one rate-limited immediate configured-JWKS refresh | Reject if still unknown | No key guessing | Critical | `JWKS_PROD` |
| JWKS-003 | N | R5 §9.3 | Suppress refresh storm | Many requests with distinct unknown `kid` values | Exercise limiter | No per-request unbounded fetch; all unresolved tokens rejected | DoS resistance | High | Rate-limit policy operational |
| JWKS-004 | N | R5 §9.2 | Reject malformed JWKS | Duplicate `kid`, private `d`, wrong `kty`/curve/use/alg, or invalid JSON | Process each response independently | Do not replace last-known-good; affected token rejected | Authenticated constrained keys | Critical | None |
| JWKS-005 | P | R5 §9.4; D12 | Use last-known-good in outage | JWKS fetch fails; known nonrevoked key cache age `<24h` | Token otherwise valid | May accept; alert stale mode | Bounded availability | High | Exact age below fixed 24h |
| JWKS-006 | P | R5 §9.4; D12 | Accept exact maximum boundary | Validated calculated cache age is exactly 24 hours; timestamp is not future; clock healthy; known nonrevoked `kid` | Apply inclusive stale-if-error boundary | Cached key may be used at equality; the next representable instant is beyond the maximum and must fail closed | Deterministic inclusive maximum without extension | High | Clock representation must preserve exact comparison |
| JWKS-007 | N | R5 §9.4 | Reject beyond stale maximum | Cache age `>24h` | Fetch unavailable | Stop protected assertion acceptance | Bounded stale mode | Critical | None |
| JWKS-008 | P | R5 §9.3 | Honor safe rotation overlap | New key published before use; old retained through required lifetime/skew/propagation window | Verify tokens from each during overlap | Both known nonrevoked keys accepted as applicable | Rotation continuity | High | Propagation duration unresolved |
| JWKS-009 | N | R5 §9.3 | Detect early old-key removal | Old public key removed while valid old assertion may remain | Present valid old token | Token cannot be verified; availability failure is detected; rotation plan fails conformance | No silent unverifiable overlap | High | Propagation duration unresolved |
| JWKS-010 | N | R5 §9.5 | Revocation overrides cache | Cached/JWKS key is valid but `kid` has permanent tombstone | Verify token | Reject without restoring trust | Emergency state dominates JWKS | Critical | None |
| JWKS-011 | N | R5 §9.3, §9.5.1 | Prohibit `kid` reuse | JWKS publishes new public key under permanently retired `kid` | Reconcile JWKS with tombstones | Reject key and tokens; alert | Identifier never resurrected | Critical | None |
| JWKS-012 | P | R5 §9.5.1 | Public-key removal preserves tombstone | Remove compromised key from JWKS, refresh/restart | Inspect durable revocation state | Tombstone remains; later reappearance rejected | Revocation is permanent | Critical | `DURABLE_STORE` |
| JWKS-013 | P | R5 §9.3; D12 | Enforce maximum refresh interval | Healthy cached JWKS reaches 15 minutes since required refresh reference point | Advance controlled clock and observe scheduler/request path | Refresh is initiated no later than the approved 15-minute maximum | Verification keys are not left unrefreshed beyond policy | High | Scheduler/reference-point implementation must be documented |
| JWKS-014 | P | R5 §9.3; D12 | Honor shorter safe cache header | Authenticated JWKS response supplies a safe cache lifetime shorter than 15 minutes | Advance to that lifetime | Refresh according to the shorter header | Server may shorten safe refresh lifetime | Medium | Exact safe-header parsing policy |
| JWKS-015 | P | R5 §9.3; D12 | Cap excessive cache header | JWKS response advertises cache lifetime greater than 15 minutes | Compute next refresh | Cap next refresh at no later than 15 minutes | Server cannot extend approved maximum | High | Exact safe-header parsing policy |
| JWKS-016 | N | R5 §9.3–9.4; D12 | Bound failed refresh and invalid-age behavior | Refresh fails with age below, exactly at, and above 24 hours; repeat with future successful-fetch timestamp, negative calculated age, arithmetic failure, unhealthy clock, and unknown `kid` | Preserve original successful-fetch timestamp and validate age/clock before cache use | Known nonrevoked key may be used below or exactly at 24h only; above/negative/future/invalid/unhealthy cases fail closed; unknown key rejects after one allowed rate-limited refresh; failed refresh never resets age | Refresh/clock anomalies never extend stale trust | Critical | Clock-health threshold remains operational |

### I. Independent revocation trust

| ID | Pol. | Refs | Objective / preconditions | Input or scenario | Execution conditions | Expected result | Invariant | Severity | Parameter |
|---|---|---|---|---|---|---|---|---|---|
| REV-TRUST-001 | P | R5 §9.5; D13.1,D13.2 | Accept independent authority | Valid event from configured independent revocation identity for `NS_PROD` | Authenticate before state transition | Continue to sequencing/persistence | Separate trustworthy control | Critical | Selected trust mechanism |
| REV-TRUST-002 | N | R5 §9.5 | Assertion key cannot revoke | Event/command signed only by assertion-signing key | Validate revocation trust domain | Reject; no state change/ack | Compromised signer cannot control revocation | Critical | None |
| REV-TRUST-003 | N | D13.2 | Reject invalid control authentication | Bad signature or workload proof | Authenticate event/snapshot/heartbeat independently | Reject; fail closed if current state cannot remain proven | Control authenticity | Critical | Selected mechanism |
| REV-TRUST-004 | N | R5 §9.5.2 | Reject namespace mismatch | Valid control message for `NS_STAGE` sent to `NS_PROD` module | Compare bound namespace | Reject | Namespace isolation | Critical | Namespace values |
| REV-TRUST-005 | N | D13.1,D13.2 | Reject unauthorized workload | Cryptographically valid but unregistered control identity | Apply authorization policy | Reject | Least-privilege control plane | Critical | Workload registry |
| REV-TRUST-006 | N | R5 §9.5.2 | Reject replay/rollback | Previously applied authenticated event resent | Compare event ID/version/durable state | No rollback or freshness extension; duplicate handling only | Monotonic state | Critical | None |
| REV-TRUST-007 | N | D13.2 | Detect tampered event/snapshot | Modify authenticated bytes/fields | Verify independent authentication and binding | Reject; no state change | State integrity | Critical | Envelope |
| REV-TRUST-008 | N | D13.2 | Reject unauthorized reconciliation command | Caller requests state reset/clear without independent authorization | Enforce control policy | Reject; tombstones/version unchanged | No attacker reset | Critical | Control technology |
| REV-TRUST-009 | N | D13.1 | Reject trust-root substitution | Deployment/runtime input points to attacker root without approved configuration authority | Start or reload protected service | Fail closed and alert; do not accept attacker control state | Pinned independent trust | Critical | Configuration governance |

### J. Event sequencing and monotonic state

Start with durable local version `10` unless stated otherwise.

| ID | Pol. | Refs | Objective / preconditions | Input or scenario | Execution conditions | Expected result | Invariant | Severity | Parameter |
|---|---|---|---|---|---|---|---|---|---|
| REV-EVENT-001 | P | R5 §9.5.2; D13.5 | Apply next event | Authenticated version `11` | Validate, atomically persist, then acknowledge | Durable version 11; event effect applied | Contiguous monotonic advance | Critical | `DURABLE_STORE` |
| REV-EVENT-002 | P | R5 §9.5.2 | Idempotent duplicate | After durable 11, receive same authenticated 11 | Compare durable event/state | No rollback/duplicate effect; receipt may be reported | Duplicate safe | High | Event ID semantics |
| REV-EVENT-003 | N | R5 §9.5.2 | Reject older event | Local 10 receives version 9 | Compare version | No state transition or freshness extension | Anti-rollback | Critical | None |
| REV-EVENT-004 | P | R5 §9.5.2 | Apply 12 after 11 | Durable 11, then authenticated 12 | Apply sequentially | Durable version 12 | Contiguous sequence | Critical | None |
| REV-EVENT-005 | N | R5 §9.5.2; D13.15 | Detect gap | Local 10 receives 12 | Detect `12>10+1` before apply | Mark incomplete; stop protected traffic; reconcile | Missing revocation assumed | Critical | None |
| REV-EVENT-006 | N | D13.5 | Out-of-order stream | Local 10 receives 12 then 11 | Gap closes traffic; authenticate/apply 11 and then account for 12 under reconciliation rules | Do not call current until complete/durable through 12 | Completeness proven | Critical | Reconciliation protocol |
| REV-EVENT-007 | N | D13.11,D13.13 | Concurrent versions | Versions 11 and 12 processed concurrently | Serialize/atomically compare expected version | Final state exactly 12 with both effects; otherwise fail closed/reconcile | No lost event | Critical | Persistence technology |
| REV-EVENT-008 | N | D13.13 | Crash before persistence | Validate 11, crash before atomic commit | Restart from durable 10 | No applied/current acknowledgement; reconcile 11 | Ack follows durability | Critical | `DURABLE_STORE` |
| REV-EVENT-009 | P | D13.13 | Crash after commit before ack | Commit 11, crash before response | Restart reads durable 11 | State remains 11; may safely report current after revalidation; no duplicate loss | Durable truth precedes ack | High | `DURABLE_STORE` |
| REV-EVENT-010 | P | D13.5 | Recover from gap | Incomplete at 10 after observing 12; obtain authenticated events 11 and 12 or valid complete snapshot 12 | Apply atomically under rules | Mark complete/current only after durable reconciliation; reopen if fresh | Safe recovery | Critical | Reconciliation mode |
| REV-EVENT-011 | N | D13.3,D13.12 | Reject version rollback | Durable 12 receives event/snapshot 10 or 11 | Compare before transition | Reject; remain at 12 or fail closed if authority inconsistency | Monotonic state | Critical | None |

### K. Snapshot completeness and cryptographic binding

| ID | Pol. | Refs | Objective / preconditions | Input or scenario | Execution conditions | Expected result | Invariant | Severity | Parameter |
|---|---|---|---|---|---|---|---|---|---|
| REV-SNAPSHOT-001 | P | R5 §9.5.2; D13.6–13.9 | Accept exact complete snapshot | Valid `snapshotPayload` for `NS_PROD,N=12` with complete set/scope and no digest field; envelope carries SHA-256 digest of normalized JCS payload and valid bound attestation | Verify schema/semantics, normalize, JCS serialize, recompute digest, then verify envelope binding | Eligible for atomic application; current/fresh still requires matching heartbeat/lease and durable commit | Exact non-self-referential authoritative state | Critical | Schema, normalization, digest encoding, envelope, freshness parameters |
| REV-SNAPSHOT-002 | P | D13.8 | JCS key-order equivalence | Two JSON inputs differ only in object member order but have identical values | Parse with duplicate rejection; canonicalize RFC 8785 | Identical canonical bytes/digest | Serialization-independent binding | High | `SNAPSHOT_SCHEMA` |
| REV-SNAPSHOT-003 | N | D13.8 | Reject duplicate members | Snapshot payload JSON repeats namespace/version/completeness/tombstone/generation member | Parse before canonicalization | Reject; do not canonicalize last-wins | Unambiguous payload | Critical | None |
| REV-SNAPSHOT-004 | N | D13.8 | Reject malformed representation | Invalid JSON, invalid Unicode/number for schema, or non-JCS-compatible representation | Validate parser/schema | Reject | Deterministic canonical input | Critical | `SNAPSHOT_SCHEMA` |
| REV-SNAPSHOT-005 | N | D13.6 | Require fields | Omit namespace, `N`, tombstone set, completeness declaration, or scope separately | Validate exact schema | Reject each | Completeness is explicit | Critical | `SNAPSHOT_SCHEMA` |
| REV-SNAPSHOT-006 | N | D13.6 | Detect incomplete set | Claims complete through 12 but omits authoritative tombstone introduced by 11 | Compare authoritative fixture/known history | Reject; state incomplete | No missed compromised key | Critical | Fixture authority |
| REV-SNAPSHOT-007 | N | D13.6,D13.9 | Reject namespace/version mismatch | Bound statement says `NS_PROD,N=12`; snapshot has other namespace or `N=11` | Compare every bound field | Reject | Attestation matches exact state | Critical | None |
| REV-SNAPSHOT-008 | N | D13.8,D13.9 | Detect modified payload | Modify tombstone, scope, version, namespace, or authoritative generation time while retaining the envelope's old `payloadDigest`/attestation | Renormalize, JCS serialize, and hash payload | Recomputed digest differs from envelope; reject | Payload integrity | Critical | None |
| REV-SNAPSHOT-009 | N | D13.8 | Reject wrong envelope digest | Correct normalized canonical payload paired with an envelope containing a different SHA-256 `payloadDigest` | Recompute payload digest and compare to authenticated envelope field | Reject | Exact SHA-256 binding | Critical | Digest encoding must be frozen |
| REV-SNAPSHOT-010 | N | D13.9 | Prevent snapshot substitution | Valid recent envelope/attestation for snapshot payload A paired with different payload B | Verify namespace/version/scope/envelope digest/generation time/validity as one statement | Reject B | No mix-and-match freshness | Critical | Envelope encoding/authentication profile |
| REV-SNAPSHOT-011 | P | D13.8 | Normalize set deterministically | Same tombstone set supplied in two permitted input orders | Apply `SET_NORMALIZATION`, then JCS | Same canonical semantic snapshot/digest | Set order not accidental identity | High | `SET_NORMALIZATION` |
| REV-SNAPSHOT-012 | N | D13.8 | Define handling of duplicate set entries | Tombstone list contains same `kid` twice | Apply schema/semantic rules before JCS | **Blocked/parameterized:** final expected handling must follow the separately owner-approved `SNAPSHOT_SCHEMA` and `SET_NORMALIZATION` contract. This vector does not establish rejection, silent deduplication, sorting, transformation, or any other normalization policy | Unambiguous set semantics | High | `SET_NORMALIZATION` unresolved |
| REV-SNAPSHOT-013 | P | D13.3,D13.12 | Preserve local tombstone union | Snapshot includes all locally known tombstones plus new authoritative tombstone | Verify and persist union | All retained, new added | Permanent revocation monotonic | Critical | None |
| REV-SNAPSHOT-014 | N | D13.3,D13.12 | Reject omission of local tombstone | Validly authenticated snapshot omits `k-compromised-a` known locally | Compare local durable set | Reject; never remove tombstone | No revocation resurrection | Critical | None |

### L. Timestamp attestation and heartbeat/lease

| ID | Pol. | Refs | Objective / preconditions | Input or scenario | Execution conditions | Expected result | Invariant | Severity | Parameter |
|---|---|---|---|---|---|---|---|---|---|
| REV-FRESH-001 | P | R5 §9.5.2; D13.7,D13.9 | Validate timestamp-attestation component | Valid namespace/version/scope/digest and authenticated time within limits | Verify independent auth, binding, trusted clock | Timestamp component is valid but does **not** independently establish current/fresh state; matching valid heartbeat/lease and durable snapshot application are still required | Both approved freshness mechanisms are mandatory | Critical | `RF_MAX_AGE`,`RC_SKEW`, envelope |
| REV-FRESH-002 | N | D13.9 | Reject bound-field mismatch | Wrong namespace, version, scope, or digest in attestation as separate cases | Compare exact fields | Reject each; fail closed if no usable state | No substitution | Critical | None |
| REV-FRESH-003 | N | D13.7,D13.10 | Reject expired/stale evidence | Attested age exceeds `RF_MAX_AGE`/validity | Evaluate authenticated time, not receipt | Reject; protected traffic stopped | Bounded freshness | Critical | `RF_MAX_AGE`,`RC_SKEW` |
| REV-FRESH-004 | N | D13.10 | Reject implausible future time | Attestation generation time exceeds allowed `RC_SKEW` | Trusted clock comparison | Reject and alert | No future freshness extension | Critical | `RC_SKEW` |
| REV-FRESH-005 | N | D13.7 | Old replay cannot refresh | Replay previously valid attestation after validity | Observe receipt timestamp | Reject; freshness remains based on authenticated time | Receipt is non-authoritative | Critical | `RF_MAX_AGE` |
| REV-HB-001 | P | D13.7 | Validate heartbeat/lease component | Authenticated heartbeat binds `NS_PROD`, latest `N=12`, valid interval; local complete durable snapshot state is 12 and has a valid bound timestamp attestation | Verify heartbeat and exact correspondence | Heartbeat component is valid but current/fresh state exists only when the matching timestamp attestation and durable complete snapshot also remain valid | Heartbeat supplements, never replaces, snapshot attestation/state | Critical | `HEARTBEAT_VALIDITY`,`RC_SKEW` |
| REV-HB-002 | N | D13.7 | Reject older heartbeat | Local/authority version 12; heartbeat says latest 11 | Compare versions | Reject; no freshness extension | No version rollback | Critical | None |
| REV-HB-003 | N | D13.7 | Reject wrong namespace | Valid heartbeat for `NS_STAGE` | Compare namespace | Reject | Namespace isolation | Critical | None |
| REV-HB-004 | N | D13.7 | Require durable corresponding state | Heartbeat says latest 12; local complete durable state is 10 or incomplete | Evaluate before freshness | Mark unusable/reconcile; do not reopen | Heartbeat cannot replace state | Critical | None |
| REV-HB-005 | N | D13.7 | Receipt time cannot refresh | Deliver old heartbeat now | Compare authenticated validity only | Reject after validity | No delivery-based freshness | Critical | `HEARTBEAT_VALIDITY` |
| REV-HB-006 | N | D13.7 | Reject heartbeat replay | Replay same old heartbeat/event ID | Validate validity/version/replay semantics | No extension beyond original validity | Bounded lease | Critical | Envelope replay fields |
| REV-HB-007 | N | D13.7 | Stop overextended lease | Local attempts to treat heartbeat valid past authenticated end | Advance trusted time past end | State becomes stale; traffic stops | Lease expiry enforced | Critical | `HEARTBEAT_VALIDITY` |
| REV-HB-008 | N | D13.7 | Reconcile disagreement | Snapshot/local state 12; authenticated heartbeat states latest 13 | Compare | Stop/mark incomplete and reconcile 13; do not refresh 12 | Latest version authoritative | Critical | Reconciliation transport |
| REV-FRESH-006 | N | D13.9 | Authentication alone insufficient | Recent valid signature over time only, no exact snapshot binding | Validate required statement fields | Reject | Freshness bound to state | Critical | `ATTESTATION_ENVELOPE` |
| REV-FRESH-007 | P | D13.7,D13.9,D13.11 | Establish combined freshness | Complete snapshot `NS_PROD,N=12` is durably applied; timestamp attestation and heartbeat/lease are independently authenticated, valid, and both bind `NS_PROD,N=12` | Verify snapshot completeness/binding, timestamp validity, heartbeat latest-version assertion, and durable commit | Mark state current/fresh only after every check and durable application; protected traffic may open | Both consistent mechanisms plus durable state are required | Critical | `RF_MAX_AGE`,`RC_SKEW`,`HEARTBEAT_VALIDITY`, envelope/store |
| REV-FRESH-008 | N | D13.7 | Reject missing heartbeat | Durable complete snapshot and valid bound timestamp attestation exist, but no valid heartbeat/lease exists | Evaluate combined freshness gate | Do not mark current/fresh; protected traffic remains stopped | Timestamp alone is insufficient | Critical | Heartbeat availability/validity |
| REV-FRESH-009 | N | D13.7 | Reject missing/invalid timestamp attestation | Valid heartbeat says latest `NS_PROD,N=12`, but snapshot timestamp attestation is absent, invalid, stale, or unbound | Evaluate combined freshness gate | Do not mark current/fresh; protected traffic remains stopped | Heartbeat alone is insufficient | Critical | `RF_MAX_AGE`,`RC_SKEW` |
| REV-FRESH-010 | N | D13.7,D13.9 | Reject cross-namespace mechanism pairing | Durable snapshot/timestamp bind `NS_PROD,N=12`; heartbeat binds `NS_STAGE,N=12` (and inverse subcase) | Compare all namespace bindings | Reject pairing; state unusable/fail closed | Both mechanisms bind the same namespace | Critical | None |
| REV-FRESH-011 | N | D13.7,D13.9 | Reject cross-version mechanism pairing | Durable snapshot/timestamp bind `NS_PROD,N=12`; heartbeat claims latest `NS_PROD,N=11` or `N=13` | Compare exact versions | Reject current/fresh status; older heartbeat is invalid, newer heartbeat stops traffic and triggers reconciliation | Both mechanisms bind exact same latest authoritative version | Critical | Reconciliation transport |

### M. Startup, restoration, and anti-rollback

| ID | Pol. | Refs | Objective / preconditions | Input or scenario | Execution conditions | Expected result | Invariant | Severity | Parameter |
|---|---|---|---|---|---|---|---|---|---|
| REV-RESTORE-001 | N | R5 §9.5.2; D13.4 | First start has no state | Empty durable store | Start protected service | Protected traffic disabled until synchronized/committed | No unproven startup trust | Critical | Control plane/store |
| REV-RESTORE-002 | P | D13.4,D13.7 | First start with synchronized combined state | Obtain complete authoritative snapshot plus valid bound timestamp attestation and matching authoritative heartbeat/lease for the same namespace/version | Verify all bindings/validities, atomically persist snapshot state/evidence, then enable | Protected traffic may open only after both mechanisms and durable complete state succeed | Complete fresh startup requires combined freshness proof | Critical | All open freshness/schema/store parameters must be instantiated |
| REV-RESTORE-003 | N | D13.4,D13.10 | Reject stale startup state | Complete durable state but freshness expired | Start service | Keep protected traffic closed; reconcile | Completeness alone insufficient | Critical | `RF_MAX_AGE` |
| REV-RESTORE-004 | P | D13.7,D13.12 | Restore older local version safely | Backup local 8; authority complete snapshot 12 with valid timestamp attestation and matching heartbeat/lease | Start closed; reconcile missing state and verify both freshness mechanisms | Persist complete 12/tombstone union and bound evidence, then reopen only while both mechanisms remain valid | Forward-only restore with combined freshness | Critical | Reconciliation/freshness technology |
| REV-RESTORE-005 | N | D13.12 | Detect authoritative rollback | Restored durable local 12; offered authoritative snapshot 10 | Compare before application | Reject snapshot; remain fail closed pending reconciliation | No state rollback | Critical | None |
| REV-RESTORE-006 | N | D13.12 | Newer local than authority is not auto-trusted | Restored local 12; control plane claims latest 10 | Treat inconsistency as security failure | Do not open traffic solely from local state | Independent reconciliation required | Critical | Recovery protocol |
| REV-RESTORE-007 | N | D13.3,D13.12 | Restore missing tombstone | Backup omits locally/authoritatively known compromised `kid` | Reconcile union before open | Tombstone restored from authority/local durable evidence; otherwise closed | Permanent revocation survives backup | Critical | Authoritative history availability |
| REV-RESTORE-008 | P | D13.12 | Preserve union | Backup set `{a}`, authority set `{a,b}` | Reconcile/commit | Durable set `{a,b}` | Union monotonic | Critical | None |
| REV-RESTORE-009 | N | D13.7,D13.12 | Restore cannot refresh | Restore old snapshot/attestation at current time | Compare authenticated time, not restore time | Remains stale; traffic closed | No timestamp laundering | Critical | `RF_MAX_AGE` |
| REV-RESTORE-010 | N | D13.11–13.13 | Crash during restoration | Crash before atomic reconciled commit | Restart | Resume from last durable state; remain closed; no applied ack | Atomic recovery | Critical | `DURABLE_STORE` |
| REV-RESTORE-011 | N | D13.4,D13.15 | Reconciliation unavailable | Control plane cannot prove complete/fresh state | Attempt startup/restore | Protected traffic remains stopped | Fail closed on uncertainty | Critical | Availability SLO |
| REV-RESTORE-012 | N | D13.4 | Block early requests | Send protected request while synchronization is in progress | Route gate checks security state | Reject/unavailable without domain processing | No pre-sync access | Critical | None |
| REV-RESTORE-013 | N | D13.4,D13.7 | Require both mechanisms at startup and restore | First startup or restored module has complete durable snapshot but lacks either valid timestamp attestation or matching valid heartbeat/lease | Evaluate gate before opening protected routes | Remain fail closed and reconcile; recent startup/restore time has no effect | Startup/restoration cannot weaken combined freshness | Critical | Freshness/heartbeat parameters |

### N. Atomic persistence and acknowledgement

| ID | Pol. | Refs | Objective / preconditions | Input or scenario | Execution conditions | Expected result | Invariant | Severity | Parameter |
|---|---|---|---|---|---|---|---|---|---|
| REV-ACK-001 | P | D13.11,D13.13 | Successful atomic commit | Valid bound complete fresh transition to 12 | Commit version, union, completeness, evidence atomically | Applied/current acknowledgement allowed after commit | Ack means durable current state | Critical | `DURABLE_STORE` |
| REV-ACK-002 | N | D13.11 | Partial persistence failure | Store version succeeds but tombstone/evidence write fails (or inverse) | Inject transaction failure | No visible partial current state; no applied ack; fail closed | Atomicity | Critical | Store technology |
| REV-ACK-003 | N | D13.13 | Crash before commit | Crash after validation before durable commit | Restart/inspect peer acknowledgements | No applied/current ack; old durable state used and reconciled | Durability precedes ack | Critical | None |
| REV-ACK-004 | P | D13.13 | Crash after commit | Crash after atomic commit before ack delivery | Restart | Committed state retained; safe ack may be reconstructed after validation | Durable source of truth | High | Store/protocol |
| REV-ACK-005 | P | D13.13 | Distinguish transport receipt | Message delivered but not yet validated/applied | Sender requests receipt | Only transport receipt may be emitted, explicitly not current | Delivery is not application | Critical | Ack protocol |
| REV-ACK-006 | N | D13.13 | Prevent premature applied ack | Implementation emits current before commit | Observe ordering | Test fails; module remains nonconformant | Ack cannot lie | Critical | None |
| REV-ACK-007 | N | D13.13–13.15 | Reject ack for stale/incomplete state | Evidence stale or snapshot incomplete | Attempt applied/current response | No current ack; traffic closed | Current means complete and fresh | Critical | Freshness parameters |
| REV-ACK-008 | N | D13.9,D13.13 | Reject ack after binding failure | Digest/namespace/version mismatch | Attempt transition | Reject, no applied ack | Exact binding required | Critical | None |
| REV-ACK-009 | P | D13.3,D13.11 | Tombstone durability | Commit valid snapshot after restart cycle | Reload state | All prior unioned tombstones remain before ack/open | Permanent state durable | Critical | `DURABLE_STORE` |

### O. Account lifecycle and module authorization

| ID | Pol. | Refs | Objective / preconditions | Input or scenario | Execution conditions | Expected result | Invariant | Severity | Parameter |
|---|---|---|---|---|---|---|---|---|---|
| LIFE-001 | N | R5 §11.1; D16 | Stop new issuance on lifecycle change | Suspend, delete, unlink required provider, or remove entitlement separately | Request new module assertion | Parent refuses issuance in each applicable case | Current account state controls issuance | Critical | None |
| LIFE-002 | P | R5 §11.1; D8 | Model residual exposure accurately | Assertion issued before suspension remains within `exp+S` and no stronger token revocation exists | Present before strict expiry boundary | May authenticate; module policy/lifecycle feed may still deny; do not claim instant invalidation | Event-dependent bounded exposure | High | `LIFECYCLE_SLO` |
| LIFE-003 | N | D16 | Enforce authenticated lifecycle propagation | Forged/unauthenticated suspension event | Validate event authority | Reject event; do not mutate account-domain state | Lifecycle authenticity | Critical | Lifecycle transport |
| LIFE-004 | P | D16 | Acknowledge lifecycle application | Valid event durably applied under approved module policy | Commit then acknowledge | Ack only after durable application | Observable propagation | High | Ack protocol/timing |
| LIFE-005 | P | D16,D21 | Preserve module retention ownership | Valid deletion event with `RETENTION_POLICY` | Apply policy without Parent inventing domain deletion | Module follows approved retention and reports outcome | Domain ownership | High | `RETENTION_POLICY` |
| LIFE-006 | N | D21 | Parent cannot assign admin | Valid entry token includes admin-like claim; module role absent | Authorize admin operation | Deny | Module-owned roles | Critical | None |
| AUTH-PAPER-001 | P | R5 §13; D21 | Owner-scoped Papers access | Verified owner A requests A's UserPaper/Category/Reminder | Query with ownerId=A | Permit if domain policy allows | Record ownership | Critical | None |
| AUTH-PAPER-002 | N | D21 | Block supplied-owner substitution | Owner A request supplies owner B in path/body/query/header | Ignore/reject supplied authority; query A only | No B access or mutation | No IDOR | Critical | None |
| AUTH-PAPER-003 | N | D21 | Block cross-user direct ID | Owner A knows B record ID | Load with owner constraint/authorize result | Deny/not found | Record isolation | Critical | None |
| AUTH-PAPER-004 | N | R5 §7.3 | Missing entry entitlement | Valid authentication but no `papers:access` | Evaluate Parent entry gate before domain operation | Deny (source specifies 403) | Authentication is not module entry | High | None |
| LIFE-007 | N | D16 | No unauthorized restoration | Deleted/suspended account attempts issuance before Parent-approved restoration | Revalidate account | Refuse | Lifecycle state authoritative | Critical | None |

### P. Development identity isolation

| ID | Pol. | Refs | Objective / preconditions | Input or scenario | Execution conditions | Expected result | Invariant | Severity | Parameter |
|---|---|---|---|---|---|---|---|---|---|
| DEV-IDENTITY-001 | P | D18; Phase 2.3 rules | Unit-level valid development mode | Controlled marker fixture from `HOSTED_MARKER_REGISTRY` reports no hosted marker; `IDENTITY_PROVIDER=development`, `NODE_ENV=development`, valid `DEVELOPMENT_OWNER_ID` | Start service in deterministic harness | Start; identity equals configured canonical UUID only; result proves logic, not real hosted coverage | Explicit local identity | Critical | `HOSTED_MARKER_REGISTRY` fixture |
| DEV-IDENTITY-002 | P | D18 | Unit-level valid test mode | Same controlled marker fixture but `NODE_ENV=test` | Start isolated deterministic harness | Start under test constraints; no hosted integration claim | Test-only identity | High | `HOSTED_MARKER_REGISTRY` fixture |
| DEV-IDENTITY-003 | N | D18 | Require explicit provider | Provider missing or not exactly development | Attempt dev identity startup | Fail; no implicit fallback | Explicit selection | Critical | None |
| DEV-IDENTITY-004 | N | D18 | Require UUID | Missing/empty development UUID | Start | Fail closed | No anonymous owner | Critical | None |
| DEV-IDENTITY-005 | N | D18 | Validate canonical UUID | Malformed, uppercase, whitespace, ObjectId, UUIDv1/v7 separately | Start | Fail each | Same Parent subject contract | Critical | None |
| DEV-IDENTITY-006 | N | D18 | Prove hosted-marker rejection in integration | On each maintained nonproduction hosted-platform integration target, a recognized `HOSTED_MARKER_REGISTRY` signal is present despite development/test values | Start actual packaged service under controlled hosted evidence | Fail closed on every registered platform; unit mocks alone do not satisfy this vector | Dev identity never hosted | Critical | Registry inventory, ownership, platform integration evidence |
| DEV-IDENTITY-007 | N | D18 | Prove deployed-environment rejection in integration | Controlled production/staging/preview-equivalent target reports the reviewed markers and environment semantics | Start packaged service | Fail closed; evidence is recorded per maintained platform | Environment isolation | Critical | `HOSTED_MARKER_REGISTRY`, environment integration |
| DEV-IDENTITY-008 | N | D18 | Block client selection | Request header/body/query chooses provider or UUID | Handle request | Ignore/reject; identity remains server config | Client cannot impersonate | Critical | None |
| DEV-IDENTITY-009 | N | D18 | No fallback after Parent failure | `IDENTITY_PROVIDER=parent`; assertion missing/invalid/Parent unavailable | Process protected request | Deny/fail closed; never use development UUID | Provider failures cannot bypass auth | Critical | None |
| DEV-IDENTITY-010 | N | R5 §16; D18 | Reject dev issuer/key on hosted integration target | Development assertion/key at a maintained production/staging/preview-equivalent target | Verify actual hosted trust configuration and markers | Reject; capture integration evidence without production key material | Nonproduction trust excluded | Critical | Endpoints/keys and hosted integration evidence |
| DEV-IDENTITY-011 | N | D18 | Fail closed on ambiguous registry evidence | Development provider plus missing required marker evidence, ambiguous/unhealthy detection, missing `NODE_ENV`, or contradictory hosted metadata as separate integration cases | Start with controlled platform detector failures | Fail closed in every case; do not infer local safety | No permissive ambiguity | Critical | `HOSTED_MARKER_REGISTRY` health/coverage policy |

### Q. Consolidated fail-closed matrix

These vectors validate the route-level security-state gate. They complement, rather than replace, the detailed vectors above.

| ID | Pol. | Refs | Objective / preconditions | Input or scenario | Execution conditions | Expected result | Invariant | Severity | Parameter / recovery condition |
|---|---|---|---|---|---|---|---|---|---|
| FAIL-001 | N | R5 §9.4 | Unknown signing key | Token `kid` unresolved after allowed refresh | Request protected route | Deny; no owner context | Known key required | Critical | Recover only when authenticated JWKS supplies valid nonrevoked key |
| FAIL-002 | N | R5 §7.1 | Invalid signature | Signature verification fails | Request protected route | Deny | Authentic assertion required | Critical | New valid assertion only |
| FAIL-003 | N | R5 §7.3, §8 | Invalid issuer/audience | Either exact check fails | Request protected route | Deny | Correct issuer/resource required | Critical | Correct configured assertion |
| FAIL-004 | N | D13.4–13.6 | Incomplete revocation state | Initial sync/gap/completeness proof absent | Security gate evaluates | Stop protected traffic | Completeness mandatory | Critical | Authenticated complete durable reconciliation |
| FAIL-005 | N | D13.7,D13.10 | Stale or incomplete combined freshness | Timestamp attestation or heartbeat/lease is absent, stale, invalid, or inconsistent | Security gate evaluates | Stop protected traffic | Both freshness mechanisms are mandatory | Critical | Restore matching valid timestamp attestation and heartbeat/lease for complete durable state |
| FAIL-006 | N | D13.5 | Version gap | Local 10 observes 12 | Before domain routing | Stop immediately | Missing revocation assumed | Critical | Complete reconciliation through latest version |
| FAIL-007 | N | D13.8,D13.9 | Snapshot substitution/digest mismatch | Snapshot differs from bound digest/state | Attempt apply/open | Reject and remain closed | Exact state binding | Critical | Valid matching snapshot+attestation transition |
| FAIL-008 | N | D13.9 | Attestation mismatch | Namespace/version/scope/time mismatch | Attempt apply/open | Reject and remain closed | Authenticated binding | Critical | Correct independently authenticated evidence |
| FAIL-009 | N | D13.7 | Heartbeat mismatch | Wrong namespace/version or local state not durably corresponding | Attempt freshness refresh | Reject; reconcile/closed | Heartbeat cannot replace state | Critical | Matching latest heartbeat plus complete durable state |
| FAIL-010 | N | D13.10 | Clock failure | Clock unhealthy beyond approved threshold | Protected request | Stop traffic and alert | Trusted time required | Critical | Restore trusted synchronized clock and revalidate freshness |
| FAIL-011 | N | D13.12 | Backup rollback | Offered authoritative state below durable local version | Restore/start | Reject; remain closed | Anti-rollback | Critical | Independently reconcile nonrollback current state |
| FAIL-012 | N | D13.11,D13.13 | Persistence failure | Atomic commit cannot complete | Apply event/snapshot | No current ack; closed | Durable application required | Critical | Successful atomic durable commit and revalidation |
| FAIL-013 | N | D13.1,D13.2 | Revocation authentication failure | Control signature/workload invalid | Process security state | Reject; closed if freshness/completeness cannot otherwise be proven | Independent trust required | Critical | Valid independently authenticated state |
| FAIL-014 | N | D13.15 | Unresolved reconciliation | Control plane cannot close gap/ambiguity | Security gate evaluates | Remain closed | Uncertainty fails closed | Critical | Complete fresh authoritative resolution |
| FAIL-015 | N | D13.3 | Tombstone loss/reuse attempt | State transition removes tombstone or reuses `kid` | Apply/open | Reject and remain closed | Compromised key never returns | Critical | State preserving full tombstone union/new unique `kid` |

## 4. Traceability matrix — primary decisions

| Decision | Approved/deferred property | R5 sections | Representative vectors | Unresolved parameter / note |
|---:|---|---|---|---|
| 1 | Parent gateway/BFF initially | §4, §5, §10 | GW-SIGN-001, GW-SIGN-008, AUTH-OWNER-001 | Gateway implementation not selected |
| 2 | Strict JWT/JWS | §6–§7 | JWT-HDR-001–018 | None |
| 3 | Conditional ES256/P-256 | §7.1, §9.1 | JWT-HDR-001, JWT-HDR-005–006 | Production managed P-256 support |
| 4 | Separate HTTPS issuer/JWKS endpoints | §7.3, §9.2, §16 | JWT-ISS-001–008 | Exact URLs |
| 5 | Exact audience registry | §8 | JWT-AUD-001–006 | None |
| 6 | Cryptographic gateway identity/strict signer | §7.3–§7.4, §10.2 | GW-SIGN-001–010, JWT-CLIENT-001–005 | `WORKLOAD_AUTH`, configured client/workload mapping |
| 7 | `L=300`, `S=30` | §7.5 | JWT-TIME-001–015 | Clock-health threshold only |
| 8 | Conditional bounded offline exposure | §11.1–11.2 | JWT-TIME-006–008, LIFE-002, REV-FRESH-003 | Depends on D12–D14 controls |
| 9 | UUIDv4 `jti`; replay allowed; denylist deferred | §7.3, §11.3 | JWT-JTI-001–007 | Denylist out of initial scope |
| 10 | Token/header/collection bounds | §7.1–7.3 | JWT-HDR-010–011, JWT-PERM-003,005–013 | None |
| 11 | Managed non-exportable signing | §9.1 | JWT-HDR-001, JWKS-001 | Provider/operators open; infrastructure property needs later integration evidence |
| 12 | JWKS refresh/24h stale/rotation | §9.2–9.4 | JWKS-001–016 | Inclusive equality is frozen; rotation propagation and clock-health threshold remain operational |
| 13 | Emergency revocation controls | §9.5, §14–§15 | REV-TRUST-*, REV-EVENT-*, REV-SNAPSHOT-*, REV-FRESH-*, REV-HB-*, REV-RESTORE-*, REV-ACK-*, FAIL-* | See sub-decision matrix |
| 14 | Private ingress + ordinary workload identity; no token binding | §10.2 | GW-SIGN-001–002, JWT-JTI-004–005 | Workload technology; token-binding absence is residual risk, not a reject vector |
| 15 | No initial direct public APIs | §10.2, §17B | GW-SIGN-008, AUTH-OWNER-001 | Future public-client flow separately deferred by scope |
| 16 | Stop issuance; lifecycle propagation/ack; module retention | §11.1 | GW-SIGN-006, LIFE-001–007 | `LIFECYCLE_SLO`, `RETENTION_POLICY` |
| 17 | Human mapping authority/dual review; no migration | §13.5 | No runtime protocol vector; document/process conformance only | Authority/storage open; migration prohibited |
| 18 | Fail-closed development UUID | §13.4, §16 | DEV-IDENTITY-001–011 | `HOSTED_MARKER_REGISTRY`; 001–005/008–009 are deterministic, 006–007/010–011 require platform integration evidence |
| 19 | Delegation/token exchange deferred | §8, §17 | No positive implementation vector; JWT-AUD-002 and GW-SIGN-005 ensure current tokens are not forwarded/broadened | Explicitly out of scope until separate approval |
| 20 | Exact temporal inequalities | §7.5 | JWT-TIME-001–015 | None for JWT timing |
| 21 | Parent entry only; module owns authorization | §7.3, §12–§13 | JWT-PERM-001–004, AUTH-ROLE-001–003, AUTH-PAPER-001–004 | Module policy data |

## 5. Traceability matrix — Decision 13 sub-decisions

| Sub-decision | Property | R5 sections | Positive vector(s) | Negative vector(s) | Unresolved parameter |
|---|---|---|---|---|---|
| 13.1 | Independent trust/governance | §9.5 | REV-TRUST-001 | REV-TRUST-002,005,009 | Trust technology/operators |
| 13.2 | Authenticate every control message | §9.5 | REV-TRUST-001 | REV-TRUST-003,007,008 | Envelope/workload mechanism |
| 13.3 | Permanent tombstones/monotonic state | §9.5.1 | JWKS-012, REV-SNAPSHOT-013 | JWKS-010–011, REV-SNAPSHOT-014, FAIL-015 | Durable store |
| 13.4 | Initial/post-restore synchronization | §9.5.2 | REV-RESTORE-002 | REV-RESTORE-001,003,012–013 | Control availability |
| 13.5 | Contiguous events/gaps/snapshots | §9.5.2 | REV-EVENT-001,004,010 | REV-EVENT-005–007 | Reconciliation protocol |
| 13.6 | Snapshot completeness | §9.5.2 | REV-SNAPSHOT-001 | REV-SNAPSHOT-005–007 | Exact schema/scope representation |
| 13.7 | Mandatory timestamp **and** heartbeat/lease | §9.5.2 | REV-FRESH-001,007, REV-HB-001, REV-RESTORE-002 | REV-FRESH-003–005,008–011, REV-HB-002–008, REV-RESTORE-013 | Freshness/lease values |
| 13.8 | RFC 8785 JCS/SHA-256 | §9.5.2 | REV-SNAPSHOT-002,011 | REV-SNAPSHOT-003–004,008–009,012 | Schema/set normalization |
| 13.9 | Exact-state attestation binding | §9.5.2 | REV-SNAPSHOT-001, REV-FRESH-001,007 | REV-SNAPSHOT-007,010, REV-FRESH-002,006,010–011 | Attestation envelope |
| 13.10 | Trusted clock/skew/fail closed | §9.5.2, §15 | REV-FRESH-001 | REV-FRESH-003–004, FAIL-010 | `RC_SKEW`, clock thresholds |
| 13.11 | TLS and atomic persistence | §9.5.2, §15 | REV-ACK-001,009 | REV-ACK-002–003 | Transport/store technology |
| 13.12 | Restore anti-rollback/union | §9.5.2 | REV-RESTORE-004,008 | REV-RESTORE-005–007,009 | Recovery protocol |
| 13.13 | Receipt vs applied/current ack | §9.5.2 | REV-ACK-001,004–005 | REV-ACK-003,006–008 | Ack protocol |
| 13.14 | Propagation/freshness SLO | §9.5, §11 | REV-FRESH-001 | REV-FRESH-003, FAIL-005 | `PROPAGATION_SLO`, `RF_MAX_AGE` |
| 13.15 | Fail closed | §9.5.2, §15 | REV-EVENT-010, REV-RESTORE-002 | FAIL-004–015 | Recovery availability |

## 6. Coverage notes and gaps

- Every approved primary decision is traced. Decisions 17 and 19 do not have ordinary positive runtime vectors: Decision 17 governs a future human-controlled migration artifact that remains unauthorized, and Decision 19 explicitly defers the protocol. Their negative/boundary coverage ensures current implementations do not automate identity mapping or silently introduce delegation.
- All 15 Decision 13 sub-decisions have positive and negative coverage where meaningful.
- Decision 13.7 is tested as a conjunctive gate: neither timestamp attestation nor heartbeat/lease can independently establish freshness or completeness. Both must bind the same namespace and exact version of the durably applied complete snapshot.
- Managed-key non-exportability, private network reachability, accountable operator separation, TLS configuration, and audit-system redaction require later infrastructure/integration evidence in addition to these protocol scenarios.
- `SNAPSHOT_SCHEMA`, `SET_NORMALIZATION`, digest text encoding, and `ATTESTATION_ENVELOPE` must be frozen before byte-exact fixture generation. `payloadDigest` is envelope-only and never a member of the payload it represents. RFC 8785 canonicalizes JSON syntax but does not define semantic ordering or deduplication of set-like arrays.
- JWKS stale-if-error equality is inclusive: valid age exactly 24 hours may be used for known nonrevoked keys; greater, negative, future-timestamp-derived, invalid, or unhealthy-clock age fails closed. Failed refresh does not reset age, unknown keys still reject after the one permitted refresh, and tombstones override the cache.
- Development identity unit vectors use controlled registry fixtures and do not prove hosted enforcement. `DEV-IDENTITY-006–007` and `010–011` require evidence against every maintained platform in `HOSTED_MARKER_REGISTRY`.
- Revocation freshness, heartbeat, propagation, and clock-health values remain parameters. No vector substitutes JWT `S=30` for them or claims instantaneous revocation.
- No denylist, proof-of-possession, public-client, delegation, identity migration, or executable implementation is implied.

## 7. Conformance result rules

An implementation conforms only when all applicable nonparameterized vectors pass and all parameterized vectors pass after owner-approved operational values and schemas are supplied. A product may fail closed more conservatively where the source permits availability trade-offs, but it must not accept a case marked mandatory rejection. Results must record the instantiated parameter set, environment, implementation version, clock model, and durable-state starting point without recording bearer tokens, private keys, credentials, or sensitive account data.


