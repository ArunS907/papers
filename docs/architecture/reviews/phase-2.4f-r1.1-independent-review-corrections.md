# Phase 2.4F-R1.1 — Independent Review Corrections

**Status:** Corrected design proposal awaiting owner approval and independent review  
**Scope:** `SNAPSHOT_SCHEMA` and `SET_NORMALIZATION` precision only  
**Contract status:** Not frozen  

## 1. Executive summary

This report refines the Phase 2.4F proposal without changing the accepted Phase 2.4E-R3 baseline or the accepted 224-vector corpus. It supplies exact recommendations for resource bounds, integer and timestamp lexical forms, snapshot tombstone identifiers, and byte-level canonicalization.

The principal recommendations are:

1. Reject a serialized `snapshotPayload` larger than **1,048,576 UTF-8 bytes** before JSON parsing.
2. Permit at most **10,000** permanent tombstone identifiers.
3. Reuse the owner-approved signing-key `kid` grammar for snapshot tombstones: **1–64 ASCII characters matching `^[A-Za-z0-9._-]{1,64}$`**, subject to explicit owner approval for this new use.
4. Limit `issuerNamespace` to **1–256 visible ASCII bytes** and require exact configured equality.
5. Permit at most **three JSON container levels** and exactly **nine JSON object members in total** for the proposed closed v1 schema.
6. Encode `authoritativeVersion` as an unquoted base-10 JSON integer with lexical form `0|[1-9][0-9]*` and value in **0 through 9,007,199,254,740,991**, inclusive. Reject signs, fractions, exponent notation, and leading zeroes by inspecting the original number token before ordinary numeric coercion.
7. Encode `authoritativeGeneratedAt` as an uppercase-UTC timestamp with exactly millisecond precision: `YYYY-MM-DDTHH:mm:ss.SSSZ`, using valid proleptic-Gregorian dates, years `0001–9999`, and seconds `00–59`.
8. Validate the full schema and every tombstone entry before normalization; reject duplicates; sort validated identifiers by ascending unsigned ASCII byte sequence; then apply RFC 8785 JCS and SHA-256.
9. Require raw snapshot input to be valid UTF-8 without a BOM; permit insignificant JSON whitespace; and exclude raw whitespace and transport framing from the JCS payload digest.

Every new numeric bound and every new lexical rule in this report is a **proposed technical recommendation requiring explicit owner approval**. None is represented as accepted policy.

### 1.1 R1.1 correction record

| Reviewed point | R1 wording | R1.1 correction |
|---|---|---|
| Envelope completeness binding | Illustrative envelope showed only `completenessScope` | Illustrative envelope now shows `completenessKind`, `completenessScope`, and `completenessThroughVersion` while leaving the final envelope contract unresolved |
| Raw JSON encoding | Size was counted as UTF-8, but validity, BOM, and whitespace handling were not fully explicit | Require valid UTF-8, reject invalid UTF-8 and a UTF-8 BOM, permit insignificant JSON whitespace, and distinguish raw bytes from JCS digest bytes |
| Canonicalization boundary vectors | `REV-CANON-002` combined BOM and trailing-newline digest behavior | Separate BOM rejection, permitted trailing whitespace, and raw-byte hashing into `REV-CANON-002–004` |
| Exact-size positive vector | Did not explain how an otherwise valid payload reaches exactly 1 MiB | `REV-LIMIT-001` now uses permitted insignificant whitespace padding, leaving semantic data and JCS bytes unchanged |

## 2. Evidence inspected

| Source | Relevant evidence | SHA-256 |
|---|---|---|
| `docs/architecture/parent-identity-assertion-interface.md` | Approved conceptual snapshot, envelope-only digest, JCS/SHA-256, exact-state binding, conjunctive timestamp-attestation and heartbeat requirement; signing-token `kid` proposal at line 183 | `5E765B993B2091ADA042AE8C28CADF3FBAFB255E50D1C150ECA3A1CFDA64EBF5` |
| `docs/architecture/parent-identity-assertion-owner-decisions.md` | Decision 10 approves the proposed signing-token `kid` bounds; Decision 13 approves security properties but leaves exact snapshot schema, normalization, encoding, and operational values open | `A72C2FDEA133B4E85FC6312B5A4B6C2C3A3A0BFB74A8380AE11D5CEC8CCC3F6D` |
| `docs/architecture/parent-identity-assertion-security-test-vectors.md` | Accepted 224-vector corpus; `REV-SNAPSHOT-001–014`; `REV-SNAPSHOT-012` remains blocked/parameterized | `9D731DB063B2BCE4DB39C275CDB4BDA5B924C9584FCCDBAA8158846F57D8F033` |
| `docs/architecture/parent-identity-assertion-contract-readiness.md` | Non-normative schema outline, unresolved set questions, and 22 vectors pending snapshot/envelope specification | `9C76F7BD1E867F323ABE10266320D131033A3603FD12CC8F84E0519150338691` |

The Phase 2.4F proposal supplied in the preceding review is also preserved as the basis for this refinement. It recommends a strict closed v1 schema, validation before normalization, duplicate rejection, ASCII-byte sorting, JCS, and SHA-256. Those remain recommendations rather than accepted decisions.

### Classification key

- **Approved constraint:** already recorded in the accepted owner decisions/baseline.
- **Proposed recommendation:** technical proposal made here.
- **Owner approval required:** cannot become normative without an explicit owner response.
- **Unresolved blocker:** prevents a deployable contract freeze.

## 3. Resource-limit recommendations

All limits are independently enforced. Passing one limit does not waive another. A limit violation rejects the entire snapshot before normalization, hashing, application, persistence, acknowledgement, or protected-traffic enablement.

| Resource | Exact recommendation | Classification |
|---|---:|---|
| Serialized snapshot payload | Maximum **1,048,576 bytes** (1 MiB), counted over the complete valid UTF-8 raw JSON representation before parsing, including permitted insignificant JSON whitespace; a UTF-8 BOM is prohibited; transport/envelope bytes are excluded | Proposed; owner approval required |
| Tombstone count | Maximum **10,000 array elements**, inclusive, before duplicate detection | Proposed; owner approval required |
| Tombstone identifier | **1–64 ASCII bytes**, matching the exact approved signing-key `kid` character class if reuse is approved | Signing `kid` bound approved; snapshot reuse proposed; owner approval required |
| Issuer namespace | **1–256 visible ASCII bytes** (`0x21–0x7E`), exact case-sensitive configured equality, no whitespace or normalization | Proposed; owner approval required |
| Container nesting | Maximum **3 container levels**, counting the root object as level 1; the v1 payload itself uses only levels 1 and 2 | Proposed; owner approval required |
| JSON object members | Exactly **9 members total**: six at the top level and three in `completeness`; duplicate member occurrences count toward parsing limits and are rejected | Proposed; owner approval required |
| Array depth/items | One array field only, `permanentTombstones`, with at most **10,000** scalar string elements; nested arrays/objects are invalid | Proposed; owner approval required |
| Parsing complexity | One bounded parse, one linear validation/duplicate pass, and one deterministic `O(t log t)` sort for `t <= 10,000`; no recursive extension traversal | Proposed; owner approval required |

### 3.1 Payload-size rationale

The 1 MiB cap bounds pre-parse memory allocation, parser work, logs/diagnostics exposure, and control-plane amplification. It is deliberately much larger than the proposed fixed fields plus 10,000 maximum-length tombstones: 10,000 JSON strings of 64 ASCII bytes require roughly 670,000 bytes including quotes and separators, leaving space for fixed fields without treating that estimate as an operational forecast.

This is capacity arithmetic, not an assertion about expected key-compromise rates. The owner must compare the 10,000 lifetime-tombstone capacity against actual issuer-namespace lifecycle and key-management projections. If 10,000 permanent tombstones is insufficient, the bound must be revised deliberately before contract freeze; implementations must not silently truncate.

Cross-language rule: measure the raw payload as UTF-8 bytes, not UTF-16 code units, Unicode scalar values, characters, compressed transport bytes, or decoded object size. Reject before JSON parsing when the byte count exceeds 1,048,576. A streaming transport must stop accumulating and reject immediately after the next byte would exceed the cap.

The raw input MUST be valid UTF-8. Invalid UTF-8 and any leading UTF-8 BOM byte sequence `EF BB BF` are rejected before JSON parsing. Insignificant JSON whitespace permitted by the JSON grammar—space (`0x20`), horizontal tab (`0x09`), line feed (`0x0A`), and carriage return (`0x0D`) outside strings—MAY appear before or after the root value and between JSON tokens. Such whitespace counts toward the 1 MiB raw-input limit but has no semantic value.

Raw whitespace, a BOM, transport framing, compression representation, and envelope bytes are never inputs to the JCS payload digest. After raw-input validation and JSON parsing, schema validation and set normalization produce the semantic payload; RFC 8785 JCS serializes that payload, and SHA-256 covers only the resulting JCS UTF-8 bytes. Permitting raw insignificant whitespace therefore does not permit whitespace-dependent digests.

Availability implication: an authoritative state legitimately exceeding the limit closes protected traffic until a separately approved schema/capacity revision is deployed. Silent partial acceptance would be a security failure.

### 3.2 Tombstone-count rationale

The 10,000-element cap bounds hash-table memory, duplicate detection, sorting, and durable-state growth while permitting a large lifetime set. The count is evaluated on raw array elements before deduplication; duplicates cannot be used to evade the limit or trigger unbounded cleanup work.

Cross-language rule: implementations count JSON array elements exactly. The maximum is inclusive. Element 10,001 rejects the snapshot. No truncation, pagination, implicit continuation, or partial application is allowed by v1.

Availability implication: exhaustion is fail closed and therefore operationally significant. Capacity monitoring and a separately approved next-version strategy are required well before the limit is approached.

### 3.3 Identifier and namespace rationale

The 64-byte identifier bound aligns with the already owner-approved signing-token `kid` bound and prevents a tombstone from naming a key identifier that could never validly identify a signing key under the same contract. ASCII makes byte length, equality, sorting, and cross-language reproduction unambiguous.

The 256-byte namespace recommendation accommodates ordinary configured URI-like namespaces while bounding comparison, storage, and diagnostic handling. Visible ASCII excludes controls and whitespace that can be hidden or transformed by operational tooling. This is a new recommendation; the accepted baseline currently requires only a non-empty case-sensitive configured string.

### 3.4 Structure and complexity rationale

The proposed closed v1 payload has six top-level members and a three-member `completeness` object, for exactly nine object members. `permanentTombstones` contains scalar strings only. A generic parser limit of three container levels leaves one defensive level beyond the actual v1 shape without authorizing additional structure.

Duplicate object member names are rejected during parsing and do not become last-wins values. Unknown members are rejected by schema validation. Implementations must not recursively normalize arbitrary extension objects.

## 4. `authoritativeVersion` integer representation

### 4.1 Recommended normative rule

`authoritativeVersion` and `completeness.throughVersion` MUST each appear as an unquoted JSON number token whose original lexical representation matches:

```text
0|[1-9][0-9]*
```

The exact mathematical integer value MUST be within:

```text
0 <= value <= 9007199254740991
```

The upper bound is `2^53 - 1`, the largest integer exactly representable by the interoperable IEEE-754 binary64 subset commonly used by JSON/JCS implementations. The two fields MUST have equal mathematical values.

Validation MUST inspect the original JSON number token before conversion to a runtime numeric type. It MUST reject:

- a leading minus or plus sign;
- fractional syntax;
- exponent notation;
- leading zeroes other than the single token `0`;
- a quoted numeric string;
- a value above `9007199254740991`;
- a value that the implementation cannot represent and compare exactly;
- `NaN`, infinity, or any non-JSON numeric extension.

After lexical and range validation, the value may be stored in any exact integer type. It MUST NOT be accepted through a lossy floating-point conversion.

**Classification:** Proposed recommendation; explicit owner approval required; unresolved until approved.

### 4.2 Examples

Valid:

```json
{"authoritativeVersion":0}
{"authoritativeVersion":12}
{"authoritativeVersion":9007199254740991}
```

Invalid:

```text
-1                    negative
+1                    not valid JSON and a prohibited sign
01                    not valid JSON and a prohibited leading zero
1.0                   fractional lexical form
1e0                   exponent lexical form
1E+3                  exponent/sign lexical form
9007199254740992      exceeds the exact interoperable range
"12"                  wrong JSON type
```

### 4.3 Interoperability rationale

JavaScript normally parses JSON numbers as binary64; Java, Go, Rust, .NET, and Python can select exact integer or decimal representations but differ in their defaults. Some parsers erase whether the producer sent `1`, `1.0`, or `1e0`. Token-level lexical validation avoids accepting one form in one runtime and rejecting or reserializing it differently in another.

JCS has defined numeric serialization behavior, but relying on post-parse JCS alone would allow multiple lexical inputs to collapse to one value. The recommended contract intentionally rejects those noncanonical inputs before JCS.

Availability implication: a producer emitting exponent or fractional notation for an otherwise integral value causes fail-closed rejection. This is deliberate and must be covered by producer conformance tests.

Affected existing vectors: `REV-SNAPSHOT-001`, `REV-SNAPSHOT-004`, `REV-SNAPSHOT-005`, `REV-SNAPSHOT-007`, and `REV-SNAPSHOT-008`.

## 5. `authoritativeGeneratedAt` timestamp representation

### 5.1 Recommended normative rule

The value MUST be a JSON string in this exact ASCII form:

```text
YYYY-MM-DDTHH:mm:ss.SSSZ
```

Equivalent regular-expression shape:

```text
^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$
```

Syntactic matching is necessary but insufficient. The parsed value MUST also satisfy:

- year `0001` through `9999`;
- a valid proleptic-Gregorian calendar date, including leap-year rules;
- hour `00–23`;
- minute `00–59`;
- second `00–59`; leap-second token `60` is rejected;
- exactly three mandatory fractional digits representing milliseconds;
- uppercase `T` and uppercase `Z`;
- no numeric UTC offset;
- no surrounding whitespace;
- exact parse-and-format round trip to the original string.

Comparisons use the parsed UTC instant at millisecond precision. Implementations with finer internal precision MUST NOT invent additional precision; implementations with coarser precision are nonconforming. This timestamp is part of the snapshot identity and digest but does not independently prove freshness.

**Classification:** Proposed recommendation; explicit owner approval required; unresolved until approved.

### 5.2 Examples

Valid:

```text
2030-01-01T00:00:00.000Z
2028-02-29T23:59:59.999Z
```

Invalid:

```text
2030-01-01T00:00:00Z       fractional milliseconds missing
2030-01-01T00:00:00.0Z     insufficient fractional precision
2030-01-01T00:00:00.0000Z  excess fractional precision
2030-01-01T00:00:00.000+00:00  offset form prohibited
2030-01-01t00:00:00.000z    lowercase separators prohibited
2030-01-01T00:00:60.000Z    leap-second notation prohibited
2030-02-29T00:00:00.000Z    invalid Gregorian date
0000-01-01T00:00:00.000Z    year outside approved range
```

### 5.3 Security and interoperability rationale

Mandatory millisecond precision avoids language-dependent acceptance and re-emission of zero, three, six, or nine fractional digits. Requiring `Z` avoids offset-equivalent strings with different digests. Rejecting leap-second notation avoids divergent library behavior. Calendar validation prevents regex-only acceptance of nonexistent instants.

Snapshot generation time remains distinct from:

- attestation generation/validity time;
- heartbeat/lease generation/validity time;
- local receipt, storage, start, or restoration time.

The approved conjunctive gate is unchanged: complete durable snapshot state, valid bound timestamp attestation, and matching valid heartbeat/lease are all mandatory.

Availability implication: producers and consumers must use the exact format. Clock-health, skew, and freshness numeric values remain separate unresolved operational decisions.

Affected existing vectors: `REV-SNAPSHOT-001`, `REV-SNAPSHOT-004`, `REV-SNAPSHOT-005`, `REV-SNAPSHOT-008`, `REV-FRESH-001–006`, and `REV-FRESH-007–011` where exact binding is exercised.

## 6. Tombstone identifier grammar

### 6.1 Existing architectural position

The interface proposes signing-key `kid` values that are case-sensitive, 1–64 ASCII characters, and match:

```text
^[A-Za-z0-9._-]{1,64}$
```

Owner Decision 10 approves the proposed signing-token `kid` bounds. That approval governs signing/JWKS identifiers. The accepted documents do not explicitly approve applying the same grammar to entries in `permanentTombstones`.

### 6.2 Recommendation

Reuse the exact owner-approved signing-key `kid` grammar for snapshot tombstones. Require a separate explicit owner statement that the approved grammar is also normative for snapshot tombstone entries.

Do not define a second tombstone grammar. A permanent tombstone identifies a signing-key `kid`; allowing a broader or transformed identifier space would permit snapshot entries that cannot correspond exactly to valid signing/JWKS identifiers.

Recommended rules:

- JSON string type only.
- Length 1–64 ASCII bytes, inclusive.
- Exact grammar `^[A-Za-z0-9._-]{1,64}$`.
- Exact case preserved and compared case-sensitively.
- Empty strings rejected.
- Spaces, tabs, line breaks, controls, and all non-ASCII characters rejected.
- No trimming, case folding, Unicode normalization, escaping-based semantic cleanup, or type coercion.
- Duplicate detection uses exact ASCII byte equality before sorting.
- `Key-A` and `key-a` are distinct identifiers if both independently satisfy the grammar; neither may be substituted for the other.

**Classification:** Signing-key grammar is an approved constraint; reuse by the snapshot contract is a proposed recommendation requiring explicit owner approval and remains a blocker.

### 6.3 Security and availability implications

Reuse aligns snapshot revocation with JWKS and assertion-header identity and eliminates Unicode confusables and normalization differences. Exact case sensitivity preserves the accepted `kid` semantics.

A legacy key identifier outside the approved grammar would make a complete v1 snapshot impossible to encode and would keep modules fail closed. Before approval, the owner must inventory key-management identifier formats without accessing production credentials or exposing identifier data in this design document. If incompatible historical identifiers exist, that is a migration/design blocker, not justification for silent normalization.

Affected existing vectors: `REV-SNAPSHOT-001`, `REV-SNAPSHOT-004–006`, `REV-SNAPSHOT-008`, `REV-SNAPSHOT-011–014`, and `FAIL-015`.

## 7. Byte-level canonicalization examples

These examples instantiate the proposed recommendations for review. They do not approve them and are not executable fixtures.

### 7.0 Raw-input encoding boundary

Raw snapshot input is a bounded sequence of valid UTF-8 bytes containing exactly one JSON value plus optional insignificant JSON whitespace. A UTF-8 BOM is not JSON whitespace and is prohibited. Invalid UTF-8 is rejected before parsing. Permitted insignificant whitespace counts toward the raw size limit but is discarded by parsing and is not reproduced merely because it occurred in the raw input.

JCS operates on the validated and normalized semantic payload, not on the raw JSON byte sequence. Consequently, raw object-member order and permitted insignificant whitespace do not affect the JCS representation or its digest. Transport headers, chunk framing, content encoding, and attestation-envelope bytes are outside the raw `snapshotPayload` and outside the payload digest.

### 7.1 Raw input A

```json
{
  "schema": "cognishelf.revocation-snapshot.v1",
  "issuerNamespace": "cognishelf-parent-prod",
  "authoritativeVersion": 12,
  "completeness": {
    "kind": "full",
    "scope": "permanent-signing-key-tombstones",
    "throughVersion": 12
  },
  "authoritativeGeneratedAt": "2030-01-01T00:00:00.000Z",
  "permanentTombstones": ["key-b", "key-a"]
}
```

### 7.2 Raw input B

This differs in JSON object-member order and tombstone input order only.

```json
{
  "permanentTombstones": ["key-a", "key-b"],
  "authoritativeGeneratedAt": "2030-01-01T00:00:00.000Z",
  "completeness": {
    "throughVersion": 12,
    "scope": "permanent-signing-key-tombstones",
    "kind": "full"
  },
  "authoritativeVersion": 12,
  "issuerNamespace": "cognishelf-parent-prod",
  "schema": "cognishelf.revocation-snapshot.v1"
}
```

### 7.3 Validated semantic data

For both inputs:

- exact supported schema;
- exact configured namespace;
- exact integer token and range;
- completeness fields internally consistent;
- canonical timestamp syntax and valid instant;
- two valid, unique tombstone identifiers;
- no unknown or duplicate object members;
- all resource bounds satisfied.

At this stage input A still records source array order `key-b`, `key-a`; validation has not silently changed it.

### 7.4 Identical normalized semantic payload

After validation, duplicate detection, and ascending unsigned-ASCII sorting, both inputs have this semantic payload:

```json
{
  "schema": "cognishelf.revocation-snapshot.v1",
  "issuerNamespace": "cognishelf-parent-prod",
  "authoritativeVersion": 12,
  "completeness": {
    "kind": "full",
    "scope": "permanent-signing-key-tombstones",
    "throughVersion": 12
  },
  "authoritativeGeneratedAt": "2030-01-01T00:00:00.000Z",
  "permanentTombstones": ["key-a", "key-b"]
}
```

The pretty printing above is explanatory and is not hashed.

### 7.5 Identical RFC 8785 JCS representation

The exact JCS text for both normalized payloads is the following single line with no trailing line break:

```text
{"authoritativeGeneratedAt":"2030-01-01T00:00:00.000Z","authoritativeVersion":12,"completeness":{"kind":"full","scope":"permanent-signing-key-tombstones","throughVersion":12},"issuerNamespace":"cognishelf-parent-prod","permanentTombstones":["key-a","key-b"],"schema":"cognishelf.revocation-snapshot.v1"}
```

UTF-8 encoding without a BOM is **303 bytes**. Its complete lowercase hexadecimal byte representation is:

```text
7b22617574686f726974617469766547656e6572617465644174223a22323033302d30312d30315430303a30303a30302e3030305a222c22617574686f726974617469766556657273696f6e223a31322c22636f6d706c6574656e657373223a7b226b696e64223a2266756c6c222c2273636f7065223a227065726d616e656e742d7369676e696e672d6b65792d746f6d6273746f6e6573222c227468726f75676856657273696f6e223a31327d2c226973737565724e616d657370616365223a22636f676e697368656c662d706172656e742d70726f64222c227065726d616e656e74546f6d6273746f6e6573223a5b226b65792d61222c226b65792d62225d2c22736368656d61223a22636f676e697368656c662e7265766f636174696f6e2d736e617073686f742e7631227d
```

### 7.6 Verified SHA-256 digest

SHA-256 over exactly those 303 UTF-8 bytes is:

```text
de7cee4094bb2db2a90c6f539d564ec00bc89bdbd7f0d6d5bab2b217d829cf94
```

The value was calculated locally from the exact displayed single-line JCS string using UTF-8 without BOM. A reproducible PowerShell verification method is:

```powershell
$jcs = '{"authoritativeGeneratedAt":"2030-01-01T00:00:00.000Z","authoritativeVersion":12,"completeness":{"kind":"full","scope":"permanent-signing-key-tombstones","throughVersion":12},"issuerNamespace":"cognishelf-parent-prod","permanentTombstones":["key-a","key-b"],"schema":"cognishelf.revocation-snapshot.v1"}'
$bytes = [Text.UTF8Encoding]::new($false).GetBytes($jcs)
$sha256 = [Security.Cryptography.SHA256]::Create()
[Convert]::ToHexString($sha256.ComputeHash($bytes)).ToLowerInvariant()
```

This method is illustrative verification guidance, not a repository fixture or implementation.

### 7.7 Independent attestation envelope boundary

An illustrative envelope may contain bindings such as:

```json
{
  "profile": "<owner-approved-attestation-profile>",
  "issuerNamespace": "cognishelf-parent-prod",
  "schema": "cognishelf.revocation-snapshot.v1",
  "authoritativeVersion": 12,
  "completenessKind": "full",
  "completenessScope": "permanent-signing-key-tombstones",
  "completenessThroughVersion": 12,
  "authoritativeGeneratedAt": "2030-01-01T00:00:00.000Z",
  "payloadDigest": "de7cee4094bb2db2a90c6f539d564ec00bc89bdbd7f0d6d5bab2b217d829cf94",
  "attestedAt": "<owner-approved-time>",
  "validity": "<owner-approved-bounds>",
  "attestationId": "<owner-approved-identifier>"
}
```

The illustrative envelope explicitly demonstrates binding of completeness kind, scope, and through-version in addition to schema, namespace, authoritative version, generation time, and payload digest. The three completeness values must correspond exactly to the snapshot's `completeness` object, and `completenessThroughVersion` must correspond to the same authoritative version.

The envelope is not part of the 303 bytes and is not included in the displayed digest. The displayed names are illustrative bindings, not a final envelope schema. Final field names, types, serialization, digest text encoding, authentication profile, and time values remain unresolved. The hexadecimal digest display above must not be interpreted as approval of hexadecimal envelope encoding.

### 7.8 Duplicate tombstone rejection proposal

Raw input fragment:

```json
"permanentTombstones":["key-a","key-a"]
```

Both entries independently pass grammar validation, but exact ASCII equality detects a duplicate before sorting. Under the recommendation, the whole snapshot is rejected. No normalized payload, JCS bytes, or digest is produced.

This remains proposed policy. Accepted vector `REV-SNAPSHOT-012` remains blocked/parameterized until owner approval.

### 7.9 Invalid identifier rejection proposal

Raw input fragment:

```json
"permanentTombstones":["key a"]
```

The space is outside `^[A-Za-z0-9._-]{1,64}$`. The whole snapshot is rejected before normalization. No JCS bytes or digest is produced.

### 7.10 Unknown-field rejection proposal

Raw input fragment:

```json
{
  "schema":"cognishelf.revocation-snapshot.v1",
  "issuerNamespace":"cognishelf-parent-prod",
  "authoritativeVersion":12,
  "completeness":{"kind":"full","scope":"permanent-signing-key-tombstones","throughVersion":12},
  "authoritativeGeneratedAt":"2030-01-01T00:00:00.000Z",
  "permanentTombstones":["key-a","key-b"],
  "comment":"ignored by some producer"
}
```

`comment` is not a v1 field. Under the proposed closed schema, the whole payload is rejected. It is not stripped before hashing.

## 8. Cross-language interoperability considerations

| Area | Divergence risk | Proposed control |
|---|---|---|
| Payload size/encoding | UTF-16 length versus UTF-8 bytes; invalid UTF-8 or BOM acceptance | Count raw UTF-8 bytes before parse; reject invalid UTF-8 and BOM |
| JSON objects | Duplicate names become first-wins or last-wins | Token-aware duplicate rejection |
| Integers | Binary64 rounding; exponent/fraction forms collapse | Validate original number token and exact range |
| Timestamps | Offset normalization, optional fractions, leap seconds | Exact millisecond UTC grammar plus calendar validation and round trip |
| Strings | Unicode normalization and locale case folding | ASCII-only exact values; no transformation |
| Set equality | Runtime-specific set iteration order | Explicit duplicate check and unsigned-ASCII sort |
| JCS | Applying JCS before semantic normalization | Validate, normalize designated sets, then JCS |
| Raw whitespace versus digest | Implementations hash raw JSON or transport bytes | Permit insignificant raw JSON whitespace, but SHA-256 only the exact UTF-8 JCS output; BOM is rejected |
| Unknown fields | Ignore/preserve/re-emit differences | Closed v1 schema; reject |
| Limits | Parser defaults vary | Contract-level limits applied consistently |

Implementations must produce conformance evidence using the same language-neutral corpus before a later implementation phase can be accepted. This report does not authorize that corpus or implementation.

## 9. Security and availability analysis

| Recommendation | Security benefit | Denial-of-service/availability consequence |
|---|---|---|
| 1 MiB payload cap | Bounds parser and memory abuse | Oversized authoritative state fails closed |
| 10,000 tombstones | Bounds sorting/storage work | Namespace exhaustion requires planned schema revision |
| Closed nine-member schema | Prevents extension ambiguity and downgrade | Schema evolution requires coordinated rollout |
| Token-level integer validation | Prevents rounding and cross-parser disagreement | Producers using exponent/fraction notation are rejected |
| Fixed millisecond UTC timestamp | Prevents offset/precision ambiguity | Nonconforming timestamp libraries cause rejection |
| Reused ASCII `kid` grammar | Aligns tombstones with actual key identity | Incompatible legacy identifiers block v1 adoption |
| Duplicate rejection | Exposes producer defects and prevents ambiguous multiplicity | A duplicate causes full-state rejection and outage until corrected |
| Sorting after validation | Makes set order digest-independent | Requires bounded `O(t log t)` work |
| Unknown-field rejection | Prevents silent semantic loss | Rolling upgrades need explicit multi-version support |

All failure behavior is fail closed, consistent with approved Decision 13.15. This makes control-plane correctness and capacity monitoring availability-critical.

## 10. Test-vector impact

### 10.1 Accepted corpus

The accepted corpus remains unchanged:

- 224 unique vectors;
- 59 positive;
- 165 negative;
- `REV-SNAPSHOT-012` remains blocked/parameterized.

No existing expected result is changed by this report. The 16 Phase 2.4F vectors remain proposals.

### 10.2 Additional proposed IDs

These IDs do not collide with the accepted corpus or the 16 earlier Phase 2.4F proposals. They are not added to the corpus.

| Proposed ID | Polarity | Boundary/scenario | Recommended outcome if approved |
|---|---:|---|---|
| `REV-LIMIT-001` | P | Use the exact 303-byte single-line JSON/JCS value in §7.5 as raw JSON, then append exactly 1,048,273 ASCII space bytes after its closing brace, producing 1,048,576 valid UTF-8 raw bytes without changing fields, nesting, members, or tombstone count | Pass size gate; discard the trailing spaces semantically, produce the same 303-byte normalized JCS payload and verified digest as the unpadded input, and continue validation |
| `REV-LIMIT-002` | N | Raw payload 1,048,577 UTF-8 bytes | Reject before parsing |
| `REV-LIMIT-003` | P | Exactly 10,000 valid unique tombstones within byte cap | Accept collection bound |
| `REV-LIMIT-004` | N | 10,001 tombstone elements | Reject before deduplication/sorting |
| `REV-LIMIT-005` | N | Namespace is 257 ASCII bytes | Reject |
| `REV-LIMIT-006` | N | Excess nesting or nested tombstone element | Reject |
| `REV-LIMIT-007` | N | Extra object member causes more than nine total | Reject as unknown/over-member schema |
| `REV-VERSION-001` | P | Version `0` | Accept lower bound |
| `REV-VERSION-002` | P | Version `9007199254740991` | Accept upper bound |
| `REV-VERSION-003` | N | Version `9007199254740992` | Reject out of range |
| `REV-VERSION-004` | N | `1.0`, `1e0`, `-1`, quoted value, or leading-zero token as separate cases | Reject lexical/type violation |
| `REV-TIME-001` | P | `2030-01-01T00:00:00.000Z` | Accept canonical timestamp |
| `REV-TIME-002` | N | Missing, shorter, or excess fractional digits | Reject |
| `REV-TIME-003` | N | Offset or lowercase UTC form | Reject |
| `REV-TIME-004` | N | Leap second, invalid date, or year 0000 | Reject |
| `REV-KID-001` | P | Identifier lengths 1 and 64 at grammar boundaries | Accept |
| `REV-KID-002` | N | Empty or 65-byte identifier | Reject |
| `REV-KID-003` | N | Whitespace, control, or non-ASCII identifier | Reject |
| `REV-KID-004` | P | `Key-A` and `key-a` both present and otherwise valid | Preserve as distinct case-sensitive IDs |
| `REV-CANON-001` | P | Inputs A and B from §7 | Produce the displayed identical 303 bytes and digest |
| `REV-CANON-002` | N | Raw snapshot begins with UTF-8 BOM bytes `EF BB BF` | Reject before JSON parsing; produce no normalized payload or digest |
| `REV-CANON-003` | P | Otherwise valid raw JSON has trailing insignificant JSON whitespace, including a trailing line feed | Accept raw input within the size bound; discard whitespace semantically; normalize and calculate the digest from JCS output only |
| `REV-CANON-004` | N | Envelope digest was calculated over raw JSON bytes—including formatting or permitted whitespace—instead of normalized JCS bytes | Recalculate SHA-256 over JCS output; reject on digest mismatch |

Boundary vectors must be reconsidered if the owner selects different limits or grammar. Proposed positive vectors at maximum size/count need a compact generated description in a future fixture design; this report does not create fixtures.

## 11. Consolidated owner-decision register

| ID | Decision required | Recommendation | Classification/status |
|---|---|---|---|
| R1-01 | Maximum raw payload size | 1,048,576 UTF-8 bytes | Owner approval required |
| R1-02 | Maximum tombstone count | 10,000 | Owner approval required |
| R1-03 | Snapshot tombstone grammar | Reuse approved signing `kid` grammar exactly | Reuse requires owner approval |
| R1-04 | Maximum namespace length/character set | 1–256 visible ASCII bytes | Owner approval required |
| R1-05 | Maximum nesting | 3 container levels; v1 uses 2 | Owner approval required |
| R1-06 | Maximum/member shape | Exactly nine object members in closed v1 | Owner approval required |
| R1-07 | Limit-exceeded behavior | Reject whole snapshot before application | Consistent with approved fail-closed property; exact limits require approval |
| R1-08 | Version range | 0 through `2^53-1`, inclusive | Owner approval required |
| R1-09 | Version lexical form | Unsigned plain decimal integer only; token-level validation | Owner approval required |
| R1-10 | Timestamp form | Exact UTC milliseconds `YYYY-MM-DDTHH:mm:ss.SSSZ` | Owner approval required |
| R1-11 | Leap-second/offset policy | Reject leap seconds and offsets | Owner approval required |
| R1-12 | Duplicate tombstones | Reject before sorting | Owner approval required; `REV-SNAPSHOT-012` remains blocked |
| R1-13 | Set ordering | Ascending unsigned ASCII bytes after validation | Owner approval required |
| R1-14 | Unknown fields | Reject; do not strip | Owner approval required |
| R1-15 | Schema evolution | New exact schema identifier; no fallback/downgrade | Owner approval required |
| R1-16 | Raw JSON encoding | Valid UTF-8 only; reject invalid UTF-8 and UTF-8 BOM | Owner approval required |
| R1-17 | Insignificant JSON whitespace | Permit JSON-defined insignificant whitespace; count it toward raw size but exclude it from semantic payload/JCS digest | Owner approval required |

No owner response is inferred from acceptance of the earlier design proposal or this refinement.

## 12. Remaining contract-freeze blockers

Even if all R1 recommendations are approved, contract freeze still requires:

1. Approval of the complete closed v1 field schema and completeness representation from Phase 2.4F.
2. Approval of every R1 resource, lexical, timestamp, identifier, duplicate, and ordering decision.
3. Exact digest byte-to-text encoding.
4. Exact independently authenticated timestamp-attestation envelope schema, serialization, and authentication profile.
5. Exact heartbeat/lease envelope schema, serialization, and authentication profile.
6. Approved clock skew, clock-health, attestation-age, heartbeat-validity, propagation, and related operational limits.
7. Durable-store, transport, atomic-commit, acknowledgement, restoration, and anti-rollback technology/evidence.
8. Owner-approved language-neutral canonical examples and, in a later authorized phase, independently reproduced cross-language evidence.
9. Final disposition of the existing 22 snapshot/envelope-blocked vectors and any approved proposed vectors.
10. Independent architecture/security review and explicit contract-freeze approval.

## 13. Execution-boundary confirmation

This report is design-only. The four accepted baseline documents and all existing test vectors remain unchanged. No existing vector outcome was modified, and `REV-SNAPSHOT-012` remains blocked/parameterized.

No parser, validator, normalization, hashing, production code, executable fixture, test, benchmark, database operation, migration, schema alteration, signing key, credential, environment change, deployment, publication, commit, branch change, remote change, or other Git operation was performed. The displayed digest was calculated only to verify the exact illustrative bytes required by this report; no repository implementation or fixture was created.

No owner decision was assumed. The assertion contract is not frozen. Phase 2.4G remains unauthorized.

**PHASE 2.4F-R1.1 — CORRECTIONS READY FOR INDEPENDENT REVIEW**
