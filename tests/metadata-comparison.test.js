// Pure fixtures only: node --test tests/metadata-comparison.test.js
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { compareMetadata, validateManualMetadata, InvalidManualMetadataError } = require('../server/services/academic/metadataComparison');

const TITLE = 'Single dose creatine improves cognitive performance and induces changes in cerebral high energy phosphates during sleep deprivation';
const candidate = { title: TITLE, authors: ['Ali Gordji-Nejad'], publicationDate: '2024-02-28' };

for (const [label, a, b, expected] of [
  ['exact title', TITLE, TITLE, 'match'],
  ['case and punctuation', TITLE.toUpperCase() + '.', TITLE, 'match'],
  ['repeated whitespace', TITLE.replaceAll(' ', ' \t\n '), TITLE, 'match'],
  ['typographic quotes and dashes', 'Researchers’ “high-energy” findings — in sleep', 'Researchers high energy findings in sleep', 'match'],
  ['Unicode compatibility', 'Ａttention Is All You Need', 'Attention is all you need', 'match'],
  ['Unicode composition', 'Café research improves human sleep quality', 'Cafe\u0301 research improves human sleep quality', 'match'],
  ['formatting', TITLE.replace('high energy', 'high-energy'), TITLE, 'match'],
  ['truncated', 'Single dose creatine improves cognitive performance', TITLE, 'insufficient'],
  ['moderately similar', 'Repeated dose creatine changes cognitive performance during ordinary daytime activities', TITLE, 'insufficient'],
  ['unrelated', 'Marine ecosystems respond to ocean temperature gradients', TITLE, 'conflict'],
  ['generic short', 'An introduction', 'An introduction', 'insufficient'],
  ['short but specific', 'Deep Learning', 'Deep Learning', 'insufficient'],
  ['reordered words', 'Sleep improves learning after exercise', 'Exercise improves learning after sleep', 'insufficient'],
  ['changed negation', TITLE.replace('improves', 'does not improve'), TITLE, 'insufficient'],
  ['changed number', 'A 10 mg dose improves human sleep', 'A 20 mg dose improves human sleep', 'insufficient'],
  ['mathematical symbols', 'A + B improves human sleep quality', 'A - B improves human sleep quality', 'insufficient'],
  ['threshold exactly 0.20', 'Alpha beta gamma delta epsilon', 'Alpha zeta theta kappa lambda', 'insufficient'],
  ['below 0.20', 'Alpha beta gamma delta epsilon omega', 'Alpha zeta theta kappa lambda sigma', 'conflict']
]) {
  test(`title: ${label}`, () => {
    const result = compareMetadata({ title: a }, { title: b });
    assert.equal(result.fields.title.status, expected);
    assert.equal(result.status, expected === 'match' ? 'consistent' : expected);
    assert.ok(result.fields.title.score >= 0 && result.fields.title.score <= 1);
  });
}

for (const [label, manual, remote, status, matchedCount] of [
  ['exact', ['Ali Gordji-Nejad'], ['Ali Gordji-Nejad'], 'match', 1],
  ['order', ['Ada Lovelace', 'Grace Hopper'], ['Grace Hopper', 'Ada Lovelace'], 'match', 2],
  ['family first', ['Gordji-Nejad, Ali'], ['Ali Gordji-Nejad'], 'match', 1],
  ['family first on candidate', ['Ali Gordji-Nejad'], ['Gordji Nejad, Ali'], 'match', 1],
  ['initial', ['A. Gordji-Nejad'], ['Ali Gordji-Nejad'], 'match', 1],
  ['spaced compound surname', ['Ali Gordji Nejad'], ['Ali Gordji-Nejad'], 'match', 1],
  ['different compound surname', ['Ali Smith-Jones'], ['Ali Brown-Jones'], 'insufficient', 0],
  ['accent/case/spacing', [' JOSÉ  García '], ['Jose Garcia'], 'match', 1],
  ['partial overlap', ['Ada Lovelace', 'Alan Turing'], ['Grace Hopper', 'Ada Lovelace'], 'match', 1],
  ['no overlap', ['Ada Lovelace'], ['Grace Hopper'], 'conflict', 0],
  ['common first name only', ['John Smith'], ['John Brown'], 'conflict', 0],
  ['same surname different given name', ['John Smith'], ['Jane Smith'], 'insufficient', 0],
  ['initial only', ['A.'], ['Ali Gordji-Nejad'], 'insufficient', 0],
  ['first name only', ['Ali'], ['Ali Gordji-Nejad'], 'insufficient', 0],
  ['surname only cannot infer role', ['Gordji-Nejad,'], ['Ali Gordji-Nejad'], 'insufficient', 0],
  ['et al.', ['Vaswani et al.'], ['Ashish Vaswani'], 'insufficient', 0],
  ['missing manual', [], ['Ali Gordji-Nejad'], 'missing', 0],
  ['missing candidate', ['Ali Gordji-Nejad'], [], 'missing', 0]
]) {
  test(`authors: ${label}`, () => {
    const result = compareMetadata({ title: TITLE, authors: manual }, { ...candidate, authors: remote });
    assert.deepEqual(result.fields.authors, { status, matchedCount });
    assert.equal(result.status, ['match', 'missing'].includes(status) ? 'consistent' : status);
  });
}

for (const [label, manual, remote, status] of [
  ['exact year', '2024', '2024', 'match'],
  ['year versus full date', '2024', '2024-02-28', 'match'],
  ['full date versus year', '2024-02-29', '2024', 'match'],
  ['free text with year', 'February 2024', '2024', 'match'],
  ['missing manual', '', '2024', 'missing'],
  ['missing candidate', '2024', '', 'missing'],
  ['one-year gap', '2023', '2024', 'insufficient'],
  ['large gap', '2018', '2024', 'conflict'],
  ['unrecognized', 'unknown date', '2024', 'insufficient'],
  ['year range', '2023/2024', '2024', 'insufficient'],
  ['invalid leap day', '2023-02-29', '2023', 'insufficient'],
  ['invalid month', '2024-13', '2024', 'insufficient'],
  ['five digits', '12024', '2024', 'insufficient'],
  ['year embedded in identifier', 'item2024abc', '2024', 'insufficient']
]) {
  test(`year: ${label}`, () => {
    const result = compareMetadata({ title: TITLE, publicationDate: manual }, { ...candidate, publicationDate: remote });
    assert.equal(result.fields.publicationYear.status, status);
    assert.equal(result.status, ['match', 'missing'].includes(status) ? 'consistent' : status);
    if (label === 'one-year gap') assert.deepEqual(result.reasons, ['publication_year_close']);
  });
}

test('decision matrix: strong title only, optional corroboration, and all contradictions stay visible', () => {
  for (const manual of [{ title: TITLE }, { title: TITLE, authors: candidate.authors },
    { title: TITLE, publicationDate: '2024' }, candidate]) {
    assert.equal(compareMetadata(manual, candidate).status, 'consistent');
    assert.deepEqual(compareMetadata(manual, candidate).reasons, []);
  }
  const conflict = compareMetadata({ title: TITLE, authors: ['Ada Lovelace'], publicationDate: '2000' }, candidate);
  assert.equal(conflict.status, 'conflict');
  assert.deepEqual(conflict.reasons, ['author_mismatch', 'publication_year_mismatch']);
  const insufficient = compareMetadata({ authors: candidate.authors, publicationDate: '2024' }, candidate);
  assert.equal(insufficient.status, 'insufficient');
  assert.deepEqual(insufficient.reasons, ['insufficient_manual_metadata']);
  assert.equal(compareMetadata({}, candidate).status, 'insufficient');
  assert.equal(compareMetadata({ title: TITLE }, {}).status, 'insufficient');
  assert.equal(compareMetadata({ title: 'Introduction', authors: candidate.authors, publicationDate: '2024' },
    { ...candidate, title: 'Introduction' }).status, 'insufficient');
});

test('validation rejects wrong types, oversize values, nested data, operators and suspicious keys', () => {
  for (const value of [null, [], 'text', 1, { title: 5 }, { title: null }, { title: {} },
    { title: 'x'.repeat(2001) }, { authors: 'Ali Gordji-Nejad' }, { authors: [null] },
    { authors: [{}] }, { authors: [['Nested']] }, { authors: Array(51).fill('Name') },
    { authors: ['x'.repeat(201)] }, { publicationDate: 2024 }, { publicationDate: {} },
    { publicationDate: 'x'.repeat(65) }, { title: '\u0000' }, { author: 'Unexpected alias' },
    { notes: 'Unexpected' }, { $set: { title: 'Nested' } }, { 'title.x': 'Nested' },
    { constructor: {} }, { prototype: {} }, JSON.parse('{"__proto__":{"polluted":true}}'),
    Object.create({ title: TITLE })]) {
    assert.throws(() => validateManualMetadata(value), InvalidManualMetadataError);
    assert.throws(() => compareMetadata(value, candidate), InvalidManualMetadataError);
  }
  for (const value of [{}, { title: '', authors: [], publicationDate: '' },
    { title: 'x'.repeat(2000), authors: Array(50).fill('x'.repeat(200)), publicationDate: 'x'.repeat(64) }]) {
    assert.doesNotThrow(() => validateManualMetadata(value));
  }
  assert.equal({}.polluted, undefined);
});

test('unusable or oversized candidate fields are insufficient, never silently truncated', () => {
  for (const remote of [{ ...candidate, title: 'x'.repeat(2001) }, { ...candidate, title: {} },
    { ...candidate, authors: Array(51).fill('Ali Gordji-Nejad') }, { ...candidate, authors: [5] },
    { ...candidate, publicationDate: {} }, { ...candidate, publicationDate: 'x'.repeat(65) }]) {
    assert.equal(compareMetadata(candidate, remote).status, 'insufficient');
  }
});

test('comparison is deterministic and leaves deeply frozen inputs unchanged', () => {
  const manual = Object.freeze({ title: TITLE, authors: Object.freeze(['A. Gordji-Nejad']), publicationDate: '2023' });
  const remote = Object.freeze({ ...candidate, authors: Object.freeze([...candidate.authors]) });
  const before = JSON.stringify([manual, remote]);
  const result = compareMetadata(manual, remote);
  assert.deepEqual(compareMetadata(manual, remote), result);
  assert.equal(JSON.stringify([manual, remote]), before);
  assert.equal(result.status, 'insufficient');
  assert.doesNotMatch(JSON.stringify(result), /gordji|creatine/i);
});
