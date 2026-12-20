// Deterministic regression tests for N-1, N-2, and N-3 remediation.
// Run with: node --test tests/final-n1-n2-n3-remediation.test.js
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const plain = v => JSON.parse(JSON.stringify(v));

const entryId = '111111111111111111111111';
const paperId = '222222222222222222222222';
const catId = '555555555555555555555555';
const owner = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const otherUser = 'bbbbbbbbbbbbbbbbbbbbbbbb';

function loadModule(file, dependencies = {}) {
  const module = { exports: {} };
  vm.runInNewContext(read(file), {
    module,
    exports: module.exports,
    require(name) {
      if (name === '../middleware/externalRateLimit' && !dependencies[name]) {
        return { newDoiRateLimit(req, res, next) { next(); } };
      }
      if (name === '../services/academic/crossrefService' && !dependencies[name]) {
        return { lookupCrossrefDoi() { assert.fail('no lookup expected'); } };
      }
      const pureServices = ['doi', 'metadataComparison', 'paperIdentity'];
      if (pureServices.some(service => name === `../services/academic/${service}`)) {
        return require(path.join(root, 'server/controllers', name));
      }
      if (Object.hasOwn(dependencies, name)) return dependencies[name];
      assert.fail(`Unexpected dependency in ${file}: ${name}`);
    },
    URL, URLSearchParams, Date, Math, Number, Object, Array, String, Boolean, RegExp, Set, Map,
    Error, TypeError, JSON, console: { error() {}, warn() {} }
  }, { filename: file });
  return module.exports;
}

function makeRes() {
  const headers = {};
  return {
    code: 200,
    headers,
    set(k, v) { headers[k] = String(v); return this; },
    status(c) { this.code = c; return this; },
    json(b) { this.body = plain(b); return this; }
  };
}

function matchesVersionFilter(doc, filter) {
  if (filter._id !== doc._id || filter.userId !== doc.userId) return false;
  if (Array.isArray(filter.$or)) {
    return filter.$or.some(clause => {
      if (Object.hasOwn(clause, 'metadataOverrideVersion')) {
        const cond = clause.metadataOverrideVersion;
        if (cond && typeof cond === 'object' && cond.$exists === false) {
          return doc.metadataOverrideVersion === undefined;
        }
        return doc.metadataOverrideVersion === cond;
      }
      return false;
    });
  }
  if (Object.hasOwn(filter, 'metadataOverrideVersion')) {
    return doc.metadataOverrideVersion === filter.metadataOverrideVersion;
  }
  if (Object.hasOwn(filter, 'updatedAt')) {
    return doc.updatedAt.getTime() === filter.updatedAt.getTime();
  }
  return true;
}

function createAtomicPaperHarness({ initialVersion = 0, initialOverrides = { title: 'Original Override' }, fixedTimestampMs = 1780000000000 } = {}) {
  const paper = Object.freeze({
    _id: paperId, title: 'Canonical Title', authors: ['Ada Lovelace'], publicationDate: '2024',
    doi: '10.1234/canonical', journal: 'Nature', url: 'https://example.org', abstract: 'Abstract', citationCount: 10
  });
  const doc = {
    _id: entryId,
    userId: owner,
    paperId: paper,
    category: 'ML',
    tags: ['transformers'],
    readingStatus: 'to-read',
    personalNotes: '',
    dateAdded: new Date(fixedTimestampMs),
    updatedAt: new Date(fixedTimestampMs),
    metadataOverrides: initialOverrides ? { ...initialOverrides } : undefined
  };
  if (initialVersion !== undefined) doc.metadataOverrideVersion = initialVersion;

  const controller = loadModule('server/controllers/paperController.js', {
    '../models/Paper': new Proxy({}, { get() { throw new Error('Shared Paper must never be touched'); } }),
    '../models/UserPaper': {
      findOne(query) {
        return {
          async populate() {
            return query._id === doc._id && query.userId === doc.userId ? { ...doc } : null;
          }
        };
      },
      findOneAndUpdate(filter, update) {
        return {
          async populate() {
            if (!matchesVersionFilter(doc, filter)) return null;
            if (update.$set && Object.hasOwn(update.$set, 'metadataOverrides')) {
              doc.metadataOverrides = { ...update.$set.metadataOverrides };
            }
            if (update.$unset && Object.hasOwn(update.$unset, 'metadataOverrides')) {
              doc.metadataOverrides = undefined;
            }
            if (update.$inc && Object.hasOwn(update.$inc, 'metadataOverrideVersion')) {
              doc.metadataOverrideVersion = (doc.metadataOverrideVersion ?? 0) + update.$inc.metadataOverrideVersion;
            }
            // Deliberately keep updatedAt unchanged to simulate same-millisecond writes!
            doc.updatedAt = new Date(fixedTimestampMs);
            return { ...doc };
          }
        };
      }
    },
    '../middleware/identityContext': { getResearchSubjectId: req => req.user._id },
    '../services/academic/academicSearchService': {}
  });
  return { doc, controller, fixedTimestamp: new Date(fixedTimestampMs).toISOString() };
}

test('N-1: paginated library.js trusts server-matched journal and tag searches without dropping them', () => {
  const nodes = new Map();
  const makeEl = (tag = 'div') => ({
    tagName: tag, value: '', hidden: false, disabled: false, children: [], attributes: {}, style: { setProperty() {} }, events: {},
    classList: { _s: new Set(), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); }, contains(c) { return this._s.has(c); }, toggle(c, f) { const on = f === undefined ? !this._s.has(c) : f; on ? this._s.add(c) : this._s.delete(c); return on; } },
    addEventListener(k, fn) { this.events[k] = fn; }, setAttribute(k, v) { this.attributes[k] = String(v); },
    appendChild(c) { this.children.push(c); return c; }, append(...c) { this.children.push(...c); },
    replaceChildren(...c) { this._t = ''; this.children = c; },
    set textContent(v) { this._t = String(v); this.children = []; },
    get textContent() { return (this._t || '') + this.children.map(c => typeof c === 'string' ? c : c.textContent || '').join(''); },
    set innerHTML(v) { this.replaceChildren(); },
    focus() {}, querySelector() { return makeEl(); }, querySelectorAll() { return []; }
  });
  const get = id => { if (!nodes.has(id)) nodes.set(id, makeEl()); return nodes.get(id); };
  get('academic-status').value = 'all';

  const ctx = vm.createContext({
    document: { getElementById: get, createElement: makeEl, createElementNS: (_, t) => makeEl(t), addEventListener() {}, querySelectorAll: () => [] },
    window: { location: { search: '', pathname: '/library.html', hash: '' }, history: { replaceState() {} } },
    URLSearchParams, console: { error() {} },
    fetch: () => new Promise(() => {}),
    csrfFetch: () => new Promise(() => {})
  });
  vm.runInContext(read('public/js/utils/academicVisuals.js'), ctx);
  vm.runInContext(read('public/js/utils/shared.js'), ctx);
  vm.runInContext(read('public/js/pages/library.js'), ctx);

  // Server returned 2 papers matched by journal ("Nature") and tag ("transformers"),
  // neither of which appears in title or author.
  ctx.serverItems = [
    { id: '1', paperId: 'p1', title: 'Attention Study', author: 'Alice', journal: 'Nature', tags: ['attention'], category: 'AI', readingStatus: 'to-read', dateAdded: '2026-01-02' },
    { id: '2', paperId: 'p2', title: 'Sequence Models', author: 'Bob', journal: 'Science', tags: ['transformers'], category: 'AI', readingStatus: 'to-read', dateAdded: '2026-01-01' }
  ];
  vm.runInContext('serverPaginated = true; allPapers = serverItems; totalMatchingPapers = 2; totalPages = 1;', ctx);

  for (const term of ['nature', 'transformers']) {
    vm.runInContext(`searchTerm = ${JSON.stringify(term)};`, ctx);
    const filtered = vm.runInContext('getFilteredPapers()', ctx);
    assert.equal(filtered.length, 2, `Paginated mode must retain server matches for "${term}"`);
  }

  // Non-paginated legacy mode still applies local title/author filtering
  vm.runInContext('serverPaginated = false; searchTerm = "attention";', ctx);
  assert.equal(vm.runInContext('getFilteredPapers().length', ctx), 1);
});

test('N-2: two simultaneous PATCH requests with same revision inside same millisecond — at most one succeeds', async () => {
  const h = createAtomicPaperHarness({ initialVersion: 1 });
  const r1 = makeRes(), r2 = makeRes();
  await Promise.all([
    h.controller.updatePaperMetadataOverrides({ user: { _id: owner }, params: { id: entryId }, body: { title: 'Winner 1', expectedOverrideVersion: 1, expectedUpdatedAt: h.fixedTimestamp } }, r1),
    h.controller.updatePaperMetadataOverrides({ user: { _id: owner }, params: { id: entryId }, body: { title: 'Winner 2', expectedOverrideVersion: 1, expectedUpdatedAt: h.fixedTimestamp } }, r2)
  ]);
  const codes = [r1.code, r2.code].sort();
  assert.deepEqual(codes, [200, 409]);
  assert.equal(h.doc.metadataOverrideVersion, 2);
  const conflict = r1.code === 409 ? r1 : r2;
  assert.equal(conflict.body.code, 'METADATA_EDIT_CONFLICT');
  assert.equal(conflict.body.latest.metadataOverrideVersion, 2);
});

test('N-2: two simultaneous DELETE requests with same revision — at most one succeeds', async () => {
  const h = createAtomicPaperHarness({ initialVersion: 3 });
  const r1 = makeRes(), r2 = makeRes();
  await Promise.all([
    h.controller.resetPaperMetadataOverrides({ user: { _id: owner }, params: { id: entryId }, body: { expectedOverrideVersion: 3, expectedUpdatedAt: h.fixedTimestamp } }, r1),
    h.controller.resetPaperMetadataOverrides({ user: { _id: owner }, params: { id: entryId }, body: { expectedOverrideVersion: 3, expectedUpdatedAt: h.fixedTimestamp } }, r2)
  ]);
  assert.deepEqual([r1.code, r2.code].sort(), [200, 409]);
  assert.equal(h.doc.metadataOverrideVersion, 4);
  assert.equal(h.doc.metadataOverrides, undefined);
});

test('N-2: simultaneous PATCH and DELETE with same revision inside same millisecond — at most one succeeds', async () => {
  const h = createAtomicPaperHarness({ initialVersion: 0 });
  const rPatch = makeRes(), rDel = makeRes();
  await Promise.all([
    h.controller.updatePaperMetadataOverrides({ user: { _id: owner }, params: { id: entryId }, body: { title: 'Patch First', expectedOverrideVersion: 0, expectedUpdatedAt: h.fixedTimestamp } }, rPatch),
    h.controller.resetPaperMetadataOverrides({ user: { _id: owner }, params: { id: entryId }, body: { expectedOverrideVersion: 0, expectedUpdatedAt: h.fixedTimestamp } }, rDel)
  ]);
  assert.deepEqual([rPatch.code, rDel.code].sort(), [200, 409]);
  assert.equal(h.doc.metadataOverrideVersion, 1);
});

test('N-2: stale revision, legacy record without field, invalid revision, and cross-user isolation', async () => {
  // Legacy record with metadataOverrideVersion === undefined matches expectedOverrideVersion: 0
  const legacy = createAtomicPaperHarness({ initialVersion: undefined, initialOverrides: undefined });
  const ok = makeRes();
  await legacy.controller.updatePaperMetadataOverrides({
    user: { _id: owner }, params: { id: entryId }, body: { title: 'First Override', expectedOverrideVersion: 0 }
  }, ok);
  assert.equal(ok.code, 200);
  assert.equal(ok.body.metadataOverrideVersion, 1);

  // Stale revision 0 after mutation returns 409
  const stale = makeRes();
  await legacy.controller.updatePaperMetadataOverrides({
    user: { _id: owner }, params: { id: entryId }, body: { title: 'Stale Write', expectedOverrideVersion: 0 }
  }, stale);
  assert.equal(stale.code, 409);
  assert.equal(stale.body.code, 'METADATA_EDIT_CONFLICT');
  assert.equal(stale.body.latest.metadataOverrideVersion, 1);

  // Invalid revision returns 400
  for (const bad of [-1, 1.5, '1', null]) {
    const r = makeRes();
    await legacy.controller.updatePaperMetadataOverrides({
      user: { _id: owner }, params: { id: entryId }, body: { title: 'X', expectedOverrideVersion: bad }
    }, r);
    assert.equal(r.code, 400);
  }

  // Cross-user returns non-disclosing 404
  const cross = makeRes();
  await legacy.controller.updatePaperMetadataOverrides({
    user: { _id: otherUser }, params: { id: entryId }, body: { title: 'Hack', expectedOverrideVersion: 1 }
  }, cross);
  assert.equal(cross.code, 404);
  assert.deepEqual(cross.body, { error: 'Paper not found in your library.' });
});

test('N-3: conditional category rename compensation preserves concurrent icon/rename changes and enforces ownership', async () => {
  function categoryHarness({ failUpdateMany = false, concurrentChange = null } = {}) {
    const cat = {
      _id: catId, userId: owner, name: 'Physics', icon: 'atom',
      async save() {
        if (concurrentChange === 'icon') {
          this.saved = { name: this.name, icon: 'star' }; // simulate concurrent icon change
        } else if (concurrentChange === 'rename') {
          this.saved = { name: 'Quantum', icon: this.icon }; // simulate concurrent rename
        } else {
          this.saved = { name: this.name, icon: this.icon };
        }
      }
    };
    cat.saved = { name: cat.name, icon: cat.icon };
    const otherCat = { _id: '666666666666666666666666', userId: otherUser, name: 'Physics', icon: 'leaf' };
    let restoreCalls = 0;
    const controller = loadModule('server/controllers/categoryController.js', {
      '../models/Category': {
        async find(q) { return [cat, otherCat].filter(c => c.userId === q.userId); },
        async findOne(q) { return [cat, otherCat].find(c => c.userId === q.userId && c.name === q.name) || null; },
        async findOneAndUpdate(filter, update) {
          restoreCalls++;
          if (filter._id !== cat._id || filter.userId !== cat.userId) return null;
          if (cat.saved.name !== filter.name || cat.saved.icon !== filter.icon) return null;
          cat.saved = { name: update.$set.name, icon: update.$set.icon };
          cat.name = cat.saved.name;
          cat.icon = cat.saved.icon;
          return cat;
        }
      },
      '../models/UserPaper': {
        async updateMany(q) {
          assert.equal(q.userId, owner);
          if (failUpdateMany) throw new Error('Simulated updateMany failure');
        }
      },
      '../middleware/identityContext': { getResearchSubjectId: req => req.user._id }
    });
    return { cat, otherCat, controller, getRestoreCalls: () => restoreCalls };
  }

  // 1. Rename succeeds
  const okH = categoryHarness();
  const okRes = makeRes();
  await okH.controller.updateCategory({ user: { _id: owner }, params: { name: 'Physics' }, body: { name: 'Astro', icon: 'rocket' } }, okRes);
  assert.equal(okRes.code, 200);
  assert.equal(okH.cat.saved.name, 'Astro');
  assert.equal(okH.otherCat.name, 'Physics');

  // 2. Reassignment fails -> conditional restore restores original state
  const restH = categoryHarness({ failUpdateMany: true });
  const restRes = makeRes();
  await restH.controller.updateCategory({ user: { _id: owner }, params: { name: 'Physics' }, body: { name: 'Astro', icon: 'rocket' } }, restRes);
  assert.equal(restRes.code, 500);
  assert.equal(restH.getRestoreCalls(), 1);
  assert.deepEqual(restH.cat.saved, { name: 'Physics', icon: 'atom' });

  // 3. Reassignment fails after concurrent icon change -> preserves concurrent icon, returns partial failure code
  const iconH = categoryHarness({ failUpdateMany: true, concurrentChange: 'icon' });
  const iconRes = makeRes();
  await iconH.controller.updateCategory({ user: { _id: owner }, params: { name: 'Physics' }, body: { name: 'Astro', icon: 'rocket' } }, iconRes);
  assert.equal(iconRes.code, 500);
  assert.equal(iconRes.body.code, 'CATEGORY_RENAME_PARTIAL_FAILURE');
  assert.deepEqual(iconH.cat.saved, { name: 'Astro', icon: 'star' });

  // 4. Reassignment fails after concurrent rename -> preserves concurrent rename, returns partial failure code
  const renH = categoryHarness({ failUpdateMany: true, concurrentChange: 'rename' });
  const renRes = makeRes();
  await renH.controller.updateCategory({ user: { _id: owner }, params: { name: 'Physics' }, body: { name: 'Astro', icon: 'rocket' } }, renRes);
  assert.equal(renRes.code, 500);
  assert.equal(renRes.body.code, 'CATEGORY_RENAME_PARTIAL_FAILURE');
  assert.deepEqual(renH.cat.saved, { name: 'Quantum', icon: 'rocket' });
});
