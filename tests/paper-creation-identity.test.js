// Mock models only: no database, application startup, credentials, or network.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const doiTools = require('../server/services/academic/doi');
const comparison = require('../server/services/academic/metadataComparison');
const identity = require('../server/services/academic/paperIdentity');

const DOI = '10.1038/s41598-024-54249-9';
const body = { title: 'Single dose creatine improves cognitive performance during sleep deprivation',
  author: 'Ali Gordji-Nejad', publicationDate: '2024', doi: DOI,
  category: 'Test', readingStatus: 'in-progress', tags: 'one, two', notes: 'Private',
  url: 'https://example.com/', abstract: 'Manual abstract' };
const shared = { _id: 'paper-a', title: body.title, authors: [body.author], publicationDate: '2024-02-28',
  doi: DOI, abstract: 'Existing abstract', source: 'manual' };
const plain = value => JSON.parse(JSON.stringify(value));

function fixture(records = [], options = {}) {
  const papers = records.map(record => Object.freeze({ ...record, authors: Object.freeze([...record.authors]) }));
  const queries = [], paperWrites = [], entryWrites = [], entries = [];
  const dependencies = {
    '../services/academic/doi': doiTools,
    '../services/academic/metadataComparison': comparison,
    '../services/academic/paperIdentity': identity,
    '../services/academic/academicSearchService': {},
    '../models/Paper': {
      find(query) {
        queries.push(plain(query));
        assert.deepEqual(Object.keys(query), ['doi'], 'No title/source fallback');
        assert.equal(typeof query.doi, 'string');
        return { async sort(order) {
          assert.deepEqual(plain(order), { _id: 1 });
          if (options.lookupError) throw options.lookupError;
          return papers.filter(paper => paper.doi === query.doi).sort((a, b) => a._id.localeCompare(b._id));
        } };
      },
      async create(data) {
        paperWrites.push(plain(data));
        if (options.paperError) throw options.paperError;
        const paper = Object.freeze({ ...data, _id: `new-${papers.length}` });
        papers.push(paper); return paper;
      }
    },
    '../models/UserPaper': {
      async findOne(query) {
        return entries.find(entry => entry.userId === query.userId && entry.paperId === query.paperId) ||
          (options.duplicate ? { _id: 'private-existing-id' } : null);
      },
      async create(data) {
        entryWrites.push(plain(data));
        if (options.entryError) throw options.entryError;
        const entry = { ...data, _id: `entry-${entries.length}` }; entries.push(entry); return entry;
      }
    }
  };
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../server/controllers/paperController.js'), 'utf8'), {
    module, exports: module.exports, console: { error() {} }, require(name) {
      assert.ok(Object.hasOwn(dependencies, name), `Unexpected dependency ${name}`); return dependencies[name];
    }
  });
  async function create(input = body, user = 'owner') {
    const res = { code: 200, status(code) { this.code = code; return this; }, json(data) { this.body = plain(data); return this; } };
    await module.exports.createPaper({ body: input, user: { _id: user } }, res); return res;
  }
  return { create, papers, queries, paperWrites, entryWrites, entries };
}

for (const doi of [DOI, `doi:${DOI.toUpperCase()}`, ` https://doi.org/${DOI.toUpperCase()} `, `http://dx.doi.org/${DOI}`]) {
  test(`compatible DOI variant reuses unchanged shared record: ${doi}`, async () => {
    const f = fixture([shared]); const before = plain(f.papers);
    const res = await f.create({ ...body, doi });
    assert.equal(res.code, 201); assert.equal(res.body.paperId, shared._id);
    assert.deepEqual(f.queries, [{ doi: DOI }]); assert.equal(f.paperWrites.length, 0);
    assert.deepEqual(plain(f.papers), before); assert.equal(f.entryWrites.length, 1);
  });
}

test('new DOI is normalized before storage; supplied ownership and academic extras are not assigned', async () => {
  const f = fixture();
  const res = await f.create({ ...body, doi: `doi:${DOI.toUpperCase()}`, userId: 'victim', paperId: 'injected',
    citationCount: 500, journal: 'injected', isAdmin: true, source: 'manual' });
  assert.equal(res.code, 201); assert.equal(f.paperWrites[0].doi, DOI);
  assert.equal(f.entryWrites[0].userId, 'owner'); assert.equal(f.entryWrites[0].paperId, 'new-0');
  for (const key of ['userId', 'paperId', 'citationCount', 'journal', 'isAdmin', 'externalId']) assert.equal(Object.hasOwn(f.paperWrites[0], key), false);
});

for (const [field, value] of [
  ['title', 'Medieval pottery fragments reveal ancient agricultural trading networks'],
  ['author', 'Ada Lovelace'], ['publicationDate', '1990']
]) test(`same DOI with conflicting ${field} rejects without any mutation or private metadata`, async () => {
  const f = fixture([shared]); const res = await f.create({ ...body, [field]: value });
  assert.equal(res.code, 409);
  assert.deepEqual(res.body, { code: 'SHARED_DOI_METADATA_CONFLICT',
    error: 'This DOI is already associated with conflicting shared metadata. Correct or remove the DOI before saving.' });
  assert.equal(f.paperWrites.length, 0); assert.equal(f.entryWrites.length, 0);
  assert.deepEqual(plain(f.papers), [shared]);
});

test('Mongoose-like document prototypes still supply comparison evidence', () => {
  class Document { constructor() { Object.assign(this, shared); } }
  assert.equal(identity.hasMetadataConflict({ title: body.title, authors: ['Ada Lovelace'], publicationDate: '2024' }, new Document()), true);
});

for (const override of [{ publicationDate: '2025' }, { author: 'Unknown' }, { publicationDate: '' }]) {
  test(`insufficient evidence permits unchanged DOI reuse: ${JSON.stringify(override)}`, async () => {
    const f = fixture([shared]); assert.equal((await f.create({ ...body, ...override })).code, 201);
    assert.equal(f.paperWrites.length, 0); assert.equal(f.entryWrites[0].paperId, shared._id);
  });
}

test('DOI submission never falls back to matching title with a different or absent DOI', async () => {
  const f = fixture([{ ...shared, doi: '10.1234/other' }, { ...shared, _id: 'paper-b', doi: undefined }]);
  const res = await f.create(); assert.equal(res.code, 201); assert.equal(f.paperWrites.length, 1);
  assert.equal(res.body.paperId, 'new-2'); assert.deepEqual(f.queries, [{ doi: DOI }]);
});

for (const record of [shared, { ...shared, doi: undefined }, { ...shared, doi: '', authors: ['Ada Lovelace'] },
  { ...shared, doi: null, publicationDate: '1990' }]) {
  test(`DOI-free creation stays separate from title match: ${JSON.stringify(record)}`, async () => {
    const f = fixture([record]); const { doi, ...input } = body;
    const res = await f.create(input); assert.equal(res.code, 201); assert.equal(res.body.paperId, 'new-1');
    assert.deepEqual(f.queries, []); assert.equal(Object.hasOwn(f.paperWrites[0], 'doi'), false);
  });
}

test('regex-like DOI-free title is literal metadata, never a database regex', async () => {
  const f = fixture([shared]); assert.equal((await f.create({ ...body, doi: '', title: '.*(a+)+$' })).code, 201);
  assert.deepEqual(f.queries, []); assert.equal(f.paperWrites[0].title, '.*(a+)+$');
});

test('all canonical DOI duplicates are checked; a later conflicting record blocks reuse', async () => {
  const f = fixture([shared, { ...shared, _id: 'paper-b', authors: ['Ada Lovelace'] }]);
  assert.equal((await f.create()).code, 409); assert.equal(f.entryWrites.length, 0); assert.equal(f.paperWrites.length, 0);
});

test('compatible duplicate DOI records use deterministic ID ordering', async () => {
  const f = fixture([{ ...shared, _id: 'paper-z' }, shared]);
  assert.equal((await f.create()).body.paperId, 'paper-a'); assert.equal(f.paperWrites.length, 0);
});

test('same-user duplicate stays 409, cross-account reuse preserves shared data and personal fields', async () => {
  const f = fixture([shared]); assert.equal((await f.create()).code, 201);
  assert.equal((await f.create()).code, 409); assert.equal(f.entryWrites.length, 1);
  const res = await f.create({ ...body, category: 'Other', notes: 'Other private notes' }, 'other-owner');
  assert.equal(res.code, 201); assert.equal(f.entryWrites.length, 2); assert.equal(f.paperWrites.length, 0);
  assert.equal(f.entryWrites[1].userId, 'other-owner'); assert.equal(f.entryWrites[1].category, 'Other');
  assert.deepEqual(f.entryWrites[1].tags, ['one', 'two']); assert.equal(f.entryWrites[1].personalNotes, 'Other private notes');
  assert.equal(f.entryWrites[1].readingStatus, 'in-progress'); assert.ok(f.entryWrites[1].dateStarted);
  assert.deepEqual(plain(f.papers), [shared]);
});

for (const doi of [null, 42, [], { $ne: null }, 'not-a-doi', 'https://evil.example/10.1234/foo']) {
  test(`invalid DOI rejects before persistence: ${JSON.stringify(doi)}`, async () => {
    const f = fixture(); const res = await f.create({ ...body, doi }); assert.equal(res.code, 400);
    assert.equal(res.body.code, 'INVALID_DOI'); assert.deepEqual(f.queries, []);
    assert.equal(f.paperWrites.length, 0); assert.equal(f.entryWrites.length, 0);
  });
}

for (const claim of [{ source: 'openalex', externalId: 'https://openalex.org/W123' }, { source: {} },
  { source: 'crossref' }, { externalId: 'W123' }, { source: 'manual', externalId: null }]) {
  test(`untrusted provider identity is rejected: ${JSON.stringify(claim)}`, async () => {
    const f = fixture(); assert.equal((await f.create({ ...body, ...claim })).code, 400);
    assert.equal(f.queries.length, 0); assert.equal(f.paperWrites.length, 0); assert.equal(f.entryWrites.length, 0);
  });
}

test('actual OpenAlex review payload uses DOI policy and DOI-free review stays isolated', async () => {
  const f = fixture([{ ...shared, source: 'openalex', externalId: 'https://openalex.org/W123' }]);
  assert.equal((await f.create()).body.paperId, shared._id);
  assert.equal((await f.create({ ...body, author: 'Ada Lovelace' }, 'other')).code, 409);
  assert.equal((await f.create({ ...body, doi: '' }, 'other')).body.paperId, 'new-1');
});

for (const input of [null, [], {}, { ...body, title: {} }, { ...body, author: ',' },
  { ...body, publicationDate: 2024 }, { ...body, category: {} }, { ...body, tags: [null] }, { ...body, notes: {} }]) {
  test(`invalid creation fields cannot cause partial writes: ${JSON.stringify(input)}`, async () => {
    const f = fixture(); assert.equal((await f.create(input)).code, 400);
    assert.equal(f.queries.length, 0); assert.equal(f.paperWrites.length, 0); assert.equal(f.entryWrites.length, 0);
  });
}

for (const stage of ['lookupError', 'paperError', 'entryError']) {
  test(`${stage} returns generic 500 without a partial UserPaper`, async () => {
    const f = fixture([], { [stage]: new Error('secret database connection and identifiers') });
    const res = await f.create(); assert.equal(res.code, 500);
    assert.deepEqual(res.body, { error: 'Could not save the paper. Please try again.' });
    assert.equal(f.entries.length, 0);
    if (stage !== 'entryError') assert.equal(f.entryWrites.length, 0);
  });
}

test('unique UserPaper race returns duplicate 409 without retry or shared overwrite', async () => {
  const f = fixture([shared], { entryError: Object.assign(new Error('duplicate key'), { code: 11000 }) });
  const res = await f.create(); assert.equal(res.code, 409);
  assert.deepEqual(res.body, { error: 'This paper is already in your library.' });
  assert.equal(f.entryWrites.length, 1); assert.equal(f.entries.length, 0); assert.equal(f.paperWrites.length, 0);
});
