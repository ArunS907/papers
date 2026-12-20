/**
 * NON-PRODUCTION PROTOTYPE TESTS — Phase 2.4G Task 1 (R1)
 *
 * Tests ONLY the owner-approved structural rules (OD-01, OD-02, OD-03, OD-25, OD-26, OD-27, OD-28).
 * Does NOT claim coverage of unresolved OD-04..OD-24, TI-*, or the 224-vector corpus.
 */

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  SNAPSHOT_SCHEMA_V1,
  COMPLETENESS_KIND_FULL,
  COMPLETENESS_SCOPE_PERMANENT_TOMBSTONES,
  UNRESOLVED_POLICY_BOUNDARIES,
  validateSnapshotV1Structure,
} = require('../prototypes/revocation-snapshot-v1/snapshotValidator');

function makeValidSnapshot(overrides = {}) {
  return {
    schema: SNAPSHOT_SCHEMA_V1,
    issuerNamespace: 'cognishelf-parent-dev',
    authoritativeVersion: 42,
    completeness: {
      kind: COMPLETENESS_KIND_FULL,
      scope: COMPLETENESS_SCOPE_PERMANENT_TOMBSTONES,
      throughVersion: 42,
    },
    authoritativeGeneratedAt: '2026-12-03T00:00:00.000Z',
    permanentTombstones: ['key-b', 'key-a'],
    ...overrides,
  };
}

test('accepts valid structural v1 example and exposes declared completeness & unresolved boundaries without claiming proof or safety', () => {
  const input = makeValidSnapshot();
  const originalTombstones = [...input.permanentTombstones];

  const result = validateSnapshotV1Structure(input);

  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
  assert.equal(result.schema, SNAPSHOT_SCHEMA_V1);
  // R1: declaredCompletenessMeaning describes only the snapshot's declaration, not authoritative proof
  assert.equal(result.declaredCompletenessMeaning, 'declares-full-permanent-signing-key-tombstone-set-through-authoritative-version');
  assert.equal(result.completenessMeaning, undefined);
  assert.equal(result.fresh, false);
  assert.equal(result.authoritative, false);
  assert.equal(result.safeToApply, false);
  assert.equal(result.unresolvedBoundaries, UNRESOLVED_POLICY_BOUNDARIES);
  // Must not sort or normalize tombstones (OD-13 unresolved)
  assert.deepEqual(input.permanentTombstones, originalTombstones);
});

test('documents parsed-object boundary and rejects raw JSON string input', () => {
  const rawJson = JSON.stringify(makeValidSnapshot());
  const result = validateSnapshotV1Structure(rawJson);

  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.includes('top-level value must be a JSON object')));
  assert.match(result.unresolvedBoundaries.PARSED_OBJECT_INPUT, /already-parsed JS object only/);
  assert.match(result.unresolvedBoundaries.PARSED_OBJECT_INPUT, /duplicate JSON keys/);
});

test('rejects wrong schema identifier and unsupported schemas without fallback', () => {
  for (const schema of ['cognishelf.revocation-snapshot.v2', 'wrong-schema', '']) {
    const result = validateSnapshotV1Structure(makeValidSnapshot({ schema }));
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((e) => e.includes('unsupported schema identifier')));
  }
});

test('rejects missing required top-level member', () => {
  for (const member of [
    'schema',
    'issuerNamespace',
    'authoritativeVersion',
    'completeness',
    'authoritativeGeneratedAt',
    'permanentTombstones',
  ]) {
    const input = makeValidSnapshot();
    delete input[member];
    const result = validateSnapshotV1Structure(input);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((e) => e.includes(`missing required member "${member}"`)));
  }
});

test('rejects missing completeness object explicitly', () => {
  const input = makeValidSnapshot();
  delete input.completeness;
  const result = validateSnapshotV1Structure(input);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.includes('missing required member "completeness"')));
});

test('rejects unknown top-level member without stripping', () => {
  const input = makeValidSnapshot({ extraField: 'unexpected' });
  const result = validateSnapshotV1Structure(input);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.includes('snapshot: unknown member "extraField"')));
  assert.equal(input.extraField, 'unexpected');
});

test('rejects unknown nested completeness member without stripping', () => {
  const input = makeValidSnapshot({
    completeness: {
      kind: COMPLETENESS_KIND_FULL,
      scope: COMPLETENESS_SCOPE_PERMANENT_TOMBSTONES,
      throughVersion: 42,
      extraNested: true,
    },
  });
  const result = validateSnapshotV1Structure(input);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.includes('snapshot.completeness: unknown member "extraNested"')));
});

test('rejects incorrect broad field types without coercion', () => {
  assert.equal(validateSnapshotV1Structure(null).valid, false);
  assert.equal(validateSnapshotV1Structure([]).valid, false);
  assert.equal(validateSnapshotV1Structure(makeValidSnapshot({ schema: 123 })).valid, false);
  assert.equal(validateSnapshotV1Structure(makeValidSnapshot({ issuerNamespace: 123 })).valid, false);
  assert.equal(validateSnapshotV1Structure(makeValidSnapshot({ authoritativeVersion: '42' })).valid, false);
  assert.equal(validateSnapshotV1Structure(makeValidSnapshot({ authoritativeVersion: Number.NaN })).valid, false);
  assert.equal(validateSnapshotV1Structure(makeValidSnapshot({ authoritativeGeneratedAt: 1700000000 })).valid, false);
  assert.equal(validateSnapshotV1Structure(makeValidSnapshot({ permanentTombstones: 'key-a' })).valid, false);
  assert.equal(validateSnapshotV1Structure(makeValidSnapshot({ permanentTombstones: [123] })).valid, false);
  assert.equal(validateSnapshotV1Structure(makeValidSnapshot({ completeness: 'full' })).valid, false);
  assert.equal(
    validateSnapshotV1Structure(
      makeValidSnapshot({
        completeness: {
          kind: COMPLETENESS_KIND_FULL,
          scope: COMPLETENESS_SCOPE_PERMANENT_TOMBSTONES,
          throughVersion: '42',
        },
      }),
    ).valid,
    false,
  );
});

test('rejects incorrect completeness.kind (OD-25)', () => {
  for (const kind of ['delta', 'partial', 'FULL', '']) {
    const result = validateSnapshotV1Structure(
      makeValidSnapshot({
        completeness: {
          kind,
          scope: COMPLETENESS_SCOPE_PERMANENT_TOMBSTONES,
          throughVersion: 42,
        },
      }),
    );
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((e) => e.includes('snapshot.completeness.kind')));
  }
});

test('rejects incorrect completeness.scope (OD-26)', () => {
  for (const scope of ['all-keys', 'temporary-tombstones', '']) {
    const result = validateSnapshotV1Structure(
      makeValidSnapshot({
        completeness: {
          kind: COMPLETENESS_KIND_FULL,
          scope,
          throughVersion: 42,
        },
      }),
    );
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((e) => e.includes('snapshot.completeness.scope')));
  }
});

test('rejects throughVersion mismatch (OD-27)', () => {
  const result = validateSnapshotV1Structure(
    makeValidSnapshot({
      authoritativeVersion: 42,
      completeness: {
        kind: COMPLETENESS_KIND_FULL,
        scope: COMPLETENESS_SCOPE_PERMANENT_TOMBSTONES,
        throughVersion: 41,
      },
    }),
  );
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.includes('must equal snapshot.authoritativeVersion')));
});

test('does not silently reject or deduplicate duplicate tombstones (OD-12 remains unresolved)', () => {
  const input = makeValidSnapshot({ permanentTombstones: ['key-a', 'key-a'] });
  const result = validateSnapshotV1Structure(input);
  assert.equal(result.valid, true);
  assert.deepEqual(input.permanentTombstones, ['key-a', 'key-a']);
  assert.match(result.unresolvedBoundaries['OD-12'], /UNRESOLVED/);
});

// R3: Intentional prototype limitations demonstrating that OD-10 lexical grammar and range remain unresolved.
// These are NOT approved contract behavior; once OD-10 is approved, fractional and negative versions must be rejected.
test('demonstrates unresolved OD-10 boundary: accepts equal fractional version as intentional prototype limitation', () => {
  const result = validateSnapshotV1Structure(
    makeValidSnapshot({
      authoritativeVersion: 1.5,
      completeness: {
        kind: COMPLETENESS_KIND_FULL,
        scope: COMPLETENESS_SCOPE_PERMANENT_TOMBSTONES,
        throughVersion: 1.5,
      },
    }),
  );
  assert.equal(result.valid, true);
  assert.match(result.unresolvedBoundaries['OD-10'], /UNRESOLVED/);
});

test('demonstrates unresolved OD-10 boundary: accepts equal negative version as intentional prototype limitation', () => {
  const result = validateSnapshotV1Structure(
    makeValidSnapshot({
      authoritativeVersion: -1,
      completeness: {
        kind: COMPLETENESS_KIND_FULL,
        scope: COMPLETENESS_SCOPE_PERMANENT_TOMBSTONES,
        throughVersion: -1,
      },
    }),
  );
  assert.equal(result.valid, true);
  assert.match(result.unresolvedBoundaries['OD-10'], /UNRESOLVED/);
});
