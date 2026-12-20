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
const { resolvePassportIdentity } = require('../server/middleware/identityContext');

function fixture(records = [], options = {}) {
  const papers = records.map(record => Object.freeze({ ...record, authors: Object.freeze([...record.authors]) }));
  const queries = [], paperWrites = [], entryWrites = [], entries = [], events = [];
  let lookupCalls = 0, limitCalls = 0, entryReads = 0;
  const dependencies = {
    '../middleware/externalRateLimit': { newDoiRateLimit(req, res, next) {
      limitCalls++; events.push('limit');
      if (options.limiter) return options.limiter(req, res, next);
      return next();
    } },
    '../services/academic/crossrefService': { async lookupCrossrefDoi(doi) {
      lookupCalls++; events.push('crossref');
      assert.equal(paperWrites.length, 0); assert.equal(entryWrites.length, 0);
      if (options.lookup) return options.lookup(doi, papers);
      return { ...shared, url: body.url, abstract: body.abstract, journal: 'Resolved journal', citationCount: 8 };
    } },
    '../services/academic/doi': doiTools,
    '../services/academic/metadataComparison': comparison,
    '../services/academic/paperIdentity': identity,
    '../services/academic/academicSearchService': {},
    '../models/Paper': {
      find(query) {
        queries.push(plain(query)); events.push('paper-read');
        assert.deepEqual(Object.keys(query), ['doi'], 'No title/source fallback');
        assert.equal(typeof query.doi, 'string');
        return { async sort(order) {
          assert.deepEqual(plain(order), { _id: 1 });
          if (options.lookupError) throw options.lookupError;
          return papers.filter(paper => paper.doi === query.doi).sort((a, b) => a._id.localeCompare(b._id));
        } };
      },
      async create(data) {
        paperWrites.push(plain(data)); events.push('paper-write');
        if (options.paperError) throw options.paperError;
        const paper = Object.freeze({ ...data, _id: `new-${papers.length}` });
        papers.push(paper); return paper;
      }
    },
    '../models/UserPaper': {
      async findOne(query) {
        entryReads++; events.push('entry-read');
        return entries.find(entry => entry.userId === query.userId && entry.paperId === query.paperId) ||
          (options.duplicate ? { _id: 'private-existing-id' } : null);
      },
      async create(data) {
        entryWrites.push(plain(data)); events.push('entry-write');
        if (options.entryError) throw options.entryError;
        const entry = { ...data, _id: `entry-${entries.length}` }; entries.push(entry); return entry;
      }
    },
    '../middleware/identityContext': { getResearchSubjectId: req => req.user._id }
  };
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../server/controllers/paperController.js'), 'utf8'), {
    module, exports: module.exports, console: { error() {} }, require(name) {
      assert.ok(Object.hasOwn(dependencies, name), `Unexpected dependency ${name}`); return dependencies[name];
    }
  });
  async function create(input = body, user = 'aaaaaaaaaaaaaaaaaaaaaaaa') {
    const res = { code: 200, headers: {}, set(key, value) { this.headers[key] = value; return this; }, status(code) { this.code = code; return this; }, json(data) { this.body = plain(data); return this; } };
    const req = { body: input, user: { _id: user }, session: {}, isAuthenticated: () => true };
    resolvePassportIdentity(req, {}, () => {});
    await module.exports.createPaper(req, res); return res;
  }
  return { create, papers, queries, paperWrites, entryWrites, entries, events,
    lookupCalls: () => lookupCalls, limitCalls: () => limitCalls, entryReads: () => entryReads };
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

test('new DOI is normalized and server metadata is stored with personal ownership', async () => {
  const f = fixture(); const res = await f.create({ ...body, doi: 'doi:' + DOI.toUpperCase(), source: 'manual' });
  assert.equal(res.code, 201); assert.equal(f.paperWrites[0].doi, DOI);
  assert.equal(f.paperWrites[0].journal, 'Resolved journal'); assert.equal(f.paperWrites[0].source, 'crossref');
  assert.equal(f.entryWrites[0].userId, 'aaaaaaaaaaaaaaaaaaaaaaaa');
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
  assert.equal(res.body.paperId, 'new-2'); assert.deepEqual(f.queries, [{ doi: DOI }, { doi: DOI }]);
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

// First-claim trust boundary: all I/O below remains mocked/offline.
const { createRateLimiter } = require('../server/middleware/externalRateLimit');
const { fetchBoundedJson } = require('../server/services/academic/boundedJson');
function offlineCrossref(response, transportError) {
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../server/services/academic/crossrefService.js'), 'utf8'), {
    module, exports: module.exports, require(name) {
      if (name === './doi') return doiTools;
      assert.equal(name, './boundedJson');
      return { fetchBoundedJson(url, options) { return fetchBoundedJson(url, { ...options,
        fetchImpl: async () => { if (transportError) throw transportError; return response; }
      }); } };
    }
  });
  return module.exports.lookupCrossrefDoi;
}

test('fabricated first claim conflicts with resolved DOI and performs zero writes or UserPaper reads', async () => {
  const f = fixture();
  const res = await f.create({ ...body, title: 'Medieval pottery fragments reveal ancient agricultural trading networks' });
  assert.equal(res.code, 409); assert.equal(res.body.code, 'DOI_METADATA_CONFLICT');
  assert.deepEqual(f.events, ['paper-read', 'limit', 'crossref']);
  assert.equal(f.papers.length, 0); assert.equal(f.entries.length, 0);
  assert.deepEqual(Object.keys(res.body).sort(), ['code', 'error']);
});

test('consistent first claim uses resolved academic fields, preserves personal fields, and rechecks before writes', async () => {
  const candidate = { ...shared, title: body.title.toUpperCase(), authors: [body.author, 'Ada Lovelace'],
    journal: 'Canonical journal', url: 'https://doi.org/' + DOI, abstract: 'Canonical abstract', citationCount: 12 };
  const f = fixture([], { lookup: async () => candidate }); const res = await f.create();
  assert.equal(res.code, 201);
  assert.deepEqual(f.events, ['paper-read', 'limit', 'crossref', 'paper-read', 'paper-write', 'entry-read', 'entry-write']);
  for (const key of ['title', 'authors', 'publicationDate', 'doi', 'journal', 'url', 'abstract', 'citationCount']) {
    assert.deepEqual(f.paperWrites[0][key], candidate[key]);
  }
  const personal = f.entryWrites[0];
  assert.equal(personal.category, body.category); assert.equal(personal.readingStatus, body.readingStatus);
  assert.equal(personal.personalNotes, body.notes); assert.deepEqual(personal.tags, ['one', 'two']);
});

test('insufficient evidence rejects first claim before any writes', async () => {
  const f = fixture([], { lookup: async () => ({ ...shared, title: 'Short title' }) });
  const res = await f.create(); assert.equal(res.code, 422); assert.equal(res.body.code, 'DOI_VERIFICATION_REQUIRED');
  assert.deepEqual(f.events, ['paper-read', 'limit', 'crossref']);
});

for (const [label, response, error] of [
  ['not-found', new Response('{}', { status: 404 })],
  ['upstream rate limit', new Response('{}', { status: 429 })],
  ['unavailable', new Response('{}', { status: 503 })],
  ['malformed JSON', new Response('PRIVATE invalid JSON')],
  ['malformed shape', new Response('{}')],
  ['mismatched DOI', new Response(JSON.stringify({ status: 'ok', 'message-type': 'work', message: { DOI: '10.1234/other' } }))],
  ['oversized', new Response('x'.repeat(1024 * 1024 + 1))],
  ['timeout', null, Object.assign(new Error('PRIVATE timeout details'), { name: 'AbortError' })],
  ['network failure', null, new Error('PRIVATE network details')]
]) test(`first-claim ${label} creates no Paper or UserPaper`, async () => {
  const f = fixture([], { lookup: offlineCrossref(response, error) });
  const res = await f.create(); assert.equal(res.code, 503); assert.equal(res.body.code, 'DOI_VERIFICATION_UNAVAILABLE');
  assert.deepEqual(f.events, ['paper-read', 'limit', 'crossref']);
  assert.equal(f.paperWrites.length, 0); assert.equal(f.entryWrites.length, 0); assert.equal(f.entryReads(), 0);
  assert.doesNotMatch(JSON.stringify(res.body), /PRIVATE|stack|https:|paper-a/);
});

for (const field of ['verified', 'verification', 'provenance', 'metadata', 'candidate', 'userId', 'paperId', 'journal', 'citationCount', '__proto__']) {
  test(`client ${field} is rejected before reads, lookup or writes`, async () => {
    const f = fixture(); const input = { ...body, [field]: { verified: true } };
    assert.equal((await f.create(input)).code, 400); assert.deepEqual(f.events, []);
  });
}

for (const conflict of [false, true]) test(`post-lookup recheck handles concurrent ${conflict ? 'conflicting' : 'compatible'} Paper without overwrite`, async () => {
  const concurrent = Object.freeze({ ...shared, authors: conflict ? ['Ada Lovelace'] : shared.authors });
  const f = fixture([], { lookup: async (doi, papers) => { papers.push(concurrent); return shared; } });
  const res = await f.create();
  assert.equal(res.code, conflict ? 409 : 201);
  if (conflict) assert.equal(res.body.code, 'SHARED_DOI_METADATA_CONFLICT');
  else assert.equal(res.body.paperId, shared._id);
  assert.equal(f.queries.length, 2); assert.equal(f.paperWrites.length, 0);
  assert.equal(f.entryWrites.length, conflict ? 0 : 1); assert.deepEqual(f.papers, [concurrent]);
});

test('rate-limited unseen DOI performs exactly one Paper read and no further I/O', async () => {
  const limiter = createRateLimiter({ limit: 1 });
  const rejectLookup = async () => { throw new Error('unavailable'); };
  const first = fixture([], { limiter, lookup: rejectLookup }); await first.create();
  const blocked = fixture([], { limiter }); const res = await blocked.create();
  assert.equal(res.code, 429);
  assert.deepEqual(res.body, { code: 'RATE_LIMITED', error: 'Too many requests. Please try again later.' });
  assert.match(res.headers['Retry-After'], /^[1-9]\d*$/);
  assert.deepEqual(blocked.events, ['paper-read', 'limit']);
  assert.equal(blocked.lookupCalls(), 0); assert.equal(blocked.entryReads(), 0);
  assert.equal(blocked.paperWrites.length, 0); assert.equal(blocked.entryWrites.length, 0);
  const other = fixture([], { limiter });
  assert.equal((await other.create(body, 'bbbbbbbbbbbbbbbbbbbbbbbb')).code, 201);
});

test('existing DOI reuse and DOI-free creation bypass exhausted limiter and Crossref', async () => {
  const limiter = () => assert.fail('must not call limiter');
  const existing = fixture([shared], { limiter }); assert.equal((await existing.create()).code, 201);
  assert.equal(existing.lookupCalls(), 0); assert.equal(existing.limitCalls(), 0); assert.equal(existing.queries.length, 1);
  const free = fixture([shared], { limiter }); const { doi, ...input } = body;
  assert.equal((await free.create(input)).code, 201);
  assert.equal(free.lookupCalls(), 0); assert.equal(free.limitCalls(), 0); assert.equal(free.queries.length, 0);
  assert.equal(free.paperWrites[0].doi, undefined); assert.equal(free.papers.length, 2);
  for (const key of ['title', 'publicationDate', 'url', 'abstract']) assert.equal(free.paperWrites[0][key], input[key]);
  assert.equal(free.entryWrites[0].personalNotes, input.notes);
});
