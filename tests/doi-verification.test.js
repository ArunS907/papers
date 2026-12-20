// node --test tests/doi-verification.test.js
// No application startup, real fetch, credentials, or model/database imports.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const doiTools = require('../server/services/academic/doi');
const comparisonTools = require('../server/services/academic/metadataComparison');

const DOI = '10.1038/s41598-024-54249-9';
const plain = value => JSON.parse(JSON.stringify(value));
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
function load(file, dependencies = {}, globals = {}) {
  const module = { exports: {} };
  vm.runInNewContext(read(file), {
    module, exports: module.exports,
    require(name) {
      // Any attempt to load a model, database, dotenv, or a network module fails.
      assert.ok(Object.hasOwn(dependencies, name), `Unexpected dependency: ${name}`);
      return dependencies[name];
    },
    ...globals
  }, { filename: file });
  return module.exports;
}
const response = (status, body) => new Response(JSON.stringify(body), { status });
const record = message => ({ status: 'ok', 'message-type': 'work', message: { DOI, ...message } });

function fixture(fetch = async () => response(200, record({}))) {
  const calls = [];
  let timer, cleared = false;
  const bounded = load('server/services/academic/boundedJson.js', {}, {
    Buffer, TextDecoder, Uint8Array,
    AbortController,
    fetch: (...args) => { calls.push(args); return fetch(...args); },
    setTimeout(callback, delay) { timer = { callback, delay }; return timer; },
    clearTimeout(value) { assert.equal(value, timer); cleared = true; }
  });
  const service = load('server/services/academic/crossrefService.js', { './doi': doiTools, './boundedJson': bounded });
  const controller = load('server/controllers/paperVerificationController.js', {
    '../services/academic/doi': doiTools,
    '../services/academic/metadataComparison': comparisonTools,
    '../services/academic/crossrefService': service
  });
  const request = async (body, contentType = 'application/json') => {
    const res = { code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = plain(body); return this; } };
    await controller.verifyDoi({ body, is: type => type === contentType }, res);
    return res;
  };
  return { service, controller, calls, request, timer: () => timer, cleared: () => cleared };
}

for (const input of [DOI, `doi:${DOI}`, `DOI: ${DOI.toUpperCase()}`,
  `https://doi.org/${DOI}`, `http://dx.doi.org/${DOI}`,
  `HTTPS://DX.DOI.ORG/${DOI.toUpperCase()}`, ` \t${DOI}\n `]) {
  test(`normalizes ${JSON.stringify(input)}`, () => assert.equal(doiTools.normalizeDoi(input), DOI));
}

test('preserves suffix punctuation and Unicode; decodes resolver paths only once', () => {
  const suffix = '(SICI)123/45<67>:8;9_ABC.%?#!Ä';
  const expected = '10.1002/(sici)123/45<67>:8;9_abc.%?#!Ä';
  assert.equal(doiTools.normalizeDoi('10.1002/' + suffix), expected);
  assert.equal(doiTools.normalizeDoi('https://doi.org/' + encodeURIComponent('10.1002/' + suffix)), expected);
  assert.equal(doiTools.normalizeDoi('10.1002/ABC%2FDEF'), '10.1002/abc%2fdef');
  assert.equal(doiTools.normalizeDoi('https://doi.org/10.1002/ABC%252FDEF'), '10.1002/abc%2fdef');
  assert.equal(doiTools.normalizeDoi('10.1002/ABC.'), '10.1002/abc.');
});

test('rejects invalid, empty, oversized, control and arbitrary URL inputs', () => {
  for (const input of [undefined, null, 42, {}, [], '', ' ', 'doi:', '10.1038/',
    '10.12/short-prefix', '11.1038/example', '10.1038/with space', '10.1038/a\u0000',
    '10.1038/\ud800', 'x'.repeat(2049), ' '.repeat(2049) + DOI,
    'https://example.com/' + DOI, 'https://doi.org.evil.test/' + DOI,
    'https://doi.org@evil.test/' + DOI, 'http://127.0.0.1/' + DOI,
    'https://doi.org/' + DOI + '?tracking=1', 'https://doi.org/' + DOI + '#fragment',
    'https://doi.org/10.1002/%ZZ', 'https://doi.org/10.1002/%0a']) {
    assert.throws(() => doiTools.normalizeDoi(input), doiTools.InvalidDoiError);
  }
});

test('exact Crossref response maps stable metadata and fixes the outbound origin', async () => {
  const f = fixture(async () => response(200, record({
    DOI: DOI.toUpperCase(), title: ['A <i>fixture</i> title'],
    author: [{ given: 'Ada', family: 'Lovelace' }, { given: 'Grace', family: 'Hopper' }, { name: 'Research Group' }],
    published: { 'date-parts': [[2024, 2, 29]] }, 'container-title': ['Fixture Journal'],
    publisher: 'Fixture Publisher', abstract: '<jats:p>First <jats:italic>result</jats:italic> &amp; second.</jats:p>',
    type: 'journal-article', 'is-referenced-by-count': 0,
    URL: 'javascript:alert(1)', secretUpstreamField: 'must not pass through'
  })));
  const result = await f.request({ doi: DOI });
  assert.equal(result.code, 200);
  assert.deepEqual(result.body, { success: true, status: 'resolved', metadata: {
    doi: DOI, title: 'A fixture title', authors: ['Ada Lovelace', 'Grace Hopper', 'Research Group'],
    publicationDate: '2024-02-29', journal: 'Fixture Journal', publisher: 'Fixture Publisher',
    url: `https://doi.org/${encodeURIComponent(DOI)}`, abstract: 'First result & second.',
    type: 'journal-article', citationCount: 0, source: 'crossref', externalId: DOI
  } });
  const [url, options] = f.calls[0];
  assert.equal(url, 'https://api.crossref.org/works/' + encodeURIComponent(DOI));
  assert.equal(options.redirect, 'error');
  assert.equal(options.headers.Accept, 'application/json');
  assert.match(options.headers['User-Agent'], /CogniShelf/);
  assert.equal(options.signal instanceof AbortSignal, true);
  assert.equal(f.timer().delay, 8000);
  assert.equal(f.cleared(), true);
});

test('DOI punctuation cannot become query parameters, fragments, or a new origin', async () => {
  const doi = '10.1002/a/b?url=http://127.0.0.1/#fragment';
  const f = fixture(async () => response(200, record({ DOI: doi })));
  assert.equal((await f.request({ doi })).code, 200);
  const url = new URL(f.calls[0][0]);
  assert.equal(url.origin, 'https://api.crossref.org');
  assert.equal(url.pathname, '/works/' + encodeURIComponent(doi));
  assert.equal(url.search, '');
  assert.equal(url.hash, '');
});

test('missing optional metadata is empty, not invented; invalid optional types are tolerated', async () => {
  for (const work of [{}, { title: {}, author: [null, 7, {}, { given: 'Only' }],
    publisher: [], abstract: {}, published: null, 'is-referenced-by-count': '8' }]) {
    const f = fixture(async () => response(200, record(work)));
    const { code, body } = await f.request({ doi: DOI });
    assert.equal(code, 200);
    const m = body.metadata;
    for (const key of ['title', 'publicationDate', 'journal', 'publisher', 'abstract', 'type']) assert.equal(m[key], '');
    assert.equal(m.citationCount, null);
    assert.deepEqual(m.authors, work.author ? ['Only'] : []);
  }
});

test('publication date fallbacks retain actual precision and ignore deposit dates', async () => {
  for (const [work, expected] of [
    [{ published: { 'date-parts': [[2024]] }, issued: { 'date-parts': [[2023]] } }, '2024'],
    [{ 'published-print': { 'date-parts': [[2022, 3]] }, 'published-online': { 'date-parts': [[2021]] } }, '2022-03'],
    [{ 'published-online': { 'date-parts': [[2020, 6, 4]] } }, '2020-06-04'],
    [{ published: { 'date-parts': [[2023, 2, 29]] }, issued: { 'date-parts': [[2023]] } }, '2023'],
    [{ published: { 'date-parts': [[2024, 13]] }, issued: { 'date-parts': [[2019]] } }, '2019'],
    [{ created: { 'date-parts': [[2024]] }, deposited: { 'date-parts': [[2024]] } }, '']
  ]) {
    const f = fixture(async () => response(200, record(work)));
    assert.equal((await f.request({ doi: DOI })).body.metadata.publicationDate, expected);
  }
});

test('simple abstract markup becomes text; ambiguous or executable markup is omitted', async () => {
  for (const [abstract, expected] of [
    ['<jats:p>One</jats:p><jats:p>Two &amp; &#x3B1; &#946;.</jats:p>', 'One Two & α β.'],
    ['A plain abstract.', 'A plain abstract.'],
    ['<script>alert(1)</script>', ''], ['<img src=x onerror=alert(1)>', ''],
    ['&lt;img src=x onerror=alert(1)&gt;', ''], ['&amp;lt;script&amp;gt;', ''],
    ['<jats:p broken', ''], ['<p data-value="a>b">text</p>', ''],
    ['<svg/onload=alert(1)>', ''], ['x'.repeat(50001), '']
  ]) {
    const f = fixture(async () => response(200, record({ abstract })));
    const m = (await f.request({ doi: DOI })).body.metadata;
    assert.equal(m.abstract, expected);
    assert.doesNotMatch(m.abstract, /[<>]/);
  }
});

for (const [upstream, expected, status] of [[404, 404, 'not_found'], [429, 429, 'rate_limited'],
  [500, 503, 'unavailable'], [502, 503, 'unavailable'], [403, 503, 'unavailable'], [302, 503, 'unavailable']]) {
  test(`Crossref HTTP ${upstream} maps to ${expected} without upstream details`, async () => {
    const f = fixture(async () => response(upstream, { error: 'PRIVATE UPSTREAM DETAILS' }));
    const res = await f.request({ doi: DOI });
    assert.equal(res.code, expected);
    assert.equal(res.body.status, status);
    assert.equal(res.body.success, false);
    assert.doesNotMatch(JSON.stringify(res.body), /PRIVATE|stack/);
    assert.equal(f.cleared(), true);
  });
}

test('network and redirect errors are unavailable, without raw errors', async () => {
  const f = fixture(async () => { throw new TypeError('Private network details'); });
  const res = await f.request({ doi: DOI });
  assert.equal(res.code, 503);
  assert.doesNotMatch(JSON.stringify(res.body), /Private/);
  assert.equal(f.cleared(), true);
});

test('timeout aborts both a pending fetch and a pending response body, then clears the timer', async () => {
  for (const bodyTimeout of [false, true]) {
    let ready;
    const listening = new Promise(resolve => { ready = resolve; });
    const f = fixture(async (url, { signal }) => {
      const pending = () => new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => {
          const error = new Error('Private timeout details'); error.name = 'AbortError'; reject(error);
        });
        ready();
      });
      return bodyTimeout ? { ok: true, status: 200, body: { getReader: () => ({ read: pending, cancel() {}, releaseLock() {} }) } } : pending();
    });
    const pending = f.request({ doi: DOI });
    await listening;
    assert.equal(f.timer().delay, 8000);
    f.timer().callback();
    const res = await pending;
    assert.equal(res.code, 503);
    assert.equal(res.body.status, 'unavailable');
    assert.equal(f.calls[0][1].signal.aborted, true);
    assert.equal(f.cleared(), true);
  }
});

test('malformed JSON, shape, missing DOI and mismatched DOI cannot resolve', async () => {
  const malformed = fixture(async () => new Response('Private invalid JSON', { status: 200 }));
  assert.equal((await malformed.request({ doi: DOI })).code, 503);
  for (const body of [null, [], {}, { status: 'ok', message: [] },
    record({ DOI: undefined }), record({ DOI: 'invalid' }), record({ DOI: '10.1002/other' })]) {
    const f = fixture(async () => response(200, body));
    assert.equal((await f.request({ doi: DOI })).code, 503);
    assert.equal(f.cleared(), true);
  }
});

test('request allowlist and DOI validation reject before fetch', async () => {
  const f = fixture();
  for (const body of [null, [], {}, 'text', { doi: '' }, { doi: [] }, { doi: 'invalid' },
    { doi: 'x'.repeat(2049) }, { doi: DOI, title: 'extra' }, { doi: DOI, url: 'http://localhost/' },
    { doi: DOI, paperId: 'extra' }, JSON.parse('{"doi":"' + DOI + '","__proto__":{}}')]) {
    const res = await f.request(body);
    assert.equal(res.code, 400);
    assert.equal(res.body.status, 'invalid_input');
  }
  assert.equal((await f.request({ doi: DOI }, 'application/x-www-form-urlencoded')).code, 400);
  assert.equal(f.calls.length, 0);
  assert.equal(f.timer(), undefined);
});

test('unexpected internal failure returns only a generic 500', async () => {
  const controller = load('server/controllers/paperVerificationController.js', {
    '../services/academic/doi': doiTools,
    '../services/academic/metadataComparison': comparisonTools,
    '../services/academic/crossrefService': {
      CrossrefError: class extends Error {},
      lookupCrossrefDoi() { throw new Error('Internal stack and secret'); }
    }
  });
  const res = { status(code) { this.code = code; return this; }, json(body) { this.body = plain(body); } };
  await controller.verifyDoi({ is: () => true, body: { doi: DOI } }, res);
  assert.equal(res.code, 500);
  assert.deepEqual(res.body, { success: false, status: 'error', error: 'Could not verify the DOI.' });
});

test('route is authenticated and before dynamic routes; verification loads no models', async () => {
  const f = fixture();
  const auth = load('server/middleware/authMiddleware.js', { './identityContext': { getIdentityContext() {} } });
  const calls = [];
  const router = {};
  for (const method of ['use', 'post', 'get', 'put', 'patch', 'delete']) router[method] = (...args) => calls.push([method, ...args]);
  load('server/routes/paperRoutes.js', {
    express: { Router: () => router }, '../middleware/authMiddleware': auth,
    '../middleware/identityContext': { requireResearchIdentity: require('../server/middleware/identityContext').requireResearchIdentity },
    '../middleware/externalRateLimit': require('../server/middleware/externalRateLimit'),
    '../controllers/paperController': {}, '../controllers/paperVerificationController': f.controller
  });
  assert.deepEqual(calls[0].slice(0, 2), ['use', auth.ensureResearchAuthenticated]);
  assert.equal(calls[0].length, 3);
  const index = calls.findIndex(call => call[0] === 'post' && call[1] === '/verify-doi');
  assert.ok(index > 0 && index < calls.findIndex(call => call[1] === '/:id'));
  const handler = calls[index][3];
  for (const signedIn of [false, true]) {
    let allowed = false;
    const req = { isAuthenticated: () => signedIn, is: () => true, body: { doi: DOI } };
    const res = { code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = plain(body); } };
    auth.ensureAuthenticated(req, res, () => { allowed = true; });
    if (allowed) await handler(req, res);
    assert.equal(res.code, signedIn ? 200 : 401);
  }
  assert.equal(f.calls.length, 1);
});

const MANUAL_TITLE = 'Single dose creatine improves cognitive performance and induces changes in cerebral high energy phosphates during sleep deprivation';
const manualFixture = { title: MANUAL_TITLE, authors: ['Ali Gordji-Nejad'], publicationDate: '2024' };
const workFixture = { title: [MANUAL_TITLE], author: [{ given: 'Ali', family: 'Gordji-Nejad' }], published: { 'date-parts': [[2024]] } };

test('optional comparison is additive; DOI-only envelope and candidate metadata stay unchanged', async () => {
  const f = fixture(async () => response(200, record(workFixture)));
  const original = (await f.request({ doi: DOI })).body;
  assert.equal(Object.hasOwn(original, 'comparison'), false);
  for (const [manualMetadata, status, reason] of [
    [manualFixture, 'consistent', null],
    [{ title: MANUAL_TITLE }, 'consistent', null],
    [{ ...manualFixture, title: 'Marine ecosystems respond to ocean temperature gradients' }, 'conflict', 'title_mismatch'],
    [{ ...manualFixture, publicationDate: '2023' }, 'insufficient', 'publication_year_close'],
    [{}, 'insufficient', 'insufficient_manual_metadata']
  ]) {
    const before = JSON.stringify(manualMetadata);
    const result = await f.request({ doi: DOI, manualMetadata });
    assert.equal(result.code, 200);
    assert.equal(result.body.status, 'resolved');
    assert.equal(result.body.comparison.status, status);
    if (reason) assert.ok(result.body.comparison.reasons.includes(reason));
    const { comparison, ...unchanged } = result.body;
    assert.deepEqual(unchanged, original);
    assert.equal(JSON.stringify(manualMetadata), before);
  }
});

test('invalid manual metadata rejects before external fetch with JSON 400', async () => {
  const f = fixture();
  for (const manualMetadata of [null, [], 'text', { title: {} }, { authors: 'name' },
    { authors: [{}] }, { authors: Array(51).fill('Name') }, { authors: ['x'.repeat(201)] },
    { title: 'x'.repeat(2001) }, { publicationDate: 2024 }, { publicationDate: 'x'.repeat(65) },
    { unexpected: 'field' }, { $set: {} }, { constructor: {} }, { prototype: {} },
    JSON.parse('{"__proto__":{"polluted":true}}')]) {
    const result = await f.request({ doi: DOI, manualMetadata });
    assert.equal(result.code, 400);
    assert.equal(result.body.status, 'invalid_input');
    assert.equal(typeof result.body.error, 'string');
  }
  assert.equal((await f.request({ doi: DOI, manualMetadata: {}, extra: true })).code, 400);
  assert.equal(f.calls.length, 0);
  assert.equal({}.polluted, undefined);
});

test('comparison requests preserve upstream failure envelopes and never add comparison on failure', async () => {
  for (const upstream of [404, 429, 500]) {
    const f = fixture(async () => response(upstream, {}));
    const original = await f.request({ doi: DOI });
    const extended = await f.request({ doi: DOI, manualMetadata: manualFixture });
    assert.equal(extended.code, original.code);
    assert.deepEqual(extended.body, original.body);
    assert.equal(Object.hasOwn(extended.body, 'comparison'), false);
  }
  const f = fixture();
  const original = await f.request({ doi: 'invalid' });
  const extended = await f.request({ doi: 'invalid', manualMetadata: manualFixture });
  assert.deepEqual(extended.body, original.body);
  assert.equal(extended.code, original.code);
  assert.equal(f.calls.length, 0);
});
