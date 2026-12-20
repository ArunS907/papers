/**
 * NON-PRODUCTION PROTOTYPE — Phase 2.4G Task 1 (R1)
 *
 * Isolated structural validator for CogniShelf revocation snapshot v1.
 * Implements ONLY the owner-approved structural decisions:
 *   - OD-01: Exact schema identifier "cognishelf.revocation-snapshot.v1"
 *   - OD-02: Exact closed v1 payload member names, types, nesting, and required-field set
 *   - OD-03: Reject unknown members and unsupported schemas; no fallback, stripping, or coercion
 *   - OD-25: completeness.kind === "full"
 *   - OD-26: completeness.scope === "permanent-signing-key-tombstones"
 *   - OD-27: completeness.throughVersion === authoritativeVersion
 *   - OD-28: Declared complete permanent-tombstone set meaning through authoritativeVersion
 *
 * PARSED-OBJECT BOUNDARY (R2):
 *   - This validator accepts an already-parsed JavaScript object; it does NOT parse raw JSON bytes.
 *   - It CANNOT detect duplicate JSON member names already discarded by a JSON parser.
 *   - It does NOT validate UTF-8, BOM, whitespace, raw byte limits, or parser resource limits.
 *   - It must NOT be described as a complete raw JSON validator.
 *
 * OD-28 DECLARATION VS PROOF (R1):
 *   - `declaredCompletenessMeaning` describes ONLY what the snapshot declares structurally.
 *   - Structural validation CANNOT prove that `permanentTombstones` actually contains every
 *     authoritative tombstone in the namespace.
 *   - Authoritative completeness requires independently authenticated authoritative state and
 *     the approved revocation-control protocol.
 *
 * NOT PRODUCTION CODE. NOT CONTRACT-FROZEN.
 * Passing this validator does NOT establish freshness, authority, digest validity, or safety to apply.
 */

'use strict';

const SNAPSHOT_SCHEMA_V1 = 'cognishelf.revocation-snapshot.v1';
const COMPLETENESS_KIND_FULL = 'full';
const COMPLETENESS_SCOPE_PERMANENT_TOMBSTONES = 'permanent-signing-key-tombstones';

const TOP_LEVEL_MEMBERS = Object.freeze([
  'schema',
  'issuerNamespace',
  'authoritativeVersion',
  'completeness',
  'authoritativeGeneratedAt',
  'permanentTombstones',
]);

const COMPLETENESS_MEMBERS = Object.freeze([
  'kind',
  'scope',
  'throughVersion',
]);

/**
 * Explicit boundary marker for unresolved Phase 2.4G decisions and parsed-object limits.
 * None of these rules are implemented or enforced by this prototype.
 */
const UNRESOLVED_POLICY_BOUNDARIES = Object.freeze({
  'PARSED_OBJECT_INPUT': 'BOUNDARY: Accepts already-parsed JS object only; does not parse raw JSON bytes, detect duplicate JSON keys discarded by JSON.parse, or enforce raw JSON/parser limits',
  'OD-04': 'UNRESOLVED: Raw UTF-8, BOM, and whitespace policy not enforced here',
  'OD-05': 'UNRESOLVED: Raw snapshot byte size limit not enforced here',
  'OD-06': 'UNRESOLVED: Tombstone element count limit not enforced here',
  'OD-07': 'UNRESOLVED: Tombstone kid lexical grammar not enforced here',
  'OD-08': 'UNRESOLVED: issuerNamespace grammar and byte bounds not enforced here',
  'OD-09': 'UNRESOLVED: General parser depth/member limits not enforced beyond closed v1 shape',
  'OD-10': 'UNRESOLVED: authoritativeVersion lexical grammar and safe-integer range not enforced here (only finite JS number check)',
  'OD-11': 'UNRESOLVED: authoritativeGeneratedAt UTC-millisecond format not enforced here',
  'OD-12': 'UNRESOLVED: Duplicate tombstone handling (REV-SNAPSHOT-012) remains unresolved; duplicates are neither rejected nor deduplicated',
  'OD-13': 'UNRESOLVED: Tombstone set sorting and normalization not performed here',
  'OD-14': 'UNRESOLVED: payloadDigest text encoding and JCS/SHA-256 computation not performed here',
  'OD-15': 'UNRESOLVED: Timestamp-attestation envelope not validated here',
  'OD-16': 'UNRESOLVED: Heartbeat/lease envelope not validated here',
  'OD-17-21_OD-24_TI-04A_TI-05A': 'UNRESOLVED: Freshness, skew, clock health, propagation SLO, trust profile, transport, store, and acknowledgement protocol not implemented',
});

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}

function validateClosedObjectShape(obj, requiredMembers, label, errors) {
  const keys = Object.keys(obj);
  const requiredSet = new Set(requiredMembers);

  for (const member of requiredMembers) {
    if (!Object.prototype.hasOwnProperty.call(obj, member)) {
      errors.push(`${label}: missing required member "${member}"`);
    }
  }

  for (const key of keys) {
    if (!requiredSet.has(key)) {
      errors.push(`${label}: unknown member "${key}"`);
    }
  }
}

/**
 * Validate the approved closed v1 structural rules on an already-parsed JSON value.
 * Never mutates, strips, coerces, sorts, deduplicates, or falls back.
 *
 * @param {unknown} input
 * @returns {{
 *   valid: boolean,
 *   errors: string[],
 *   schema: string | null,
 *   declaredCompletenessMeaning: string | null,
 *   fresh: false,
 *   authoritative: false,
 *   safeToApply: false,
 *   unresolvedBoundaries: typeof UNRESOLVED_POLICY_BOUNDARIES
 * }}
 */
function validateSnapshotV1Structure(input) {
  const errors = [];

  if (!isPlainObject(input)) {
    errors.push('snapshot: top-level value must be a JSON object');
    return {
      valid: false,
      errors,
      schema: null,
      declaredCompletenessMeaning: null,
      fresh: false,
      authoritative: false,
      safeToApply: false,
      unresolvedBoundaries: UNRESOLVED_POLICY_BOUNDARIES,
    };
  }

  // OD-02 & OD-03: Exact closed top-level member set
  validateClosedObjectShape(input, TOP_LEVEL_MEMBERS, 'snapshot', errors);

  // OD-01 & OD-03: Exact schema identifier; reject unsupported schemas without fallback
  if (Object.prototype.hasOwnProperty.call(input, 'schema')) {
    if (typeof input.schema !== 'string') {
      errors.push('snapshot.schema: must be a string');
    } else if (input.schema !== SNAPSHOT_SCHEMA_V1) {
      errors.push(`snapshot.schema: unsupported schema identifier "${input.schema}"`);
    }
  }

  // OD-02: Broad JSON value types for remaining top-level members
  if (Object.prototype.hasOwnProperty.call(input, 'issuerNamespace') && typeof input.issuerNamespace !== 'string') {
    errors.push('snapshot.issuerNamespace: must be a string');
  }

  // Intentional prototype limitation (OD-10 unresolved): broad finite-number check only.
  if (
    Object.prototype.hasOwnProperty.call(input, 'authoritativeVersion') &&
    (typeof input.authoritativeVersion !== 'number' || !Number.isFinite(input.authoritativeVersion))
  ) {
    errors.push('snapshot.authoritativeVersion: must be a finite number');
  }

  if (Object.prototype.hasOwnProperty.call(input, 'authoritativeGeneratedAt') && typeof input.authoritativeGeneratedAt !== 'string') {
    errors.push('snapshot.authoritativeGeneratedAt: must be a string');
  }

  if (Object.prototype.hasOwnProperty.call(input, 'permanentTombstones')) {
    if (!Array.isArray(input.permanentTombstones)) {
      errors.push('snapshot.permanentTombstones: must be an array');
    } else {
      for (let i = 0; i < input.permanentTombstones.length; i += 1) {
        if (typeof input.permanentTombstones[i] !== 'string') {
          errors.push(`snapshot.permanentTombstones[${i}]: must be a string`);
        }
      }
    }
  }

  // OD-02, OD-03, OD-25, OD-26, OD-27: Nested completeness object
  if (Object.prototype.hasOwnProperty.call(input, 'completeness')) {
    const completeness = input.completeness;
    if (!isPlainObject(completeness)) {
      errors.push('snapshot.completeness: must be a JSON object');
    } else {
      validateClosedObjectShape(completeness, COMPLETENESS_MEMBERS, 'snapshot.completeness', errors);

      // OD-25: completeness.kind === "full"
      if (Object.prototype.hasOwnProperty.call(completeness, 'kind')) {
        if (typeof completeness.kind !== 'string') {
          errors.push('snapshot.completeness.kind: must be a string');
        } else if (completeness.kind !== COMPLETENESS_KIND_FULL) {
          errors.push(`snapshot.completeness.kind: must equal "${COMPLETENESS_KIND_FULL}"`);
        }
      }

      // OD-26: completeness.scope === "permanent-signing-key-tombstones"
      if (Object.prototype.hasOwnProperty.call(completeness, 'scope')) {
        if (typeof completeness.scope !== 'string') {
          errors.push('snapshot.completeness.scope: must be a string');
        } else if (completeness.scope !== COMPLETENESS_SCOPE_PERMANENT_TOMBSTONES) {
          errors.push(`snapshot.completeness.scope: must equal "${COMPLETENESS_SCOPE_PERMANENT_TOMBSTONES}"`);
        }
      }

      // OD-02 & OD-27: completeness.throughVersion type and exact equality with authoritativeVersion
      if (Object.prototype.hasOwnProperty.call(completeness, 'throughVersion')) {
        if (typeof completeness.throughVersion !== 'number' || !Number.isFinite(completeness.throughVersion)) {
          errors.push('snapshot.completeness.throughVersion: must be a finite number');
        } else if (
          typeof input.authoritativeVersion === 'number' &&
          Number.isFinite(input.authoritativeVersion) &&
          completeness.throughVersion !== input.authoritativeVersion
        ) {
          errors.push('snapshot.completeness.throughVersion: must equal snapshot.authoritativeVersion');
        }
      }
    }
  }

  const valid = errors.length === 0;
  return {
    valid,
    errors,
    schema: valid ? SNAPSHOT_SCHEMA_V1 : null,
    // OD-28: Describes ONLY what the snapshot declares structurally.
    // Does NOT prove that permanentTombstones is actually complete; authoritative completeness
    // requires independently authenticated authoritative state and the revocation-control protocol.
    declaredCompletenessMeaning: valid ? 'declares-full-permanent-signing-key-tombstone-set-through-authoritative-version' : null,
    fresh: false,
    authoritative: false,
    safeToApply: false,
    unresolvedBoundaries: UNRESOLVED_POLICY_BOUNDARIES,
  };
}

module.exports = {
  SNAPSHOT_SCHEMA_V1,
  COMPLETENESS_KIND_FULL,
  COMPLETENESS_SCOPE_PERMANENT_TOMBSTONES,
  TOP_LEVEL_MEMBERS,
  COMPLETENESS_MEMBERS,
  UNRESOLVED_POLICY_BOUNDARIES,
  validateSnapshotV1Structure,
};
