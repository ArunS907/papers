// Regression tests for Consolidated Standalone Release Remediation (F-01..F-07).
// Run with: node --test tests/consolidated-remediation.test.js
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

function createPaperHarness({ initialUpdatedAt = '2026-06-01T12:00:00.000Z', initialOverrides = undefined, simulateRaceOnAtomicUpdate = false } = {}) {
  const paper = Object.freeze({
    _id: paperId,
    title: 'Canonical Title',
    authors: ['Canonical One', 'Canonical Two'],
    publicationDate: '2024',
    doi: '10.1234/canonical',
    abstract: 'Canonical abstract',
    journal: 'Canonical Journal',
    url: 'https://example.org/canonical',
    citationCount: 15
  });
  const entry = {
    _id: entryId,
    userId: owner,
    paperId: paper,
    category: 'Research',
    tags: ['alpha'],
    readingStatus: 'to-read',
    personalNotes: '',
    dateAdded: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date(initialUpdatedAt),
    metadataOverrides: initialOverrides ? { ...initialOverrides } : undefined,
    async save() {
      this.updatedAt = new Date(this.updatedAt.getTime() + 1000);
    }
  };
  let removeCalls = 0;
  let atomicCalls = [];
  const controller = loadModule('server/controllers/paperController.js', {
    '../models/Paper': new Proxy({}, { get() { throw new Error('Shared Paper must never be touched'); } }),
    '../models/UserPaper': {
      findOne(query) {
        return {
          async populate() {
            return query._id === entryId && query.userId === owner ? entry : null;
          }
        };
      },
      findOneAndUpdate(query, update) {
        atomicCalls.push({ query: plain(query), update: plain(update) });
        return {
          async populate() {
            if (simulateRaceOnAtomicUpdate) {
              // Simulate a concurrent writer advancing updatedAt between findOne and findOneAndUpdate
              entry.updatedAt = new Date(entry.updatedAt.getTime() + 5000);
              entry.metadataOverrides = { ...(entry.metadataOverrides || {}), title: 'Concurrent Winner' };
              return null;
            }
            const matchesOwner = query._id === entryId && query.userId === owner;
            const matchesTime = !query.updatedAt || entry.updatedAt.getTime() === new Date(query.updatedAt).getTime();
            if (!matchesOwner || !matchesTime) return null;
            if (update.$set && Object.hasOwn(update.$set, 'metadataOverrides')) {
              entry.metadataOverrides = { ...update.$set.metadataOverrides };
            }
            if (update.$unset && Object.hasOwn(update.$unset, 'metadataOverrides')) {
              entry.metadataOverrides = undefined;
            }
            entry.updatedAt = new Date(entry.updatedAt.getTime() + 1000);
            return entry;
          }
        };
      }
    },
    '../services/reminderCleanup': {
      async removeLibraryPaper(user, id) {
        removeCalls++;
        return user === owner && id === entryId;
      }
    },
    '../middleware/identityContext': { getResearchSubjectId: req => req.user._id },
    '../services/academic/academicSearchService': {}
  });
  return { entry, paper, controller, atomicCalls, getRemoveCalls: () => removeCalls };
}

test('F-01: PUT /api/papers/:id preserves canonicalMetadata and updatedAt for subsequent override edits', async () => {
  const h = createPaperHarness({ initialOverrides: { journal: 'Edited J' } });
  const getRes = makeRes();
  await h.controller.getPaperById({ user: { _id: owner }, params: { id: entryId } }, getRes);
  assert.equal(getRes.code, 200);
  const t0 = getRes.body.updatedAt;

  // Edit personal details (notes/category)
  const putRes = makeRes();
  await h.controller.updatePaper({
    user: { _id: owner },
    params: { id: entryId },
    body: { notes: 'Updated note', category: 'Updated Cat' }
  }, putRes);
  assert.equal(putRes.code, 200);
  assert.ok(putRes.body.updatedAt, 'PUT response must include updatedAt');
  assert.notEqual(putRes.body.updatedAt, t0);
  assert.equal(putRes.body.canonicalMetadata.journal, 'Canonical Journal');
  assert.equal(putRes.body.canonicalMetadata.author, 'Canonical One, Canonical Two');

  // Subsequent override PATCH using the new updatedAt succeeds atomically
  const patchRes = makeRes();
  await h.controller.updatePaperMetadataOverrides({
    user: { _id: owner },
    params: { id: entryId },
    body: { title: 'After personal edit', expectedUpdatedAt: putRes.body.updatedAt }
  }, patchRes);
  assert.equal(patchRes.code, 200);
  assert.equal(patchRes.body.title, 'After personal edit');
  assert.equal(patchRes.body.canonicalMetadata.title, 'Canonical Title');
  assert.equal(h.atomicCalls.length, 1);
  assert.equal(h.atomicCalls[0].query.userId, owner);
});

test('F-02: paperDetails canonicalValueFor restores canonical authors and never falls back to overridden value', () => {
  const nodes = new Map();
  const makeEl = () => ({
    value: '', hidden: false, disabled: false, children: [], dataset: {}, attributes: {}, className: '',
    scrollHeight: 0, clientHeight: 0, style: {}, events: {},
    classList: { _s: new Set(), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); }, contains(c) { return this._s.has(c); }, toggle(c, f) { const on = f === undefined ? !this._s.has(c) : f; on ? this._s.add(c) : this._s.delete(c); } },
    addEventListener(k, fn) { this.events[k] = fn; }, querySelector() { return makeEl(); },
    appendChild(c) { this.children.push(c); }, append(...c) { this.children.push(...c); },
    replaceChildren(...c) { this._t = ''; this.children = c; },
    set textContent(v) { this._t = String(v); this.children = []; },
    get textContent() { return (this._t || '') + this.children.map(c => c.textContent || '').join(''); },
    setAttribute(k, v) { this.attributes[k] = String(v); }, removeAttribute(k) { delete this.attributes[k]; },
    getAttribute(k) { return this.attributes[k] ?? null; }, focus() {}
  });
  const get = id => { if (!nodes.has(id)) nodes.set(id, makeEl()); return nodes.get(id); };
  const ctx = vm.createContext({
    document: { getElementById: get, querySelectorAll: () => [], addEventListener() {}, createElement: makeEl, createTextNode: t => ({ textContent: String(t) }) },
    window: { location: { search: `?id=${entryId}` }, addEventListener() {} },
    URLSearchParams, URL, fetch: () => new Promise(() => {}), console
  });
  ctx.csrfFetch = ctx.fetch;
  vm.runInContext(read('public/js/utils/academicVisuals.js'), ctx);
  vm.runInContext(read('public/js/pages/paperDetails.js'), ctx);

  // Server emits canonicalMetadata.author (singular) while effective author is overridden
  ctx.fixture = {
    title: 'Overridden Title',
    author: 'My Local Author Override',
    overriddenFields: ['title', 'authors'],
    canonicalMetadata: { title: 'Canonical Title', author: 'Canonical One, Canonical Two', journal: 'Canonical J' }
  };
  assert.equal(vm.runInContext('canonicalValueFor(fixture, "authors")', ctx), 'Canonical One, Canonical Two');
  assert.equal(vm.runInContext('canonicalValueFor(fixture, "title")', ctx), 'Canonical Title');

  // Missing canonical authors returns '' safely instead of overridden author
  ctx.missingCanonical = { author: 'Overridden Only', canonicalMetadata: {} };
  assert.equal(vm.runInContext('canonicalValueFor(missingCanonical, "authors")', ctx), '');
});

test('F-03: atomic conditional findOneAndUpdate detects concurrent race and rejects invalid DELETE expectedUpdatedAt', async () => {
  const race = createPaperHarness({ simulateRaceOnAtomicUpdate: true });
  const res = makeRes();
  await race.controller.updatePaperMetadataOverrides({
    user: { _id: owner },
    params: { id: entryId },
    body: { title: 'Losing Writer', expectedUpdatedAt: '2026-06-01T12:00:00.000Z' }
  }, res);
  assert.equal(res.code, 409);
  assert.equal(res.body.code, 'METADATA_EDIT_CONFLICT');
  assert.equal(res.body.latest.title, 'Concurrent Winner');

  // Invalid expectedUpdatedAt on DELETE returns 400
  const bad = createPaperHarness();
  const delBad = makeRes();
  await bad.controller.resetPaperMetadataOverrides({
    user: { _id: owner },
    params: { id: entryId },
    body: { expectedUpdatedAt: 'not-a-timestamp' }
  }, delBad);
  assert.equal(delBad.code, 400);
  assert.equal(bad.atomicCalls.length, 0);

  // Valid DELETE with matching expectedUpdatedAt resets atomically
  const delOk = makeRes();
  await bad.controller.resetPaperMetadataOverrides({
    user: { _id: owner },
    params: { id: entryId },
    body: { expectedUpdatedAt: '2026-06-01T12:00:00.000Z' }
  }, delOk);
  assert.equal(delOk.code, 200);
  assert.equal(bad.atomicCalls.length, 1);
  assert.equal(bad.atomicCalls[0].query.userId, owner);
});

test('F-04: deletePaper rejects malformed IDs before DB access and returns indistinguishable 404s', async () => {
  const h = createPaperHarness();
  for (const id of ['invalid', '', '123', 'zzzzzzzzzzzzzzzzzzzzzzzz']) {
    const res = makeRes();
    await h.controller.deletePaper({ user: { _id: owner }, params: { id } }, res);
    assert.equal(res.code, 404);
    assert.deepEqual(res.body, { error: 'Paper not found in your library.' });
  }
  assert.equal(h.getRemoveCalls(), 0, 'Malformed IDs must never reach removeLibraryPaper');

  // Cross-user and valid nonexistent IDs return identical 404
  const cross = makeRes();
  await h.controller.deletePaper({ user: { _id: otherUser }, params: { id: entryId } }, cross);
  assert.equal(cross.code, 404);
  assert.deepEqual(cross.body, { error: 'Paper not found in your library.' });

  // Owner succeeds
  const ok = makeRes();
  await h.controller.deletePaper({ user: { _id: owner }, params: { id: entryId } }, ok);
  assert.equal(ok.code, 200);
});

test('F-05: saveCategory and updateCategory enforce type, length, control-char, case-insensitive uniqueness, and rollback on failed updateMany', async () => {
  let categories = [{ _id: 'c1', name: 'Biology', icon: 'leaf', userId: owner, async save() {} }];
  let failPaperUpdate = false;
  const controller = loadModule('server/controllers/categoryController.js', {
    '../models/Category': {
      async find(q) { return categories.filter(c => c.userId === q.userId); },
      async findOne(q) { return categories.find(c => c.userId === q.userId && c.name === q.name) || null; },
      async findOneAndUpdate(q, u) {
        if (q._id) {
          const match = categories.find(c => c._id === q._id && c.userId === q.userId && c.name === q.name && c.icon === q.icon);
          if (!match) return null;
          match.name = u.$set.name;
          match.icon = u.$set.icon;
          return match;
        }
        let existing = categories.find(c => c.userId === q.userId && c.name === q.name);
        if (existing) { existing.icon = u.$set.icon; return existing; }
        existing = { _id: `c${categories.length + 1}`, userId: q.userId, name: q.name, icon: u.$set.icon, async save() {} };
        categories.push(existing);
        return existing;
      }
    },
    '../models/UserPaper': {
      async updateMany() { if (failPaperUpdate) throw new Error('Simulated updateMany failure'); }
    },
    '../middleware/identityContext': { getResearchSubjectId: req => req.user._id }
  });

  // Invalid types, blank, overlength, control chars rejected with 400
  for (const body of [null, [], { name: 123 }, { name: '  ' }, { name: 'x'.repeat(81) }, { name: 'Bad\nName' }, { name: 'Valid', icon: 42 }, { name: 'Valid', icon: 'bad\u0000' }]) {
    const res = makeRes();
    await controller.saveCategory({ user: { _id: owner }, body }, res);
    assert.equal(res.code, 400, `Expected 400 for ${JSON.stringify(body)}`);
  }

  // Case-insensitive duplicate reuses existing "Biology" instead of creating "biology"
  const dup = makeRes();
  await controller.saveCategory({ user: { _id: owner }, body: { name: 'biology', icon: 'brain' } }, dup);
  assert.equal(dup.code, 200);
  assert.equal(dup.body.name, 'Biology');
  assert.equal(categories.length, 1);

  // Rename conflict differing only by case returns 409
  await controller.saveCategory({ user: { _id: owner }, body: { name: 'Physics', icon: 'atom' } }, makeRes());
  const renameConflict = makeRes();
  await controller.updateCategory({ user: { _id: owner }, params: { name: 'Physics' }, body: { name: 'BIOLOGY', icon: 'atom' } }, renameConflict);
  assert.equal(renameConflict.code, 409);

  // Rename compensates if UserPaper.updateMany fails
  failPaperUpdate = true;
  const renameFail = makeRes();
  await controller.updateCategory({ user: { _id: owner }, params: { name: 'Physics' }, body: { name: 'Astrophysics', icon: 'star' } }, renameFail);
  assert.equal(renameFail.code, 500);
  const physics = categories.find(c => c.name === 'Physics');
  assert.ok(physics, 'Failed rename must restore original category name');
  assert.equal(physics.icon, 'atom');
});

test('F-06: paginated GET /api/papers returns complete user-scoped facets spanning later pages', async () => {
  const entries = Array.from({ length: 30 }, (_, i) => ({
    _id: String(i + 1).padStart(24, '0'),
    userId: owner,
    category: i < 24 ? 'Main' : 'Later Page Category',
    readingStatus: 'to-read',
    tags: [],
    dateAdded: new Date(Date.UTC(2026, 0, 30 - i)),
    paperId: {
      _id: String(i + 100).padStart(24, '0'),
      title: `Paper ${i + 1}`,
      authors: ['Author'],
      publicationDate: '2026',
      academicClassification: i < 24
        ? { domain: { id: 'd1', name: 'Computer Science' }, field: { id: 'f1', name: 'AI' }, subfield: { id: 'sf1', name: 'ML' } }
        : { domain: { id: 'd2', name: 'Life Sciences' }, field: { id: 'f2', name: 'Neuroscience' }, subfield: { id: 'sf2', name: 'Memory' } }
    }
  }));
  const controller = loadModule('server/controllers/paperController.js', {
    '../models/Paper': {},
    '../models/UserPaper': {
      find(q) {
        assert.equal(q.userId, owner);
        return { sort() { return this; }, async populate() { return entries; } };
      }
    },
    '../middleware/identityContext': { getResearchSubjectId: req => req.user._id },
    '../services/academic/academicSearchService': {}
  });

  // Page 1 with limit 10 (3 total pages) includes facets from page 3!
  const res = makeRes();
  await controller.getMyPapers({ user: { _id: owner }, query: { page: '1', limit: '10' } }, res);
  assert.equal(res.code, 200);
  assert.equal(res.body.items.length, 10);
  assert.equal(res.body.totalPages, 3);
  assert.ok(res.body.facets.categories.includes('Later Page Category'));
  assert.ok(res.body.facets.domains.some(d => d.id === 'd2' && d.name === 'Life Sciences'));
  assert.ok(res.body.facets.subfields.some(sf => sf.id === 'sf2' && sf.fieldId === 'f2'));
});
