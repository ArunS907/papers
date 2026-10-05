const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { fetchBoundedJson } = require('../server/services/academic/boundedJson');
const { normalizeOpenAlexWork } = require('../server/services/academic/openAlexService');
const doiTools = require('../server/services/academic/doi');
const DOI = '10.1234/fixture';
function load(file, dependencies) {
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), {
    module, exports: module.exports,
    require(name) { assert.ok(Object.hasOwn(dependencies, name)); return dependencies[name]; }
  });
  return module.exports;
}
function stream(chunks = ['{}'], options = {}) {
  const state = { reads: 0, cancels: 0, releases: 0 };
  const reader = {
    async read() {
      state.reads++;
      if (chunks.length) return { value: Buffer.from(chunks.shift()), done: false };
      return { done: true };
    },
    cancel() { state.cancels++; }, releaseLock() { state.releases++; }
  };
  const response = { status: 200, ok: true, headers: { get: () => null },
    body: { getReader: () => reader, cancel: () => { state.cancels++; } }, ...options };
  return { response, state, reader };
}
function fixture(response, fetchOverride) {
  const state = { cleared: 0, calls: 0 };
  const options = {
    maxBytes: 64, timeoutMs: 8000,
    setTimer(callback, delay) { state.timer = callback; state.delay = delay; return 7; },
    clearTimer(id) { assert.equal(id, 7); state.cleared++; },
    async fetchImpl(url, options) {
      state.calls++; state.url = url; state.signal = options.signal; state.redirect = options.redirect;
      return fetchOverride ? fetchOverride(options) : response;
    }
  };
  return { state, options, run: () => fetchBoundedJson('https://example.invalid/fixed', options) };
}

for (const maxBytes of [2, 3, 64]) test(`bounded JSON succeeds at/under ${maxBytes} bytes and releases reader`, async () => {
  const s = stream(['{', '}']); const f = fixture(s.response); f.options.maxBytes = maxBytes;
  assert.deepEqual(await f.run(), {});
  assert.equal(s.state.releases, 1); assert.equal(s.state.cancels, 0);
  assert.equal(f.state.cleared, 1); assert.equal(f.state.redirect, 'error');
});
for (const declared of [null, '1', '100']) test(`stream ceiling cannot be bypassed by Content-Length ${declared}`, async () => {
  const s = stream(['{', ' '.repeat(64), '}'], { headers: { get: () => declared } });
  const f = fixture(s.response);
  await assert.rejects(f.run());
  assert.equal(f.state.signal.aborted, true); assert.ok(s.state.cancels > 0);
  assert.equal(f.state.cleared, 1);
  assert.equal(s.state.reads, declared === '100' ? 0 : 2);
});
for (const kind of ['headers', 'body']) test(`deadline covers stalled ${kind}, with abort/cancel and timer cleanup`, async () => {
  let ready;
  const started = new Promise(resolve => { ready = resolve; });
  const s = stream();
  if (kind === 'body') s.reader.read = () => { ready(); return new Promise(() => {}); };
  const f = fixture(s.response, kind === 'headers' ? () => { ready(); return new Promise(() => {}); } : undefined);
  const pending = f.run(); await started;
  assert.equal(f.state.delay, 8000); f.state.timer();
  await assert.rejects(pending, /Provider unavailable/);
  assert.equal(f.state.signal.aborted, true); assert.equal(f.state.cleared, 1);
  if (kind === 'body') { assert.ok(s.state.cancels > 0); assert.equal(s.state.releases, 1); }
});
test('late headers after deadline are canceled without reading', async () => {
  let resolve;
  const s = stream(); const f = fixture(null, () => new Promise(r => { resolve = r; }));
  const pending = f.run(); f.state.timer(); await assert.rejects(pending);
  resolve(s.response); await new Promise(r => setImmediate(r));
  assert.ok(s.state.cancels > 0); assert.equal(s.state.reads, 0);
});
for (const options of [{ status: 302, ok: false }, { redirected: true }, { body: null }, { status: 500, ok: false }]) {
  test(`rejects response ${JSON.stringify(options)} and clears timer`, async () => {
    const s = stream(['PRIVATE'], options); const f = fixture(s.response);
    await assert.rejects(f.run()); assert.equal(f.state.cleared, 1); assert.equal(f.state.signal.aborted, true);
    assert.equal(s.state.reads, 0);
  });
}
for (const body of ['PRIVATE invalid JSON', '', Buffer.from([0xff])]) test('invalid JSON/UTF-8 is rejected with cleanup', async () => {
  const s = stream([body]); const f = fixture(s.response);
  await assert.rejects(f.run()); assert.equal(s.state.releases, 1); assert.ok(s.state.cancels > 0);
  assert.equal(f.state.cleared, 1);
});
test('network and read errors abort and release resources', async () => {
  for (const where of ['fetch', 'read']) {
    const s = stream(); s.reader.read = async () => { throw new Error('PRIVATE'); };
    const f = fixture(s.response, where === 'fetch' ? async () => { throw new Error('PRIVATE'); } : undefined);
    await assert.rejects(f.run()); assert.equal(f.state.signal.aborted, true); assert.equal(f.state.cleared, 1);
    if (where === 'read') assert.equal(s.state.releases, 1);
  }
});
function provider(name, body, options = {}) {
  const s = stream([JSON.stringify(body)], options);
  const f = fixture(s.response);
  let limits;
  const service = load(`server/services/academic/${name}Service.js`, {
    './academicClassification': require('../server/services/academic/academicClassification'),
    './doi': doiTools,
    './boundedJson': { fetchBoundedJson(url, config) {
      limits = config;
      return fetchBoundedJson(url, { ...f.options, ...config });
    } }
  });
  return { ...f, service, stream: s, limits: () => limits };
}
const work = { title: 'Paper', authorships: [{ author: { display_name: 'Author' } }],
  doi: 'https://doi.org/' + DOI, primary_location: { source: { display_name: 'Journal' }, landing_page_url: 'https://example.org/paper' },
  publication_year: 2024, id: 'https://openalex.org/W1', cited_by_count: 3,
  abstract_inverted_index: { World: [1], Hello: [0] } };
test('normal OpenAlex metadata and response shape stay unchanged with fixed origin and limits', async () => {
  const f = provider('openAlex', { results: [work] });
  const records = await f.service.searchOpenAlex('https://evil.invalid/?x#y');
  assert.deepEqual(normalizeOpenAlexWork(records[0]), { title: 'Paper', author: 'Author', publicationDate: '2024', doi: DOI,
    journal: 'Journal', url: 'https://example.org/paper', abstract: 'Hello World', citationCount: 3,
    source: 'openalex', externalId: 'https://openalex.org/W1' });
  assert.equal(new URL(f.state.url).origin, 'https://api.openalex.org');
  assert.equal(f.limits().maxBytes, 2 * 1024 * 1024); assert.equal(f.limits().timeoutMs, 8000);
});
for (const data of [null, [], {}, { results: null }, { results: {} }, { results: 'PRIVATE' }]) test('invalid OpenAlex top level is generic unavailable', async () => {
  const f = provider('openAlex', data);
  await assert.rejects(f.service.searchOpenAlex('q'), { message: 'Academic search is temporarily unavailable.' });
});
test('OpenAlex bounds requested and returned count; ignores malformed individual records', async () => {
  const data = { results: [null, 'bad', [], work, ...Array(20).fill(work)] };
  const f = provider('openAlex', data);
  assert.equal((await f.service.searchOpenAlex('q', 100000)).length, 7);
  assert.equal(new URL(f.state.url).searchParams.get('per-page'), '10');
  const small = provider('openAlex', { results: Array(20).fill(work) });
  assert.equal((await small.service.searchOpenAlex('q', 2)).length, 2);
});
test('malformed nested fields are omitted and every mapped string/array is bounded', () => {
  const bad = normalizeOpenAlexWork({ title: {}, display_name: [], authorships: [null, {}, { author: { display_name: 3 } }],
    doi: {}, primary_location: { source: [] }, publication_year: '2024', id: {}, cited_by_count: Infinity });
  assert.equal(bad.title, 'Untitled');
  for (const key of ['author', 'doi', 'journal', 'url', 'externalId', 'publicationDate']) assert.equal(bad[key], '');
  assert.equal(bad.citationCount, null);
  const huge = normalizeOpenAlexWork({ title: 'x'.repeat(2001), doi: 'x'.repeat(2049), id: 'x'.repeat(2049),
    primary_location: { source: { display_name: 'x'.repeat(1001) }, landing_page_url: 'x'.repeat(4097) },
    authorships: Array(101).fill({ author: { display_name: 'a'.repeat(500) } }), publication_year: 10000 });
  assert.equal(huge.title, 'Untitled'); assert.equal(huge.author.length, 50198);
  for (const key of ['doi', 'journal', 'url', 'externalId', 'publicationDate']) assert.equal(huge[key], '');
  assert.equal(normalizeOpenAlexWork({ authorships: {} }).author, '');
  assert.equal(normalizeOpenAlexWork({ authorships: [{ author: { display_name: 'a'.repeat(501) } }] }).author, '');
});
for (const index of [{ a: [-1] }, { a: [0.5] }, { a: ['0'] }, { a: [0, 0] }, { a: [0], b: [0] },
  { a: [Number.MAX_SAFE_INTEGER] }, { a: [10000] }, { a: {} }, { a: Array(10001).fill(0) },
  { ['a'.repeat(1001)]: [0] }, { ['a'.repeat(1000)]: Array.from({ length: 50 }, (_, i) => i) }]) {
  test('invalid/excessive abstract is omitted without position-based allocation', () => {
    assert.equal(normalizeOpenAlexWork({ abstract_inverted_index: index }).abstract, '');
  });
}
test('abstract sparse positions, maximum tokens, empty-key flood, and exact text boundary are bounded', () => {
  const abstract = index => normalizeOpenAlexWork({ abstract_inverted_index: index }).abstract;
  assert.equal(abstract({ word: [9999] }), 'word');
  assert.equal(abstract({ a: Array.from({ length: 10000 }, (_, i) => i) }).length, 19999);
  assert.equal(abstract(Object.fromEntries(Array.from({ length: 10001 }, (_, i) => [`w${i}`, []]))), '');
  const index = { ['x'.repeat(999)]: Array.from({ length: 49 }, (_, i) => i), ['x'.repeat(1000)]: [49] };
  assert.equal(abstract(index).length, 50000);
  index.y = [50];
  assert.equal(abstract(index), ''); // 50,002 characters including spaces
  delete index.y;
  index['x'.repeat(1000)] = [48]; // duplicate is rejected, not overwritten
  assert.equal(abstract(index), '');
});
for (const name of ['openAlex', 'crossref']) test(`${name} hides body/transport failures and enforces configured streaming ceiling`, async () => {
  const body = name === 'openAlex' ? { results: [] } : { status: 'ok', 'message-type': 'work', message: { DOI } };
  for (const options of [{ status: 302, ok: false }, { body: null }, { headers: { get: () => '99999999' } }]) {
    const f = provider(name, body, options);
    await assert.rejects(name === 'openAlex' ? f.service.searchOpenAlex('q') : f.service.lookupCrossrefDoi(DOI),
      err => !/PRIVATE|http|stack/.test(err.message));
    assert.equal(f.state.signal.aborted, true); assert.equal(f.state.cleared, 1);
  }
  const f = provider(name, body);
  const max = name === 'openAlex' ? 2 * 1024 * 1024 : 1024 * 1024;
  f.stream.reader.read = async () => ({ done: false, value: Buffer.alloc(max + 1) });
  await assert.rejects(name === 'openAlex' ? f.service.searchOpenAlex('q') : f.service.lookupCrossrefDoi(DOI));
  assert.equal(f.limits().maxBytes, max); assert.equal(f.state.calls, 1);
  assert.ok(f.stream.state.cancels > 0);
});
