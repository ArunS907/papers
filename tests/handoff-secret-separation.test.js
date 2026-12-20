'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeOpenAlexWork } = require('../server/services/academic/openAlexService');
const handoff = require('../server/services/academic/classificationHandoff');
const { validateEnvironment, ConfigurationError } = require('../server/config/environment');

const USER = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const NOW = 1000000;
const work = {
  id: 'https://openalex.org/W123',
  title: 'Cellular senescence and molecular mechanisms of aging',
  authorships: [{ author: { display_name: 'Ada Researcher' } }],
  publication_year: 2024,
  doi: 'https://doi.org/10.1234/aging',
  primary_topic: {
    id: 'T123',
    display_name: 'Cellular senescence',
    score: 0.9,
    domain: { id: 'https://openalex.org/domains/1', display_name: 'Life Sciences' },
    field: { id: 'fields/13', display_name: 'Biochemistry, Genetics and Molecular Biology' },
    subfield: { id: 'subfields/1312', display_name: 'Molecular Biology' },
  },
  topics: [],
};
const normalized = normalizeOpenAlexWork(work);
const metadata = { title: normalized.title, authors: [normalized.author], publicationDate: normalized.publicationDate };

test('issueHandoff uses CLASSIFICATION_HANDOFF_SECRET when set and does not sign with SESSION_SECRET', () => {
  const env = {
    SESSION_SECRET: 'session-secret-fixture',
    CLASSIFICATION_HANDOFF_SECRET: 'handoff-secret-fixture',
  };
  const token = handoff.issueHandoff(normalized, USER, { env, now: NOW });
  assert.ok(token);

  // Verifies with CLASSIFICATION_HANDOFF_SECRET alone
  assert.deepEqual(
    handoff.readHandoff(token, USER, metadata, normalized.doi, { secret: env.CLASSIFICATION_HANDOFF_SECRET, now: NOW }),
    normalized.academicClassification,
  );
  // Does NOT verify with SESSION_SECRET alone
  assert.equal(
    handoff.readHandoff(token, USER, metadata, normalized.doi, { secret: env.SESSION_SECRET, now: NOW }),
    undefined,
  );
});

test('readHandoff dual-verifies pre-cutover SESSION_SECRET tokens during transition without breaking expiry', () => {
  const preCutoverEnv = { SESSION_SECRET: 'session-secret-fixture' };
  const transitionEnv = {
    SESSION_SECRET: 'session-secret-fixture',
    CLASSIFICATION_HANDOFF_SECRET: 'handoff-secret-fixture',
  };

  const legacyToken = handoff.issueHandoff(normalized, USER, { env: preCutoverEnv, now: NOW });
  assert.ok(legacyToken);

  // Valid within TTL under transition env
  assert.deepEqual(
    handoff.readHandoff(legacyToken, USER, metadata, normalized.doi, { env: transitionEnv, now: NOW + 1000 }),
    normalized.academicClassification,
  );
  // Expired legacy token still fails closed
  assert.equal(
    handoff.readHandoff(legacyToken, USER, metadata, normalized.doi, { env: transitionEnv, now: NOW + handoff.TTL_MS }),
    undefined,
  );
  // Unknown secret still fails closed
  assert.equal(
    handoff.readHandoff(legacyToken, USER, metadata, normalized.doi, {
      env: { SESSION_SECRET: 'wrong-session', CLASSIFICATION_HANDOFF_SECRET: 'wrong-handoff' },
      now: NOW + 1000,
    }),
    undefined,
  );
});

test('validateEnvironment accepts valid or omitted CLASSIFICATION_HANDOFF_SECRET and rejects blank values', () => {
  const base = {
    MONGODB_URI: 'mongodb://example.invalid/fixture',
    SESSION_SECRET: 'offline-session-secret',
    IDENTITY_PROVIDER: 'development',
    NODE_ENV: 'test',
    DEVELOPMENT_IDENTITY_USER_ID: USER,
  };

  assert.equal(validateEnvironment(base).identityProvider, 'development');
  assert.equal(
    validateEnvironment({ ...base, CLASSIFICATION_HANDOFF_SECRET: 'separate-handoff-secret' }).identityProvider,
    'development',
  );

  for (const bad of ['', '   ', 123]) {
    assert.throws(
      () => validateEnvironment({ ...base, CLASSIFICATION_HANDOFF_SECRET: bad }),
      err => err instanceof ConfigurationError && err.message.includes('CLASSIFICATION_HANDOFF_SECRET'),
    );
  }
});
