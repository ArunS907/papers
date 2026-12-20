// Run with: node --test tests/release-readiness-features.test.js
// Covers Option C metadata overrides, server-side pagination, status dateRead clearing,
// reminder overdue edits / completed history / reopen, and OpenAlex search pagination.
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
const reminderId = '333333333333333333333333';

function loadModule(file, dependencies = {}) {
  const module = { exports: {} };
  vm.runInNewContext(read(file), {
    module, exports: module.exports,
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

function overrideFixture({ updatedAt = '2026-06-01T12:00:00.000Z', initialOverrides = undefined } = {}) {
  const paper = Object.freeze({
    _id: paperId,
    title: 'Canonical Title',
    authors: ['Canonical Author'],
    publicationDate: '2024',
    doi: '10.1234/canonical',
    abstract: 'Canonical abstract',
    journal: 'Canonical Journal',
    url: 'https://example.org/canonical',
    citationCount: 42,
    source: 'openalex',
    externalId: 'W12345',
    createdAt: '2026-01-01T00:00:00.000Z'
  });
  let saves = 0;
  const entry = {
    _id: entryId,
    userId: owner,
    paperId: paper,
    category: 'Neuroscience',
    tags: ['memory'],
    readingStatus: 'completed',
    personalNotes: 'Private note',
    dateAdded: new Date('2026-01-10T00:00:00.000Z'),
    dateRead: new Date('2026-02-01T00:00:00.000Z'),
    updatedAt: new Date(updatedAt),
    metadataOverrides: initialOverrides ? { ...initialOverrides } : undefined,
    async save() {
      saves++;
      this.updatedAt = new Date(this.updatedAt.getTime() + 1000);
    }
  };
  const queries = [];
  const controller = loadModule('server/controllers/paperController.js', {
    '../models/Paper': new Proxy({}, { get() { throw new Error('Shared Paper must never be touched'); } }),
    '../models/UserPaper': {
      findOne(query) {
        queries.push(plain(query));
        return {
          async populate(field) {
            assert.equal(field, 'paperId');
            return query._id === entryId && query.userId === owner ? entry : null;
          }
        };
      }
    },
    '../middleware/identityContext': { getResearchSubjectId: req => req.user._id },
    '../services/academic/academicSearchService': {}
  });
  return { paper, entry, queries, controller, saves: () => saves };
}

test('Option C: PATCH saves personal metadata overrides without touching shared Paper', async () => {
  const f = overrideFixture();
  const res = makeRes();
  await f.controller.updatePaperMetadataOverrides({
    user: { _id: owner },
    params: { id: entryId },
    body: {
      title: '  My Local Title  ',
      authors: ['Ada Lovelace', 'Grace Hopper'],
      publicationDate: '2025-03-14',
      journal: 'Local Journal',
      url: 'https://example.com/local',
      abstract: 'Local abstract',
      expectedUpdatedAt: '2026-06-01T12:00:00.000Z'
    }
  }, res);
  assert.equal(res.code, 200);
  assert.equal(f.saves(), 1);
  assert.equal(res.body.title, 'My Local Title');
  assert.equal(res.body.author, 'Ada Lovelace, Grace Hopper');
  assert.equal(res.body.publicationDate, '2025-03-14');
  assert.equal(res.body.journal, 'Local Journal');
  assert.equal(res.body.url, 'https://example.com/local');
  assert.equal(res.body.abstract, 'Local abstract');
  assert.equal(res.body.canonicalMetadata.title, 'Canonical Title');
  assert.equal(res.body.canonicalMetadata.journal, 'Canonical Journal');
  assert.deepEqual(res.body.overriddenFields.sort(), ['abstract', 'authors', 'journal', 'publicationDate', 'title', 'url']);
  assert.equal(f.paper.title, 'Canonical Title');
  assert.equal(res.body.doi, '10.1234/canonical');
  assert.equal(res.body.citationCount, 42);
});

test('Option C: PATCH supports null per-field reset and DELETE resets all overrides', async () => {
  const f = overrideFixture({ initialOverrides: { title: 'Edited', journal: 'Edited J' } });
  const res1 = makeRes();
  await f.controller.updatePaperMetadataOverrides({
    user: { _id: owner },
    params: { id: entryId },
    body: { title: null, expectedUpdatedAt: f.entry.updatedAt.toISOString() }
  }, res1);
  assert.equal(res1.code, 200);
  assert.equal(res1.body.title, 'Canonical Title');
  assert.equal(res1.body.journal, 'Edited J');
  assert.deepEqual(res1.body.overriddenFields, ['journal']);

  const res2 = makeRes();
  await f.controller.resetPaperMetadataOverrides({
    user: { _id: owner },
    params: { id: entryId },
    body: { expectedUpdatedAt: f.entry.updatedAt.toISOString() }
  }, res2);
  assert.equal(res2.code, 200);
  assert.equal(res2.body.journal, 'Canonical Journal');
  assert.equal(res2.body.overriddenFields, undefined);
});

test('Option C: optimistic concurrency returns 409 METADATA_EDIT_CONFLICT without overwriting', async () => {
  const f = overrideFixture({ updatedAt: '2026-06-01T12:00:00.000Z' });
  const res = makeRes();
  await f.controller.updatePaperMetadataOverrides({
    user: { _id: owner },
    params: { id: entryId },
    body: { title: 'Stale write', expectedUpdatedAt: '2026-05-01T00:00:00.000Z' }
  }, res);
  assert.equal(res.code, 409);
  assert.equal(res.body.code, 'METADATA_EDIT_CONFLICT');
  assert.equal(res.body.latest.title, 'Canonical Title');
  assert.equal(f.saves(), 0);
});

test('Option C: rejects forbidden fields, unsafe URLs, invalid dates, empty title/authors, and oversized values', async () => {
  const badBodies = [
    { doi: '10.9999/spoof' },
    { citationCount: 999 },
    { source: 'manual' },
    { externalId: 'W999' },
    { userId: otherUser },
    { _id: paperId },
    JSON.parse('{"__proto__":"bad"}'),
    { title: '   ' },
    { authors: [] },
    { url: 'javascript:alert(1)' },
    { publicationDate: '2024-02-30' },
    { abstract: 'x'.repeat(15001) },
    { journal: 'x'.repeat(1001) },
    { title: 'x'.repeat(501) },
    { title: 'Bad\u0000Title' }
  ];
  for (const body of badBodies) {
    const f = overrideFixture();
    const res = makeRes();
    await f.controller.updatePaperMetadataOverrides({ user: { _id: owner }, params: { id: entryId }, body }, res);
    assert.equal(res.code, 400, `Expected 400 for ${JSON.stringify(body)}`);
    assert.equal(f.saves(), 0);
  }
});

test('Option C: cross-user and malformed IDs return 404 without leaking existence', async () => {
  const f = overrideFixture();
  for (const [user, id] of [[otherUser, entryId], [owner, 'not-an-object-id']]) {
    const res = makeRes();
    await f.controller.updatePaperMetadataOverrides({
      user: { _id: user }, params: { id }, body: { title: 'Nope' }
    }, res);
    assert.equal(res.code, 404);
    assert.deepEqual(res.body, { error: 'Paper not found in your library.' });
  }
  assert.equal(f.queries.length, 1);
  assert.equal(f.saves(), 0);
});

test('PUT /api/papers/:id clears dateRead when leaving completed status', async () => {
  for (const nextStatus of ['dnf', 'dropped', 'in-progress', 'to-read']) {
    const f = overrideFixture();
    assert.ok(f.entry.dateRead);
    const res = makeRes();
    await f.controller.updatePaper({
      user: { _id: owner },
      params: { id: entryId },
      body: { readingStatus: nextStatus }
    }, res);
    assert.equal(res.code, 200);
    assert.equal(f.entry.dateRead, undefined, `dateRead should clear when moving completed -> ${nextStatus}`);
    assert.equal(res.body.dateRead ?? null, null);
  }
});

test('GET /api/papers supports opt-in server-side pagination, bounding, filters, and keeps array fallback', async () => {
  const items = Array.from({ length: 30 }, (_, i) => ({
    _id: String(i + 1).padStart(24, '0'),
    userId: owner,
    category: i < 20 ? 'CS' : 'Bio',
    readingStatus: i % 2 === 0 ? 'to-read' : 'completed',
    tags: [],
    dateAdded: new Date(Date.UTC(2026, 0, i + 1)),
    paperId: {
      _id: String(i + 100).padStart(24, '0'),
      title: `Paper ${i + 1}`,
      authors: ['Author'],
      publicationDate: '2026'
    }
  }));
  const controller = loadModule('server/controllers/paperController.js', {
    '../models/Paper': {},
    '../models/UserPaper': {
      find(query) {
        assert.equal(query.userId, owner);
        let filtered = items.filter(it => (!query.category || it.category === query.category)
          && (!query.readingStatus || it.readingStatus === query.readingStatus));
        return {
          sort() { return this; },
          async populate() { return filtered; }
        };
      }
    },
    '../middleware/identityContext': { getResearchSubjectId: req => req.user._id },
    '../services/academic/academicSearchService': {}
  });

  // Unpaginated array contract preserved
  const legacyRes = makeRes();
  await controller.getMyPapers({ user: { _id: owner }, query: {} }, legacyRes);
  assert.equal(legacyRes.code, 200);
  assert.ok(Array.isArray(legacyRes.body));
  assert.equal(legacyRes.body.length, 30);

  // Paginated page 2 with limit 10
  const pageRes = makeRes();
  await controller.getMyPapers({ user: { _id: owner }, query: { page: '2', limit: '10', category: 'CS' } }, pageRes);
  assert.equal(pageRes.code, 200);
  assert.equal(pageRes.body.total, 20);
  assert.equal(pageRes.body.page, 2);
  assert.equal(pageRes.body.limit, 10);
  assert.equal(pageRes.body.totalPages, 2);
  assert.equal(pageRes.body.hasMore, false);
  assert.equal(pageRes.body.items.length, 10);

  // Excessive limit capped to 100
  const capRes = makeRes();
  await controller.getMyPapers({ user: { _id: owner }, query: { page: '1', limit: '500' } }, capRes);
  assert.equal(capRes.body.limit, 100);
});

test('GET /api/papers/search forwards page and emits pagination headers', async () => {
  let receivedOpts;
  const controller = loadModule('server/controllers/paperController.js', {
    '../models/Paper': {},
    '../models/UserPaper': {
      findOne(query) {
        return {
          async populate(field) {
            assert.equal(field, 'paperId');
            return query._id === entryId && query.userId === owner
              ? { _id: entryId, userId: owner, paperId: { _id: paperId, title: 'Sample Paper' } }
              : null;
          }
        };
      }
    },
    '../middleware/identityContext': { getResearchSubjectId: req => req.user._id },
    '../services/academic/academicSearchService': {
      async searchAcademicPapers(query, userId, opts) {
        receivedOpts = { query, userId, opts };
        return {
          results: [{ title: 'Result 1', author: 'A', doi: '10.1234/r1' }],
          page: 2,
          perPage: 15,
          totalCount: 40,
          hasMore: true
        };
      }
    }
  });
  const res = makeRes();
  await controller.searchPapers({ user: { _id: owner }, query: { q: 'transformers', page: '2' } }, res);
  assert.equal(res.code, 200);
  assert.equal(receivedOpts.opts.page, 2);
  assert.equal(res.headers['X-Search-Page'], '2');
  assert.equal(res.headers['X-Search-Has-More'], 'true');
  assert.equal(res.headers['X-Search-Total-Count'], '40');
  assert.equal(res.body.length, 1);
});

test('Reminders: overdue note-only edit, includeCompleted history, and reopen ownership', async () => {
  const past = new Date(Date.now() - 3600_000);
  const overdueDoc = {
    _id: reminderId, user: owner, userPaper: entryId, scheduledFor: past,
    timeZone: 'UTC', note: 'Old note', completedAt: null,
    async save() {}
  };
  const completedDoc = {
    _id: '444444444444444444444444', user: owner, userPaper: entryId, scheduledFor: past,
    timeZone: 'UTC', note: 'Done note', completedAt: new Date(Date.now() - 1000)
  };
  const populated = doc => ({
    ...doc,
    userPaper: { _id: entryId, paperId: { _id: paperId, title: 'Sample Paper' } }
  });
  let listQuery;
  const controller = loadModule('server/controllers/reminderController.js', {
    '../models/Reminder': {
      find(query) {
        listQuery = plain(query);
        const rows = query.completedAt === null ? [overdueDoc] : [overdueDoc, completedDoc];
        return {
          sort() { return this; },
          async lean() { return rows; }
        };
      },
      findOne(query) {
        return {
          async lean() {
            return query._id === reminderId && query.user === owner ? overdueDoc : null;
          },
          then(resolve) {
            return resolve(query._id === reminderId && query.user === owner ? overdueDoc : null);
          }
        };
      },
      async findOneAndUpdate(query, update) {
        if (query.user !== owner) return null;
        if (query._id === reminderId && query.completedAt === null) {
          return { ...overdueDoc, ...update.$set };
        }
        if (query._id === completedDoc._id && query.completedAt?.$ne === null) {
          return { ...completedDoc, completedAt: null };
        }
        return null;
      }
    },
    '../models/UserPaper': {
      find(query) {
        assert.equal(query.userId, owner);
        return {
          async populate(field) {
            assert.equal(field, 'paperId');
            return [{ _id: entryId, userId: owner, paperId: { _id: paperId, title: 'Sample Paper' } }];
          }
        };
      },
      findOne(query) {
        return {
          async populate(field) {
            assert.equal(field, 'paperId');
            return query._id === entryId && query.userId === owner
              ? { _id: entryId, userId: owner, paperId: { _id: paperId, title: 'Sample Paper' } }
              : null;
          }
        };
      }
    },
    '../middleware/identityContext': { getResearchSubjectId: req => req.user._id }
  });

  // Overdue note-only edit succeeds with unchanged past scheduledFor
  const editRes = makeRes();
  await controller.update({
    user: { _id: owner },
    params: { id: reminderId },
    body: { scheduledFor: past.toISOString(), timeZone: 'UTC', note: 'Updated overdue note' }
  }, editRes);
  assert.equal(editRes.code, 200);
  assert.equal(editRes.body.reminder.note, 'Updated overdue note');

  // Default list hides completed; includeCompleted=true returns both
  const defaultRes = makeRes();
  await controller.list({ user: { _id: owner }, query: {} }, defaultRes);
  assert.equal(listQuery.completedAt, null);
  assert.equal(defaultRes.body.reminders.length, 1);

  const histRes = makeRes();
  await controller.list({ user: { _id: owner }, query: { includeCompleted: 'true' } }, histRes);
  assert.equal(Object.hasOwn(listQuery, 'completedAt'), false);
  assert.equal(histRes.body.reminders.length, 2);

  // Reopen succeeds for owner on completed reminder, 404 for cross-user or non-completed
  const reopenOk = makeRes();
  await controller.reopen({ user: { _id: owner }, params: { id: completedDoc._id }, body: {} }, reopenOk);
  assert.equal(reopenOk.code, 200);
  assert.equal(reopenOk.body.reminder.completedAt, null);

  const reopenCross = makeRes();
  await controller.reopen({ user: { _id: otherUser }, params: { id: completedDoc._id }, body: {} }, reopenCross);
  assert.equal(reopenCross.code, 404);

  const reopenActive = makeRes();
  await controller.reopen({ user: { _id: owner }, params: { id: reminderId }, body: {} }, reopenActive);
  assert.equal(reopenActive.code, 404);
});
