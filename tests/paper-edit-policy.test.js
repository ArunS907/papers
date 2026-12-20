// Run with: node --test tests/paper-edit-policy.test.js
// Loads only source and mocks: no application startup, credentials, or database.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const entryId = '111111111111111111111111';
const paperId = '222222222222222222222222';
const plain = value => JSON.parse(JSON.stringify(value));

function loadModule(file, dependencies) {
  const module = { exports: {} };
  vm.runInNewContext(read(file), {
    module, exports: module.exports,
    require(name) {
      if (name === '../middleware/externalRateLimit' && !dependencies[name]) return { newDoiRateLimit(req, res, next) { next(); } };
      if (name === '../services/academic/crossrefService' && !dependencies[name]) return { lookupCrossrefDoi() { assert.fail('no lookup expected'); } };
      const pureServices = ['doi', 'metadataComparison', 'paperIdentity'];
      if (pureServices.some(service => name === `../services/academic/${service}`)) {
        return require(path.join(root, 'server/controllers', name));
      }
      assert.ok(Object.hasOwn(dependencies, name), `Unexpected dependency: ${name}`);
      return dependencies[name];
    },
    console: { error() {} }
  }, { filename: file });
  return module.exports;
}

function fixture() {
  const paper = Object.freeze({
    _id: paperId, title: 'Shared fixture', authors: ['Original author'],
    publicationDate: '2026', doi: 'fixture-doi', abstract: 'Original abstract',
    journal: 'Original journal', url: 'https://example.com/', citationCount: 3,
    source: 'manual', externalId: 'external-fixture', createdAt: '2026-01-01'
  });
  let saves = 0;
  const entry = {
    _id: entryId, userId: 'owner', paperId: paper, category: 'Original category',
    tags: [], readingStatus: 'to-read', personalNotes: '', dateAdded: '2026-01-01',
    async save() { saves++; }
  };
  const queries = [];
  const controller = loadModule('server/controllers/paperController.js', {
    '../models/Paper': new Proxy({}, { get() { throw new Error('Shared Paper access during edit'); } }),
    '../models/UserPaper': {
      findOne(query) {
        queries.push(plain(query));
        return { async populate(field) {
          assert.equal(field, 'paperId');
          return query._id === entryId && query.userId === 'owner' ? entry : null;
        } };
      }
    },
    '../middleware/identityContext': { getResearchSubjectId: req => req.user._id },
    '../services/academic/academicSearchService': {}
  });
  async function update(body, user = 'owner', id = entryId) {
    const res = { code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = plain(body); return this; } };
    await controller.updatePaper({ body, user: { _id: user }, params: { id } }, res);
    return res;
  }
  return { paper, entry, queries, update, saves: () => saves };
}

test('owner edits personal fields without touching shared metadata', async () => {
  const f = fixture();
  const before = plain(f.paper);
  const res = await f.update({ category: ' New category ', tags: 'one, two', readingStatus: 'in-progress', notes: 'My notes' });
  assert.equal(res.code, 200);
  assert.equal(res.body.category, 'New category');
  assert.deepEqual(res.body.tags, ['one', 'two']);
  assert.equal(res.body.notes, 'My notes');
  assert.ok(f.entry.dateStarted);
  assert.equal(f.saves(), 1);
  assert.deepEqual(plain(f.paper), before);
  assert.deepEqual(f.queries, [{ _id: entryId, userId: 'owner' }]);
  assert.equal(res.body.paperId, paperId);
  assert.equal(res.body.title, before.title);
});

test('reading timestamps stay server-managed; arrays and empty notes remain supported', async () => {
  const f = fixture();
  assert.equal((await f.update({ readingStatus: 'in-progress' })).code, 200);
  const started = f.entry.dateStarted;
  const res = await f.update({ readingStatus: 'completed', tags: ['tag'], notes: '' });
  assert.equal(res.code, 200);
  assert.equal(f.entry.dateStarted, started);
  assert.ok(f.entry.dateRead);
  assert.deepEqual(res.body.tags, ['tag']);
  assert.equal(res.body.notes, '');
});

test('other users, unknown IDs, shared Paper IDs and malformed IDs receive the same 404', async () => {
  const f = fixture();
  const attempts = [
    ['other', entryId], ['owner', '333333333333333333333333'],
    ['owner', paperId], ['owner', 'invalid']
  ];
  for (const [user, id] of attempts) {
    const res = await f.update({ notes: 'Unauthorized' }, user, id);
    assert.equal(res.code, 404);
    assert.deepEqual(res.body, { error: 'Paper not found in your library.' });
  }
  assert.equal((await f.update({ title: 'Forbidden' }, 'other')).code, 404);
  assert.equal(f.saves(), 0);
  assert.equal(f.entry.personalNotes, '');
});

const forbiddenFields = [
  'title', 'author', 'authors', 'abstract', 'doi', 'publicationDate', 'journal',
  'url', 'citationCount', 'source', 'externalId', 'createdAt',
  'userId', 'paperId', '_id', '__v', 'dateAdded', 'dateStarted', 'dateRead',
  'pdfReference', 'personalNotes', '$set', 'paperId.title', '__proto__', 'unknown'
];
for (const field of forbiddenFields) {
  test(`rejects ${field} without partially saving permitted fields`, async () => {
    const f = fixture();
    const before = plain(f.entry);
    const res = await f.update({ [field]: 'Forbidden', notes: 'Must not save' });
    assert.equal(res.code, 400);
    assert.match(res.body.error, /read-only/);
    assert.equal(f.saves(), 0);
    assert.deepEqual(plain(f.entry), before);
  });
}

test('malformed personal fields produce JSON 400 without saving', async () => {
  for (const body of [null, [], 'text', { category: ' ' }, { category: {} },
    { notes: null }, { tags: {} }, { tags: [1] }, { tags: null }, { readingStatus: 'invalid' }]) {
    const f = fixture();
    const res = await f.update(body);
    assert.equal(res.code, 400);
    assert.equal(typeof res.body.error, 'string');
    assert.equal(f.saves(), 0);
  }
});

test('missing shared record returns 404; model validation and save failures return JSON', async () => {
  const f = fixture();
  f.entry.paperId = null;
  assert.equal((await f.update({ notes: 'note' })).code, 404);
  assert.equal(f.saves(), 0);
  for (const [name, status] of [['ValidationError', 400], ['Error', 500]]) {
    const g = fixture();
    g.entry.save = async () => { const error = new Error('fixture'); error.name = name; throw error; };
    const res = await g.update({ notes: 'note' });
    assert.equal(res.code, status);
    assert.equal(typeof res.body.error, 'string');
  }
});

test('paper routes require authentication before update registration', () => {
  const auth = loadModule('server/middleware/authMiddleware.js', { './identityContext': { getIdentityContext() {} } });
  const calls = [];
  const router = {};
  for (const method of ['use', 'get', 'post', 'put', 'patch', 'delete']) router[method] = (...args) => calls.push([method, ...args]);
  const updatePaper = () => {};
  loadModule('server/routes/paperRoutes.js', {
    express: { Router: () => router }, '../middleware/authMiddleware': auth,
    '../middleware/identityContext': { requireResearchIdentity() {} },
    '../middleware/externalRateLimit': require('../server/middleware/externalRateLimit'),
    '../controllers/paperController': { updatePaper },
    '../controllers/paperVerificationController': { verifyDoi() {} }
  });
  assert.equal(calls[0][0], 'use');
  assert.equal(calls[0][1], auth.ensureResearchAuthenticated);
  assert.equal(calls[0].length, 3);
  assert.ok(calls.some(call => call[0] === 'put' && call[1] === '/:id' && call[2] === updatePaper));
  let status, body, next = false;
  auth.ensureAuthenticated({ isAuthenticated: () => false }, {
    status(code) { status = code; return this; }, json(value) { body = value; }
  }, () => { next = true; });
  assert.equal(status, 401);
  assert.equal(typeof body.error, 'string');
  assert.equal(next, false);
});

test('creation accepts reviewed metadata; reuse does not overwrite an existing Paper', async () => {
  let created, personal, existing = null;
  const controller = loadModule('server/controllers/paperController.js', {
    '../middleware/identityContext': { getResearchSubjectId: req => req.user._id },
    '../services/academic/crossrefService': { async lookupCrossrefDoi() { return { title: body.title, authors: [body.author], doi: body.doi, publicationDate: body.publicationDate }; } },
    '../models/Paper': {
      find() { return { async sort() { return existing ? [existing] : []; } }; },
      async create(data) { created = plain(data); return { ...data, _id: paperId }; }
    },
    '../models/UserPaper': {
      async findOne() { return null; },
      async create(data) { personal = data; return { ...data, _id: entryId }; }
    },
    '../services/academic/academicSearchService': {}
  });
  const body = { title: 'Reviewed paper title about cognitive performance', author: 'Reviewed author', publicationDate: '2025',
    doi: '10.1234/unique-fixture', abstract: 'Reviewed abstract', url: 'https://example.com/',
    category: 'Test', readingStatus: 'to-read', notes: 'Private' };
  const res = { status(code) { this.code = code; return this; }, json(data) { this.body = data; } };
  await controller.createPaper({ body, user: { _id: 'owner' } }, res);
  assert.equal(res.code, 201);
  for (const key of ['title', 'publicationDate', 'doi', 'abstract', 'url']) assert.equal(created[key], body[key]);
  assert.deepEqual(created.authors, [body.author]);
  assert.equal(personal.userId, 'owner');
  existing = Object.freeze({ ...created, _id: paperId });
  created = null;
  await controller.createPaper({ body: { ...body, title: 'Different review title' }, user: { _id: 'other' } }, res);
  assert.equal(res.code, 201);
  assert.equal(created, null);
  assert.equal(res.body.title, 'Reviewed paper title about cognitive performance');
  assert.equal(personal.userId, 'other');
});

function pageFixture(page, script) {
  const nodes = new Map();
  const html = read(`public/${page}.html`);
  function element(id = '') {
    const tag = [...html.matchAll(/<(?:input|textarea|select)\b[^>]*>/g)].find(match => match[0].includes(`id="${id}"`));
    return { value: '', disabled: !!tag && /\bdisabled\b/.test(tag[0]), hidden: false, children: [], dataset: {}, attributes: {}, className: '',
      classList: { _set: new Set(), add(name) { this._set.add(name); }, remove(name) { this._set.delete(name); }, contains(name) { return this._set.has(name); }, toggle(name, force) { const on = force === undefined ? !this._set.has(name) : force; if (on) this._set.add(name); else this._set.delete(name); return on; } },
      scrollHeight: 0, clientHeight: 0,
      style: {}, events: {}, addEventListener(name, callback) { this.events[name] = callback; },
      querySelector() { return element(); }, reset() {}, focus() {}, appendChild(child) { this.children.push(child); },
      append(...children) { this.children.push(...children); },
      _text: '',
      set textContent(value) { this._text = String(value); this.children = []; },
      get textContent() { return this._text + this.children.map(child => child.textContent).join(''); },
      replaceChildren(...children) { this._text = ''; this.children = children; },
      removeAttribute(key) { delete this.attributes[key]; },
      setAttribute(key, value) { this.attributes[key] = String(value); },
      getAttribute(key) { return this.attributes[key] ?? null; } };
  }
  const get = id => { if (!nodes.has(id)) nodes.set(id, element(id)); return nodes.get(id); };
  const context = vm.createContext({
    document: { getElementById: get, querySelectorAll: () => [], addEventListener() {},
      createElement: () => element(), createElementNS: () => element(),
      createTextNode: text => ({ textContent: String(text) }) },
    window: { location: { search: `?id=${entryId}` } }, URLSearchParams, URL,
    fetch: () => new Promise(() => {}), renderIconPicker() {}, console
  });
  context.csrfFetch = (...args) => context.fetch(...args);
  vm.runInContext(read('public/js/utils/academicVisuals.js'), context);
  vm.runInContext(read(`public/js/pages/${script}.js`), context);
  return { get, context, run: code => vm.runInContext(code, context) };
}

test('details edit enables only personal fields and sends only the allowed payload', async () => {
  const p = pageFixture('paper-details', 'paperDetails');
  p.run('setEditing(true)');
  for (const field of ['pubdate', 'abstract']) assert.equal(p.get(`${field}-input`).disabled, true);
  const html = read('public/paper-details.html');
  assert.match(html, /<h2\b[^>]*id="title-input"/);
  for (const field of ['author', 'doi', 'url']) assert.match(html, new RegExp(`<output\\b[^>]*id="${field}-input"`));
  for (const field of ['category', 'status', 'tags', 'notes']) assert.equal(p.get(`${field}-input`).disabled, false);
  let sent;
  p.context.fetch = async (url, options) => {
    assert.equal(url, `/api/papers/${entryId}`);
    assert.equal(options.method, 'PUT');
    sent = JSON.parse(options.body);
    return { ok: true, json: async () => ({ title: 'Original', author: 'Author', ...sent, tags: ['tag'] }) };
  };
  p.get('category-input').value = 'Personal';
  p.get('status-input').value = 'completed';
  p.get('tags-input').value = 'tag';
  p.get('notes-input').value = 'note';
  p.get('title-input').disabled = false;
  p.get('title-input').textContent = 'Handcrafted DOM change';
  await p.get('details-form').events.submit({ preventDefault() {} });
  assert.deepEqual(sent, { category: 'Personal', readingStatus: 'completed', tags: 'tag', notes: 'note' });
  assert.equal(p.get('title-input').textContent, 'Original');
  for (const field of ['category', 'status', 'tags', 'notes']) assert.equal(p.get(`${field}-input`).disabled, true);
});

test('details render complete academic metadata as literal text, including long authors', () => {
  const p = pageFixture('paper-details', 'paperDetails');
  const data = { title: '<img src=x onerror=alert(1)> ' + 'Long title '.repeat(30),
    author: '<b>Author</b>, ' + 'Another Author, '.repeat(50),
    doi: '10.1234/<b>fixture</b>', url: 'https://example.com/' + 'long'.repeat(50) };
  p.context.metadataFixture = data;
  p.run('fillForm(metadataFixture)');
  for (const field of ['title', 'author', 'doi', 'url']) assert.equal(p.get(`${field}-input`).textContent, data[field]);
});

test('Paper Details uses the current cover renderer and only saved metadata for its hero', () => {
  const p = pageFixture('paper-details', 'paperDetails');
  p.context.data = { title: '<b>Literal paper</b>', author: 'Ada, Grace', category: 'Personal',
    publicationDate: '2026', readingStatus: 'in-progress',
    doi: '10.1234/example', url: 'https://example.org/paper', abstract: '',
    academicClassification: { field: { id: 'https://openalex.org/fields/17', name: 'Computer Science' } } };
  p.run('fillForm(data)');
  const cover = p.get('detail-cover').children[0];
  assert.match(cover.className, /paper-card academic-paper/);
  assert.equal(cover.children[0].attributes.class, 'academic-illustration');
  assert.match(cover.children[1].className, /academic-cover/);
  assert.equal(cover.children[2].children[0].textContent, '<b>Literal paper</b>');
  assert.equal(p.get('title-input').textContent, '<b>Literal paper</b>');
  assert.equal(p.get('breadcrumb-category').href, 'category.html?cat=Personal');
  assert.equal(p.get('open-paper-link').href, 'https://example.org/paper');
  assert.equal(p.get('hero-academic-context').textContent, 'Computer Science');
  p.run('delete data.doi; delete data.url; delete data.publicationDate; delete data.academicClassification; fillForm(data)');
  for (const id of ['detail-doi', 'detail-url', 'detail-pubdate', 'open-paper-link', 'hero-academic-context'])
    assert.equal(p.get(id).hidden, true, `${id} should be omitted when unavailable`);
  assert.equal(p.get('detail-cover').children[0].children[1].children[1].textContent, 'Research paper');
  assert.equal(p.get('mobile-abstract').textContent, 'No abstract available.');
  p.run('data.doi = "10.1234/only-doi"; fillForm(data)');
  assert.equal(p.get('open-paper-link').href, 'https://doi.org/10.1234/only-doi');
  p.run('data.doi = "javascript:alert(1)"; fillForm(data)');
  assert.equal(p.get('open-paper-link').hidden, true);
});

test('Paper Details presents existing sections responsively without mockup-only features', () => {
  const html = read('public/paper-details.html');
  const css = read('public/css/paper-details.css');
  for (const id of ['detail-cover', 'detail-abstract', 'detail-notes', 'detail-category',
    'detail-status', 'detail-tags', 'detail-doi', 'detail-url', 'academic-metadata'])
    assert.match(html, new RegExp(`id="${id}"`));
  assert.match(html, /class="paper-detail-layout"/);
  assert.match(html, /href="library\.html">Library<\/a>/);
  assert.match(css, /@media \(max-width: 600px\)/);
  assert.doesNotMatch(html, /Add to Project|Related Papers|Citations \(|Versions \(|Open PDF|Reading Tracker|Upgrade to Pro/);
  assert.match(read('public/dashboard.html'), /<title>CogniShelf — Home<\/title>/);
  assert.match(read('public/library.html'), /Back to Home/);
  assert.match(html, /id="status-input" disabled required/);
});

test('Paper Details reuses the library search handoff on desktop only', () => {
  const html = read('public/paper-details.html');
  const shell = read('public/js/utils/mobileShell.js');
  const css = read('public/css/style.css');
  const script = read('public/js/pages/paperDetails.js');
  assert.match(html, /id="nav-search-input"[^>]*placeholder="Search your library…"/);
  assert.match(html, /aria-label="Search your library"/);
  assert.match(script, /library\.html\?q=\$\{encodeURIComponent\(navSearchInput\.value\.trim\(\)\)\}/);
  assert.match(shell, /if \(drawerMode\.matches && page !== 'paper-details\.html'\)/);
  assert.match(css, /:not\(\[data-mobile-page="paper-details"\]\) \.masthead \.nav-search/);
});

test('Paper Details desktop layout keeps the hero compact and gives Abstract the full row', () => {
  const css = read('public/css/paper-details.css');
  assert.match(css, /grid-template-columns: 220px minmax\(0,1fr\); gap: 20px;[^}]*padding: 18px 22px/);
  assert.match(css, /width: 220px; height: 220px; flex: none; aspect-ratio: 1; padding: 12px/);
  assert.match(css, /@media \(min-width: 761px\) and \(max-width: 1280px\)[\s\S]*grid-template-columns: 220px minmax\(0,1fr\); gap: 20px; padding: 18px 20px/);
  assert.match(css, /width: 220px; height: 220px; padding: 12px/);
  assert.match(css, /font: 600 clamp\(2\.125rem,2\.6vw,2\.625rem\)/);
  assert.match(css, /\.paper-reading-column \{ display: contents; \}/);
  assert.match(css, /\.paper-detail-layout \.detail-abstract \{ grid-column: 1 \/ -1; grid-row: 1; \}/);
  assert.match(css, /\.paper-detail-layout \.detail-notes \{ grid-column: 1; grid-row: 2; \}/);
  assert.match(css, /\.paper-facts-column \{[^}]*grid-column: 2; grid-row: 2;/);
  assert.match(css, /width: 98px; height: 112px/);
  assert.match(css, /\.paper-detail-layout \{ display: flex; flex-direction: column;/);
});

test('Abstract disclosure expands literal content only when the rendered preview overflows', () => {
  const p = pageFixture('paper-details', 'paperDetails');
  const abstract = '<b>Literal abstract</b> ' + 'Research finding. '.repeat(80);
  p.get('mobile-abstract').scrollHeight = 180;
  p.get('mobile-abstract').clientHeight = 90;
  p.context.data = { title: 'Paper', author: 'Author', abstract };
  p.run('fillForm(data)');
  assert.equal(p.get('mobile-abstract').textContent, abstract);
  assert.equal(p.get('mobile-abstract').classList.contains('abstract-expanded'), false,
    'long abstracts start in the collapsed state');
  assert.equal(p.get('abstract-toggle-btn').hidden, false);
  assert.equal(p.get('abstract-toggle-btn').attributes['aria-expanded'], 'false');
  assert.equal(p.get('abstract-toggle-btn').textContent, 'Show full abstract ↓');
  p.get('abstract-toggle-btn').events.click();
  assert.equal(p.get('abstract-toggle-btn').attributes['aria-expanded'], 'true');
  assert.equal(p.get('abstract-toggle-btn').textContent, 'Show less ↑');
  assert.equal(p.get('abstract-toggle-btn').attributes['aria-label'], 'Show less abstract');
  assert.equal(p.get('mobile-abstract').classList.contains('abstract-expanded'), true);
  p.get('abstract-toggle-btn').events.click();
  assert.equal(p.get('abstract-toggle-btn').attributes['aria-expanded'], 'false');
  assert.equal(p.get('abstract-toggle-btn').textContent, 'Show full abstract ↓');
});

test('short and missing abstracts do not show a disclosure control', () => {
  const p = pageFixture('paper-details', 'paperDetails');
  p.get('mobile-abstract').scrollHeight = 40;
  p.get('mobile-abstract').clientHeight = 90;
  p.context.data = { title: 'Paper', author: 'Author', abstract: 'Short abstract.' };
  p.run('fillForm(data)');
  assert.equal(p.get('abstract-toggle-btn').hidden, true);
  p.context.data = { title: 'Paper', author: 'Author' };
  p.run('fillForm(data)');
  assert.equal(p.get('mobile-abstract').textContent, 'No abstract available.');
  assert.equal(p.get('abstract-toggle-btn').hidden, true);
  const css = read('public/css/paper-details.css');
  assert.match(css, /-webkit-line-clamp: 6/);
  assert.match(css, /-webkit-line-clamp: 8/);
  assert.match(css, /max-height: 10\.08rem;[\s\S]*-webkit-line-clamp: 6/);
  assert.match(css, /max-height: 11\.88rem/);
  assert.match(css, /#mobile-abstract\.abstract-expanded \{ display: block; max-height: none; overflow: visible; \}/);
  assert.match(css, /\.abstract-toggle \{\r?\n  display: inline-flex; align-items: center; width: auto; min-height: 40px/);
  assert.match(css, /\.abstract-toggle:hover \{ text-decoration: underline/);
});

test('Paper Details mobile actions preserve behavior with a compact secondary hierarchy', () => {
  const p = pageFixture('paper-details', 'paperDetails');
  const html = read('public/paper-details.html');
  const css = read('public/css/paper-details.css');
  assert.match(html, /id="open-paper-link"[^>]*class="btn-brass"/);
  assert.match(html, /id="edit-btn"[^>]*>[\s\S]*class="edit-label-mobile">Edit details/);
  assert.match(html, /id="edit-btn"[^>]*>[\s\S]*class="edit-label-desktop">Edit your details/);
  assert.match(html, /id="delete-btn"[^>]*>[\s\S]*Remove from library/);
  assert.match(css, /#open-paper-link[^}]*min-height:\s*46px/);
  assert.match(css, /#edit-btn\s*\{[^}]*min-height:\s*43px/);
  assert.match(css, /#delete-btn\s*\{[^}]*min-height:\s*44px/);
  p.get('delete-btn').events.click();
  assert.equal(p.get('delete-confirm-modal').hidden, false, 'remove action still opens the confirmation dialog');
});

test('author disclosure appears only for actual overflow and keeps full literal content', () => {
  const p = pageFixture('paper-details', 'paperDetails');
  const authors = '<b>Author One</b>, ' + 'Author Two, '.repeat(30);
  p.get('author-input').scrollHeight = 88;
  p.get('author-input').clientHeight = 48;
  p.context.data = { title: 'Paper', author: authors };
  p.run('fillForm(data)');
  assert.equal(p.get('author-input').textContent, authors);
  assert.equal(p.get('author-toggle-btn').hidden, false);
  assert.equal(p.get('author-toggle-btn').textContent, 'Show all authors');
  assert.equal(p.get('author-toggle-btn').attributes['aria-label'], 'Show all authors');
  assert.equal(p.get('author-toggle-btn').attributes['aria-expanded'], 'false');
  p.get('author-toggle-btn').events.click();
  assert.equal(p.get('author-input').className.includes('authors-expanded'), true);
  assert.equal(p.get('author-toggle-btn').attributes['aria-expanded'], 'true');
  assert.equal(p.get('author-toggle-btn').textContent, 'Show fewer authors');
  assert.equal(p.get('author-toggle-btn').attributes['aria-label'], 'Show fewer authors');
  p.get('author-toggle-btn').events.click();
  assert.equal(p.get('author-input').className.includes('authors-expanded'), false);
  assert.equal(p.get('author-toggle-btn').attributes['aria-expanded'], 'false');
});

test('short author lists have no disclosure and long lists use responsive line clamps', () => {
  const p = pageFixture('paper-details', 'paperDetails');
  p.get('author-input').scrollHeight = 42;
  p.get('author-input').clientHeight = 48;
  p.context.data = { title: 'Paper', author: 'Ada Lovelace, Grace Hopper' };
  p.run('fillForm(data)');
  assert.equal(p.get('author-toggle-btn').hidden, true);
  const css = read('public/css/paper-details.css');
  assert.match(css, /-webkit-line-clamp:\s*2/);
  assert.match(css, /-webkit-line-clamp:\s*4/);
  assert.match(css, /padding:\s*14px 16px calc\(128px \+ env\(safe-area-inset-bottom\)\)/);
  assert.match(css, /paper-detail-layout \{ display: grid;[^}]*margin: 22px 0 0/);
});

test('details fillForm adds only available academic names and hides the section for legacy papers', () => {
  const p = pageFixture('paper-details', 'paperDetails');
  p.context.data = { title: 'Paper', author: 'Author', category: 'Personal', academicClassification: {
    field: { id: 'https://openalex.org/fields/13', name: '<b>Academic field</b>' },
    subfield: { id: 'https://openalex.org/subfields/1307', name: '<img src=x onerror=alert(1)>' }
  } };
  p.run('fillForm(data)');
  const section = p.get('academic-metadata');
  assert.equal(section.hidden, false);
  const values = section.children[1].children;
  assert.equal(values.length, 4, 'Absent domain/topic must not produce empty labels');
  assert.equal(values[1].textContent, '<b>Academic field</b>');
  assert.equal(values[3].textContent, '<img src=x onerror=alert(1)>');
  assert.equal(p.get('category-input').value, 'Personal');
  p.run('delete data.academicClassification; fillForm(data)');
  assert.equal(section.hidden, true);
  assert.equal(section.children.length, 0);
});

test('manual add and OpenAlex review keep metadata editable and in creation payload', async () => {
  const p = pageFixture('dashboard', 'dashboard');
  for (const field of ['title', 'author', 'pubdate', 'doi', 'url', 'abstract']) assert.equal(p.get(`${field}-input`).disabled, false);
  p.context.result = { title: 'Search title', author: 'Search author', publicationDate: '2026', doi: 'fixture', url: 'https://example.com/', abstract: 'Search abstract' };
  p.run('openManualAddPrefilled(result)');
  p.get('title-input').value = 'Reviewed title';
  p.get('category-input').value = 'Test';
  p.run('categoryIconMap.test="bookmark"; submitPaper = payload => { captured = payload; }');
  await p.get('paper-form').events.submit({ preventDefault() {} });
  assert.equal(p.context.captured.title, 'Reviewed title');
  assert.equal(p.context.captured.author, 'Search author');
  assert.equal(p.context.captured.abstract, 'Search abstract');
  for (const field of ['title', 'author', 'pubdate', 'doi', 'url', 'abstract']) assert.equal(p.get(`${field}-input`).disabled, false);
});


test('details DOI links normalize safely while preserving stored display and personal edit policy', () => {
  const p=pageFixture('paper-details','paperDetails');
  p.context.data={title:'Paper',author:'One, Two',doi:' DOI:10.1234/EXAMPLE ',url:'https://example.org/article'};
  p.run('fillForm(data)');
  const link=p.get('doi-input').children[0];
  assert.equal(link.href,'https://doi.org/10.1234/example');
  assert.equal(link.target,'_blank'); assert.equal(link.rel,'noopener noreferrer');
  assert.equal(link.textContent,p.context.data.doi);
  assert.equal(p.get('url-input').children[0].href,p.context.data.url);
  p.get('edit-btn').events.click();
  assert.equal(p.get('category-input').disabled,false);
  assert.equal(p.get('author-input').textContent,'One, Two');
  assert.equal(p.context.data.doi,' DOI:10.1234/EXAMPLE ');
});

for(const value of ['javascript:alert(1)','data:text/html,bad','file:///tmp/a','vbscript:bad','ftp://example.org','//example.org','https://','https:\n//example.org']) {
  test(`unsafe or malformed saved URL remains literal: ${JSON.stringify(value)}`,()=>{
    const p=pageFixture('paper-details','paperDetails');p.context.data={title:'Paper',author:'Author',url:value};
    p.run('fillForm(data)');assert.equal(p.get('url-input').children.length,0);assert.equal(p.get('url-input').textContent,value);
  });
}
for(const value of ['http://example.org/article','https://example.org/<b>literal</b>']) {
  test(`safe URL is an isolated external link: ${value}`,()=>{
    const p=pageFixture('paper-details','paperDetails');p.context.data={title:'Paper',author:'Author',url:value};p.run('fillForm(data)');
    const link=p.get('url-input').children[0];assert.equal(link.href,new URL(value).href);
    assert.equal(link.target,'_blank');assert.equal(link.rel,'noopener noreferrer');assert.equal(link.textContent,value);
  });
}
test('DOI display normalizer agrees with server cases and rejects unsafe/malformed identifiers',()=>{
  const p=pageFixture('paper-details','paperDetails');
  const normalize=require('../server/services/academic/doi').normalizeDoi;
  for(const value of ['10.1234/ABC','https://doi.org/10.1234/ABC%23x','doi:10.1234/ABC?x']) {
    p.context.value=value;assert.equal(p.run('doiLink(value)'), 'https://doi.org/'+encodeURIComponent(normalize(value)).replace(/%2F/gi,'/'));
  }
  for(const value of ['javascript:alert(1)','10.123/a','10.1234/white space','https://doi.org/10.1234/a?bad','https://doi.org/10.1234/%ZZ']) {
    p.context.value=value;assert.equal(p.run('doiLink(value)'),null);
  }
});
