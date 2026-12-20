const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const doiTools = require('../server/services/academic/doi');
const comparison = require('../server/services/academic/metadataComparison');
const identity = require('../server/services/academic/paperIdentity');

const DOI = '10.1038/s41598-024-54249-9';
const baseBody = {
  title: 'Single dose creatine improves cognitive performance during sleep deprivation',
  author: 'Ali Gordji-Nejad',
  publicationDate: '2024',
  category: 'Test',
  readingStatus: 'to-read',
  url: 'https://example.org/paper',
  abstract: 'Sample abstract',
  notes: 'Private note'
};
const plain = value => JSON.parse(JSON.stringify(value));

function loadController({ papers = [], lookupImpl } = {}) {
  const storedPapers = papers.map(p => Object.freeze({ ...p }));
  const paperWrites = [];
  const entryWrites = [];
  let lookupCalls = 0;

  const dependencies = {
    '../middleware/externalRateLimit': { newDoiRateLimit(req, res, next) { next(); } },
    '../services/academic/crossrefService': {
      async lookupCrossrefDoi(doi) {
        lookupCalls += 1;
        if (lookupImpl) return lookupImpl(doi);
        return {
          title: baseBody.title,
          authors: [baseBody.author],
          publicationDate: '2024-02-28',
          doi,
          journal: '',
          url: `https://doi.org/${doi}`,
          abstract: 'Crossref abstract',
          citationCount: null
        };
      }
    },
    '../services/academic/doi': doiTools,
    '../services/academic/metadataComparison': comparison,
    '../services/academic/paperIdentity': identity,
    '../services/academic/academicSearchService': {},
    '../models/Paper': {
      find(query) {
        return {
          async sort() {
            return storedPapers.filter(p => p.doi === query.doi);
          }
        };
      },
      async create(data) {
        paperWrites.push(plain(data));
        const doc = Object.freeze({ ...data, _id: `paper-${storedPapers.length + 1}` });
        storedPapers.push(doc);
        return doc;
      }
    },
    '../models/UserPaper': {
      async findOne() { return null; },
      async create(data) {
        entryWrites.push(plain(data));
        return { ...data, _id: `entry-${entryWrites.length}` };
      }
    },
    '../middleware/identityContext': { getResearchSubjectId: req => req.user._id }
  };

  const module = { exports: {} };
  vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, '../server/controllers/paperController.js'), 'utf8'),
    {
      module,
      exports: module.exports,
      console: { error() {} },
      require(name) {
        assert.ok(Object.hasOwn(dependencies, name), `Unexpected dependency ${name}`);
        return dependencies[name];
      }
    }
  );

  async function create(body) {
    const res = {
      code: 200,
      status(c) { this.code = c; return this; },
      json(d) { this.body = plain(d); return this; }
    };
    await module.exports.createPaper({ body, user: { _id: 'aaaaaaaaaaaaaaaaaaaaaaaa' }, session: {} }, res);
    return res;
  }

  return {
    create,
    controller: module.exports,
    storedPapers,
    paperWrites,
    entryWrites,
    lookupCalls: () => lookupCalls
  };
}

test('journal survives DOI-free manual paper creation and trims whitespace', async () => {
  const f = loadController();
  const res = await f.create({ ...baseBody, journal: '  Nature Communications  ' });
  assert.equal(res.code, 201);
  assert.equal(f.paperWrites[0].journal, 'Nature Communications');
  assert.equal(res.body.journal, 'Nature Communications');
  assert.equal(f.paperWrites[0].citationCount, null);
});

test('journal rejects invalid types, control characters, and values exceeding 1000 characters', async () => {
  for (const badJournal of [{}, 42, 'Bad\u0000Journal', 'J'.repeat(1001)]) {
    const f = loadController();
    const res = await f.create({ ...baseBody, journal: badJournal });
    assert.equal(res.code, 400);
    assert.equal(f.paperWrites.length, 0);
  }
});

test('missing or whitespace Crossref journal does not erase an existing submitted journal', async () => {
  for (const emptyJournal of ['', '   ', null, undefined]) {
    const f = loadController({
      lookupImpl: async doi => ({
        title: baseBody.title,
        authors: [baseBody.author],
        publicationDate: '2024',
        doi,
        journal: emptyJournal,
        url: `https://doi.org/${doi}`,
        abstract: 'Crossref abstract',
        citationCount: 7
      })
    });
    const res = await f.create({ ...baseBody, doi: DOI, journal: 'OpenAlex Journal' });
    assert.equal(res.code, 201);
    assert.equal(f.paperWrites[0].journal, 'OpenAlex Journal');
    assert.equal(f.paperWrites[0].citationCount, 7);
  }
});

test('non-empty Crossref journal and valid citationCount (including 0) persist cleanly', async () => {
  const f = loadController({
    lookupImpl: async doi => ({
      title: baseBody.title,
      authors: [baseBody.author],
      publicationDate: '2024',
      doi,
      journal: '  Scientific Reports  ',
      url: `https://doi.org/${doi}`,
      abstract: 'Crossref abstract',
      citationCount: 0
    })
  });
  const res = await f.create({ ...baseBody, doi: DOI, journal: 'Submitted Journal' });
  assert.equal(res.code, 201);
  assert.equal(f.paperWrites[0].journal, 'Scientific Reports');
  assert.equal(f.paperWrites[0].citationCount, 0);
  assert.equal(res.body.citationCount, 0);
});

test('raw client-supplied citationCount is always rejected (even valid numbers or 0)', async () => {
  for (const supplied of [0, 15, 999999, null, '15', -1, NaN]) {
    const f = loadController();
    const res = await f.create({ ...baseBody, doi: DOI, citationCount: supplied });
    assert.equal(res.code, 400);
    assert.equal(f.lookupCalls(), 0);
    assert.equal(f.paperWrites.length, 0);
  }
});

test('citationCount merge policy preserves existing values on null/invalid and accepts 0 or valid updates', () => {
  const { validCitationCount, mergeCitationCount } = loadController().controller._internals;

  assert.equal(validCitationCount(0), 0);
  assert.equal(validCitationCount(42), 42);
  for (const invalid of [-1, -100, 1.5, NaN, Infinity, -Infinity, '42', null, undefined, {}, []]) {
    assert.equal(validCitationCount(invalid), null);
  }

  assert.equal(mergeCitationCount(42, null), 42);
  assert.equal(mergeCitationCount(42, undefined), 42);
  assert.equal(mergeCitationCount(42, -5), 42);
  assert.equal(mergeCitationCount(42, NaN), 42);
  assert.equal(mergeCitationCount(42, Infinity), 42);
  assert.equal(mergeCitationCount(42, '99'), 42);
  assert.equal(mergeCitationCount(0, null), 0);
  assert.equal(mergeCitationCount(42, 0), 0);
  assert.equal(mergeCitationCount(10, 25), 25);
  assert.equal(mergeCitationCount(null, 0), 0);
  assert.equal(mergeCitationCount(null, null), null);
});

test('existing DOI deduplication reuses stored Paper without overwriting richer journal or citationCount', async () => {
  const existing = {
    _id: 'paper-existing',
    title: baseBody.title,
    authors: [baseBody.author],
    publicationDate: '2024',
    doi: DOI,
    journal: 'Rich Stored Journal',
    citationCount: 88,
    source: 'crossref'
  };
  const f = loadController({ papers: [existing] });
  const res = await f.create({ ...baseBody, doi: DOI, journal: 'Lower Quality Journal' });
  assert.equal(res.code, 201);
  assert.equal(f.lookupCalls(), 0);
  assert.equal(f.paperWrites.length, 0);
  assert.equal(res.body.paperId, 'paper-existing');
  assert.equal(res.body.journal, 'Rich Stored Journal');
  assert.equal(res.body.citationCount, 88);
});

test('dashboard openManualAddPrefilled, crossrefPayload, and form submit preserve journal', async () => {
  const dashboardSrc = fs.readFileSync(path.join(__dirname, '../public/js/pages/dashboard.js'), 'utf8');
  const elements = new Map();
  const makeEl = id => {
    const el = {
      id,
      value: '',
      hidden: false,
      disabled: false,
      textContent: '',
      className: '',
      style: {},
      events: {},
      children: [],
      addEventListener(type, fn) { this.events[type] = fn; },
      removeEventListener() {},
      removeAttribute() {},
      setAttribute() {},
      focus() {},
      reset() {
        for (const key of ['title-input', 'author-input', 'pubdate-input', 'doi-input', 'journal-input', 'url-input', 'abstract-input', 'notes-input', 'tags-input', 'category-input']) {
          makeElIfMissing(key).value = '';
        }
      },
      querySelector() { return makeEl(`${id}-btn`); },
      querySelectorAll() { return []; },
      appendChild(c) { this.children.push(c); },
      replaceChildren() { this.children = []; }
    };
    return el;
  };
  const makeElIfMissing = id => {
    if (!elements.has(id)) elements.set(id, makeEl(id));
    return elements.get(id);
  };

  const saves = [];
  const ctx = {
    window: { location: { href: '' } },
    document: {
      getElementById: makeElIfMissing,
      querySelectorAll: () => [],
      createElement: tag => makeEl(tag),
      addEventListener() {}
    },
    SEED_CATEGORIES: [],
    AcademicVisuals: { renderDetails() {}, renderCover: () => makeEl('cover'), renderArtwork: () => makeEl('art'), getAcademicVisual: () => ({ domainKey: 'default' }) },
    renderIconPicker: () => ({ getSelected: () => 'bookmark' }),
    saveCategoryIcon: async () => true,
    loadCategoryIconMap: async () => ({ test: 'bookmark' }),
    syncCategoriesFromPapers: async () => {},
    libraryStatusCounts: () => ({ total: 0, toRead: 0, inProgress: 0, completed: 0 }),
    renderPaperCard: () => makeEl('card'),
    signOut: async () => true,
    alert() {},
    fetch: async () => ({ ok: true, json: async () => ({ isAuthenticated: true, user: { name: 'Tester' } }) }),
    csrfFetch: async (url, opts) => {
      if (url === '/api/papers') {
        saves.push(JSON.parse(opts.body));
        return { ok: true, json: async () => ({ id: 'e1', ...JSON.parse(opts.body) }) };
      }
      return { ok: true, json: async () => ({}) };
    },
    console: { error() {} },
    setTimeout,
    clearTimeout,
    AbortController
  };
  vm.createContext(ctx);
  vm.runInContext(dashboardSrc, ctx);
  vm.runInContext('categoryIconMap.test = "bookmark"', ctx);

  // 1. crossrefPayload merges journal when Crossref supplies one, preserves existing when Crossref omits it
  const mergedWithCrossref = vm.runInContext(
    'crossrefPayload({ title: "T", journal: "Original J" }, { journal: "Crossref J" })',
    ctx
  );
  assert.equal(mergedWithCrossref.journal, 'Crossref J');
  const mergedWithoutCrossref = vm.runInContext(
    'crossrefPayload({ title: "T", journal: "Original J" }, { journal: "" })',
    ctx
  );
  assert.equal(mergedWithoutCrossref.journal, 'Original J');

  // 2. openManualAddPrefilled populates #journal-input and submit sends it
  ctx.openManualAddPrefilled({
    title: 'OpenAlex Paper',
    author: 'Ada Lovelace',
    publicationDate: '2024',
    doi: '',
    journal: 'Journal of Computing',
    url: 'https://example.org',
    abstract: 'Abstract'
  });
  assert.equal(makeElIfMissing('journal-input').value, 'Journal of Computing');
  makeElIfMissing('category-input').value = 'Test';
  await makeElIfMissing('paper-form').events.submit({ preventDefault() {} });
  assert.equal(saves.length, 1);
  assert.equal(saves[0].journal, 'Journal of Computing');
});
