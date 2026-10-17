const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

function fixture(page, query = '?cat=Test', narrow = true) {
  const nodes = new Map(), calls = [];
  let replacedUrl;
  const sortValues = ['date-desc', 'date-asc', 'title-asc', 'title-desc', 'pubyear-desc', 'pubyear-asc'];
  class Element {
    constructor(tag = 'div') {
      this.tagName = tag; this.children = []; this.events = {}; this.attributes = {};
      this.value = ''; this.hidden = false; this.disabled = false; this._text = '';
      this.style = { setProperty() {} };
      const classes = new Set();
      this.classList = { add: c => classes.add(c), remove: c => classes.delete(c),
        toggle(c, value) { const on = value === undefined ? !classes.has(c) : value; on ? classes.add(c) : classes.delete(c); return on; } };
    }
    set textContent(value) { this._text = String(value); this.children = []; }
    get textContent() { return this._text + this.children.map(c => typeof c === 'string' ? c : c.textContent).join(''); }
    set innerHTML(value) {
      assert.ok(value === '' || /^<i class="ti ti-[a-z-]+" aria-hidden="true"><\/i>$/.test(value), 'Only static icon markup or clearing is allowed');
      this.replaceChildren();
    }
    addEventListener(type, fn) { this.events[type] = fn; }
    appendChild(child) { this.children.push(child); return child; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; this._text = ''; }
    insertBefore(child) { this.children.unshift(child); }
    setAttribute(name, value) { this.attributes[name] = value; }
    focus() { context.document.activeElement = this; }
    click() { return this.events.click?.({ stopPropagation() {} }); }
    querySelectorAll() { return []; }
    querySelector() { return new Element(); }
  }
  const get = id => { if (!nodes.has(id)) nodes.set(id, new Element()); return nodes.get(id); };
  get('academic-status').value = 'all';
  const radios = sortValues.map(value => Object.assign(new Element('input'), { value, checked: value === 'date-desc' }));
  const context = vm.createContext({
    matchMedia: () => ({ matches: narrow, addEventListener() {} }),
    document: { getElementById: get, createElement: tag => new Element(tag), createElementNS: (_, tag) => new Element(tag), addEventListener() {},
      querySelectorAll: selector => selector === 'input[name="paper-sort"]' ? radios : [] },
    window: { location: { search: query, pathname: '/library.html', hash: '' },
      history: { replaceState: (_, __, url) => { replacedUrl = url; } } },
    URLSearchParams, console: { error() {} },
    fetch: async url => url === '/api/auth/me' ? new Promise(() => {}) : { ok: true, json: async () => [] },
    csrfFetch: async (url, options) => { calls.push({ url, ...options, body: JSON.parse(options.body) }); return { ok: true, json: async () => ({}) }; }
  });
  const run = code => vm.runInContext(code, context);
  run(read('public/js/utils/academicVisuals.js'));
  run(read('public/js/utils/shared.js'));
  if (page) run(read(`public/js/pages/${page}.js`));
  return { get, calls, context, run, radios, get replacedUrl() { return replacedUrl; } };
}

test('Manage Categories creates through the existing POST helper with an optional icon', async () => {
  for (const icon of [null, 'brain']) {
    const f = fixture('manageCategories');
    await f.get('add-category-btn').click();
    f.get('edit-category-name-input').value = '  <b>Research</b>  ';
    f.get('edit-icon-picker-grid')._picker = { getSelected: () => icon };
    await f.get('edit-save-btn').click();
    assert.deepEqual(JSON.parse(JSON.stringify(f.calls)), [{ url: '/api/categories', method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: { name: '<b>Research</b>', icon: icon || 'bookmark' } }]);
    assert.equal(f.get('edit-category-modal').hidden, true);
    assert.equal(f.context.document.activeElement, f.get('add-category-btn'));
  }
});

test('blank and duplicate new categories do not write; errors keep the editor usable', async () => {
  const f = fixture('manageCategories');
  f.run('categories = [{ name: "Existing", icon: "brain" }]');
  f.get('add-category-btn').click();
  await f.get('edit-save-btn').click();
  f.get('edit-category-name-input').value = 'existing';
  await f.get('edit-save-btn').click();
  assert.equal(f.calls.length, 0);
  f.get('edit-category-name-input').value = 'New';
  f.context.csrfFetch = async () => ({ ok: false });
  await f.get('edit-save-btn').click();
  assert.equal(f.get('edit-category-modal').hidden, false);
  assert.equal(f.get('edit-save-btn').disabled, false);
  assert.match(f.get('edit-error-note').textContent, /Could not add/);
});

test('pending category creation cannot be submitted twice, and editing still uses PUT', async () => {
  const f = fixture('manageCategories');
  let resolve, count = 0;
  f.context.csrfFetch = () => { count++; return new Promise(done => { resolve = done; }); };
  f.get('add-category-btn').click(); f.get('edit-category-name-input').value = 'New';
  const pending = f.get('edit-save-btn').click();
  await f.get('edit-save-btn').click();
  assert.equal(count, 1);
  resolve({ ok: true }); await pending;
  f.context.csrfFetch = async (url, options) => { assert.equal(url, '/api/categories/Old'); assert.equal(options.method, 'PUT'); return { ok: true, json: async () => ({}) }; };
  f.run('openEditFor({name:"Old", icon:"brain"})');
  f.get('edit-category-name-input').value = 'Renamed';
  await f.get('edit-save-btn').click();
  assert.equal(f.get('edit-category-modal').hidden, true);
});

test('Library has a useful empty filter and supports categories without papers', () => {
  const f = fixture('library');
  f.run('populateCategoryDropdown()');
  assert.match(f.get('category-dropdown').textContent, /No categories yet/);
  assert.equal(f.get('category-dropdown').children[1].href, 'manage-categories.html');
  f.run('savedCategoryNames = ["<b>Empty category</b>"]; populateCategoryDropdown()');
  assert.equal(f.get('category-dropdown').children.length, 1);
  f.get('category-dropdown').children[0].click();
  assert.equal(f.run('categoryFilter'), '<b>Empty category</b>');
  assert.equal(f.get('empty-state').style.display, 'block');
});

test('Library status handoff uses the existing filter, reflects it in controls, and safely ignores invalid values', () => {
  for (const status of ['to-read', 'in-progress', 'completed']) {
    const f = fixture('library', `?status=${status}`);
    assert.equal(f.run('readingStatusFilter'), status);
    assert.equal(f.get('academic-status').value, status);
    f.run('allPapers = ["to-read", "in-progress", "completed"].map(readingStatus => ({readingStatus, title:"Paper", author:"Author", category:"Research"}))');
    assert.deepEqual(JSON.parse(JSON.stringify(f.run('getFilteredPapers().map(p => p.readingStatus)'))), [status]);
    f.run('allPapers = []; resetLibraryFilters()');
    assert.equal(f.run('readingStatusFilter'), 'all');
    assert.equal(f.get('academic-status').value, 'all');
    assert.equal(f.replacedUrl, '/library.html');
  }
  for (const query of ['?status=unknown', '?status=%3Cimg%3E', '?status=to-read%20']) {
    const f = fixture('library', query);
    assert.equal(f.run('readingStatusFilter'), 'all');
    assert.equal(f.get('academic-status').value, 'all');
  }
});

test('Library category search appears at six categories, filters literal names, and preserves selection', () => {
  const f = fixture('library');
  f.run('savedCategoryNames = ["Biology", "Chemistry", "Physics", "Math", "History"]; populateCategoryDropdown()');
  assert.ok(f.get('category-dropdown').children.every(item => item.tagName === 'button'));
  f.run('savedCategoryNames.push("<b>Research</b>"); populateCategoryDropdown()');
  const panel = f.get('category-dropdown');
  const search = panel.children[0], empty = panel.children[1];
  assert.equal(search.attributes['aria-label'], 'Search categories');
  search.value = '<B>'; search.events.input();
  const visible = panel.children.slice(2).filter(item => !item.hidden);
  assert.equal(visible.length, 1);
  assert.equal(visible[0].textContent, '<b>Research</b>');
  visible[0].click();
  assert.equal(visible[0].attributes['aria-pressed'], 'true');
  assert.equal(f.run('categoryFilter'), '<b>Research</b>');
  search.value = 'missing'; search.events.input();
  assert.equal(empty.hidden, false);
  panel.events.keydown({key:'Escape'});
  assert.equal(f.context.document.activeElement, f.get('category-toggle-btn'));
  assert.equal(f.calls.length, 0);
});

test('category action popover opens upward near the viewport edge without changing its row', () => {
  const f = fixture('manageCategories');
  const row = f.run('renderRow({name:"Biology",icon:"brain"})');
  const menu = row.children[2], toggle = menu.children[0], choices = menu.children[1];
  f.context.window.innerHeight = 812;
  choices.scrollHeight = 120;
  menu.open = true;
  toggle.getBoundingClientRect = () => ({top:660,bottom:704});
  menu.events.toggle();
  assert.equal(menu.attributes['data-open-above'], 'true');
  assert.equal(choices.style.maxHeight, '652px');
  toggle.getBoundingClientRect = () => ({top:200,bottom:244});
  menu.events.toggle();
  assert.equal(menu.attributes['data-open-above'], 'false');
  assert.equal(choices.style.maxHeight, '560px');
  assert.equal(row.children[2], menu);
  assert.equal(menu.children[1], choices);
  assert.equal(f.calls.length, 0);
});

test('Manage Categories searches and sorts locally on mobile and desktop without losing literal names', () => {
  for (const narrow of [true, false]) {
    const f = fixture('manageCategories', '?cat=Test', narrow);
    f.run('categories = [{name:"Biology",icon:"brain"},{name:"Zoology",icon:"bookmark"},{name:"<b>Research</b>",icon:"bookmark"}]; renderCategories()');
    const names = () => f.get('category-list').children.map(row => row.children[0].textContent);
    f.get('category-sort').value = 'desc'; f.get('category-sort').events.change();
    assert.deepEqual(names(), ['Zoology', 'Biology', '<b>Research</b>']);
    f.get('category-search').value = '<B>'; f.get('category-search').events.input();
    assert.deepEqual(names(), ['<b>Research</b>']);
    f.get('category-search').value = 'missing'; f.get('category-search').events.input();
    assert.equal(f.get('empty-state').textContent, 'No matching categories.');
    f.get('category-search').value = ''; f.get('category-search').events.input();
    assert.deepEqual(names(), ['Zoology', 'Biology', '<b>Research</b>']);
    assert.equal(f.calls.length, 0);
  }
});

test('mobile category actions reuse edit and confirmation flows; Escape restores the disclosure trigger', () => {
  const f = fixture('manageCategories');
  const row = f.run('renderRow({name:"<b>Biology</b>",icon:"brain"})');
  const menu = row.children[2], toggle = menu.children[0];
  const [edit, remove] = menu.children[1].children;
  edit.click();
  assert.equal(f.get('edit-category-name-input').value, '<b>Biology</b>');
  assert.equal(f.get('edit-category-modal').hidden, false);
  f.get('edit-cancel-btn').click();
  assert.equal(f.context.document.activeElement, toggle);
  remove.click();
  assert.equal(f.get('delete-category-modal').hidden, false);
  assert.equal(f.get('delete-category-name').textContent, '<b>Biology</b>');
  assert.equal(f.calls.length, 0, 'Opening confirmation must not delete');
  menu.open = true; menu.events.keydown({key:'Escape',stopPropagation(){}});
  assert.equal(menu.open, false);
  assert.equal(f.context.document.activeElement, toggle);
});

test('all six sort choices retain their ordering and close the themed panel', () => {
  const f = fixture('category');
  f.context.papersFixture = [
    { id: 'a', title: 'Alpha', dateAdded: '2024-01-01', publicationDate: '2025' },
    { id: 'b', title: 'Beta', dateAdded: '2025-01-01', publicationDate: '2020' }
  ];
  const expected = ['b', 'a', 'a', 'b', 'a', 'b'];
  f.radios.forEach((radio, index) => {
    radio.checked = true; radio.events.change();
    assert.equal(f.run('sortPapers(papersFixture)[0].id'), expected[index]);
    assert.equal(f.get('sort-panel').hidden, true);
    assert.equal(f.context.document.activeElement, f.get('sort-toggle-btn'));
    assert.ok(read('public/category.html').includes(`value="${radio.value}"`));
  });
});

test('Category header search stays within loaded category papers and clearing restores them', async () => {
  const f = fixture('category');
  const papers = [
    { id: 'in-1', title: 'Alpha study', author: 'Ada', category: 'Test', readingStatus: 'to-read' },
    { id: 'in-2', title: 'Beta study', author: 'Grace', category: 'Test', readingStatus: 'to-read' },
    { id: 'out', title: 'Beta outside', author: 'Grace', category: 'Other', readingStatus: 'to-read' }
  ];
  let requests = 0;
  f.context.fetch = async url => { assert.equal(url, '/api/papers'); requests++; return { ok: true, json: async () => papers }; };
  await f.run('loadPapers()');
  const ids = () => Array.from(f.run('getFiltered().map(p => p.id)'));
  assert.deepEqual(ids(), ['in-1', 'in-2']);
  f.get('nav-search-input').value = 'beta'; f.get('nav-search-input').events.input();
  assert.deepEqual(ids(), ['in-2']);
  f.get('search-clear-btn').click();
  assert.deepEqual(ids(), ['in-1', 'in-2']);
  assert.equal(requests, 1);
});

test('paper cards use a native details link and a separate expansion button without losing text', () => {
  const f = fixture();
  f.context.paperFixture = { id: 'id&query', category: 'Test', title: '<b>Title</b> '.repeat(10),
    author: '<img src=x> '.repeat(20), readingStatus: 'to-read', publicationDate: '2024' };
  const card = f.run('renderPaperCard(paperFixture, {})');
  const title = card.children[2].children[0], author = card.children[2].children[1];
  assert.equal(title.children[0].tagName, 'a');
  assert.equal(title.children[0].href, 'paper-details.html?id=id%26query');
  assert.equal(title.textContent, f.context.paperFixture.title);
  assert.equal(author.textContent, f.context.paperFixture.author.trim());
  assert.equal(card.events.click, undefined);
  assert.equal(card.events.keydown, undefined);
  const button = card.children[4].children[0];
  button.click();
  assert.equal(button.attributes['aria-label'], 'Collapse paper card');
  button.click();
  assert.equal(button.attributes['aria-label'], 'Expand paper card');
});

for (const [source, expected] of [
  ['Rudolf Haag', 'Rudolf Haag'],
  ['John Jumper, Richard Evans, Alexander Pritzel', 'John Jumper et al.'],
  [' ,  Mario Cannataro, , Pietro Hiram Guzzi, Pierangelo Veltri, ', 'Mario Cannataro et al.'],
  [' ,  , ', ''],
  ['<img src=x onerror=alert(1)>, <b>Second author</b>', '<img src=x onerror=alert(1)> et al.']
]) test(`cover author formatting preserves source metadata: ${JSON.stringify(source)}`, () => {
  const f = fixture();
  f.context.paper = { id: 'author-test', title: 'Research title', author: source, category: 'Test' };
  const before = JSON.stringify(f.context.paper);
  const card = f.run('renderPaperCard(paper, {})');
  const author = card.children[2].children[1];
  assert.equal(author.textContent, expected);
  assert.equal(author.children.length, 0, 'Provider author text cannot create HTML elements');
  assert.equal(JSON.stringify(f.context.paper), before);
});

test('search still matches a later author omitted from the cover', () => {
  const f = libraryFixture();
  f.context.papers[0].author = 'First Writer, Unique Collaborator';
  f.run("searchTerm = 'unique collaborator'");
  assert.deepEqual(f.ids(), ['bio']);
  const card = f.run('renderPaperCard(papers[0], {})');
  assert.equal(card.children[2].children[1].textContent, 'First Writer et al.');
  assert.equal(f.context.papers[0].author, 'First Writer, Unique Collaborator');
});

function academicPaper(id, domain = 1, field = 13, subfield = 1307) {
  const node = (type, value, name) => ({ id: 'https://openalex.org/' + type + '/' + value, name });
  return { id, paperId: 'shared-' + id, title: 'Protein research', author: 'A. Researcher', category: 'Longevity', readingStatus: 'to-read',
    academicClassification: {
      domain: node('domains', domain, 'Domain ' + domain), field: node('fields', field, 'Field ' + field),
      subfield: node('subfields', subfield, 'Subfield ' + subfield), primaryTopic: {id:'https://openalex.org/T1',name:'Topic'}
    } };
}
function libraryFixture() {
  const f = fixture('library');
  f.context.papers = [academicPaper('bio'), academicPaper('bio2'), academicPaper('history', 2, 12, 1202),
    {id:'legacy',title:'Legacy paper',author:'Writer',category:'Longevity',readingStatus:'completed'}];
  f.context.papers[1].readingStatus = 'completed';
  f.context.papers[2].category = 'History';
  f.run('allPapers = papers; populateAcademicFilters(); render()');
  f.ids = () => Array.from(f.run('getFilteredPapers().map(p => p.id)'));
  f.choose = (level, value) => { const control = f.get('academic-' + level); control.value = value; control.events.change({target:control}); };
  return f;
}

test('academic covers are deterministic, independent of category, and shared across entry IDs', () => {
  const f = fixture(); f.context.paper = academicPaper('one');
  const first = f.run('AcademicVisuals.getAcademicVisual(paper)');
  assert.equal(first.icon, 'ti-dna'); assert.equal(first.domainKey, 'life');
  f.context.paper.category = 'History'; f.context.paper.id = 'another-user-entry';
  assert.deepEqual(f.run('AcademicVisuals.getAcademicVisual(paper)'), first);
  assert.ok(['lines','dots','grid','rings'].includes(first.motif));
  assert.equal(typeof first.seed, 'number');
});

test('all 26 canonical fields have controlled icons, and unknown IDs safely fall back', () => {
  const f = fixture();
  for (let field = 11; field <= 36; field++) {
    f.context.paper = academicPaper('one', 1, field);
    assert.notEqual(f.run('AcademicVisuals.getAcademicVisual(paper).icon'), 'ti-file-text');
  }
  f.context.paper.academicClassification.field.id = '<svg onload=alert(1)>';
  assert.equal(f.run('AcademicVisuals.getAcademicVisual(paper).icon'), 'ti-file-text');
});

test('four canonical domains select distinct palettes, independent of provider names', () => {
  const f = fixture();
  for (const [domain, palette] of [[1,'life'], [2,'social'], [3,'physical'], [4,'health']]) {
    f.context.paper = academicPaper('palette', domain);
    f.context.paper.academicClassification.domain.name = '<b>Not a CSS class</b>';
    assert.equal(f.run('AcademicVisuals.getAcademicVisual(paper).domainKey'), palette);
  }
});

test('editorial covers preserve full metadata and the reversible desktop expansion control', () => {
  const f = fixture();
  f.context.paper = { ...academicPaper('medium'), title: 'A legacy research paper without classification', author: 'A. Researcher, B. Scientist, C. Scholar' };
  assert.equal(f.run('needsExpand(paper)'), true);
  const card = f.run('renderPaperCard(paper, {})');
  const body = card.children[2], button = card.children[4].children[0];
  assert.equal(body.children[0].textContent, f.context.paper.title);
  assert.equal(body.children[1].textContent, 'A. Researcher et al.');
  assert.equal(f.context.paper.author, 'A. Researcher, B. Scientist, C. Scholar');
  button.click(); assert.equal(button.attributes['aria-label'], 'Collapse paper card');
  button.click(); assert.equal(button.attributes['aria-label'], 'Expand paper card');
});

test('legacy cover is deterministic and never infers taxonomy from title or category', () => {
  const f = fixture(); f.context.paper = {id:'old',title:'Molecular Biology',category:'Medicine'};
  const before = f.run('AcademicVisuals.getAcademicVisual(paper)');
  assert.equal(before.domainKey, 'generic'); assert.equal(before.icon, 'ti-file-text');
  f.context.paper.title = 'History'; f.context.paper.category = 'Physics';
  assert.deepEqual(f.run('AcademicVisuals.getAcademicVisual(paper)'), before);
  assert.equal(f.run('AcademicVisuals.renderCover(paper).textContent'), 'Research paper');
});

test('academic cover and details names render literally, never as HTML or provider IDs', () => {
  const f = fixture(); f.context.paper = academicPaper('xss');
  const payload = '<img src=x onerror=alert(1)>';
  for (const node of Object.values(f.context.paper.academicClassification)) node.name = payload;
  const cover = f.run('AcademicVisuals.renderCover(paper)');
  assert.equal(cover.children[1].textContent, payload); assert.equal(cover.children[1].children.length, 0);
  f.context.target = f.get('details');
  f.run('AcademicVisuals.renderDetails(target, paper)');
  assert.equal(f.context.target.hidden, false);
  assert.ok(f.context.target.textContent.includes(payload));
  assert.ok(!f.context.target.textContent.includes('https://openalex'));
  f.run('AcademicVisuals.renderDetails(target, {})');
  assert.equal(f.context.target.hidden, true); assert.equal(f.context.target.children.length, 0);
});

test('Dashboard, Library and Category use the same cover-aware native card renderer', () => {
  const f = fixture(); f.context.paper = academicPaper('card');
  const card = f.run('renderPaperCard(paper, {})');
  assert.equal(card.tagName, 'article');
  assert.match(card.children[5].className, /^academic-cover academic-life/);
  assert.equal(card.children[2].children[0].children[0].href, 'paper-details.html?id=card');
  assert.equal(card.children[1].textContent, 'Longevity');
  for (const page of ['dashboard','library','category']) {
    const html = read('public/' + page + '.html');
    assert.ok(html.indexOf('js/utils/academicVisuals.js') < html.indexOf('js/utils/shared.js'));
    assert.ok(read('public/js/pages/' + page + '.js').includes('renderPaperCard('));
  }
});

test('Library academic domain, field and subfield selections use canonical IDs', () => {
  const f = libraryFixture();
  f.choose('domain', 'https://openalex.org/domains/1'); assert.deepEqual(f.ids(), ['bio','bio2']);
  f.choose('field', 'https://openalex.org/fields/13'); assert.deepEqual(f.ids(), ['bio','bio2']);
  f.choose('subfield', 'https://openalex.org/subfields/1307'); assert.deepEqual(f.ids(), ['bio','bio2']);
  f.context.papers[2].academicClassification.field.name = 'Field 13';
  f.run('academicSelection.domain="all"; academicSelection.subfield="all"');
  assert.deepEqual(f.ids(), ['bio','bio2']);
});

test('academic, personal category, reading status and title/author search combine with AND', () => {
  const f = libraryFixture();
  f.choose('field', 'https://openalex.org/fields/13');
  f.choose('status', 'completed'); assert.deepEqual(f.ids(), ['bio2']);
  f.run('categoryFilter="History"'); assert.deepEqual(f.ids(), []);
  f.run('categoryFilter="Longevity"; searchTerm="researcher"'); assert.deepEqual(f.ids(), ['bio2']);
  f.run('searchTerm="missing"'); assert.deepEqual(f.ids(), []);
});

test('academic options deduplicate IDs and cascade; switching parents clears child selections', () => {
  const f = libraryFixture();
  assert.equal(f.get('academic-field').children.length, 3);
  f.choose('domain', 'https://openalex.org/domains/1');
  assert.equal(f.get('academic-field').children.length, 2);
  f.choose('field', 'https://openalex.org/fields/13');
  f.choose('subfield', 'https://openalex.org/subfields/1307');
  f.choose('domain', 'https://openalex.org/domains/2');
  assert.equal(f.run('academicSelection.field'), 'all'); assert.equal(f.run('academicSelection.subfield'), 'all');
  assert.equal(f.get('academic-field').children[1].value, 'https://openalex.org/fields/12');
  assert.equal(f.get('academic-subfield').children[1].value, 'https://openalex.org/subfields/1202');
});

test('All and reset restore legacy papers and clear every filter, including search', () => {
  const f = libraryFixture();
  assert.deepEqual(f.ids(), ['bio','bio2','history','legacy']);
  f.choose('domain', 'unclassified'); assert.deepEqual(f.ids(), ['legacy']);
  assert.equal(f.get('academic-field').disabled, true);
  f.choose('status', 'completed'); f.run('searchTerm="missing"; categoryFilter="History"');
  f.get('reset-library-filters').click();
  assert.deepEqual(f.ids(), ['bio','bio2','history','legacy']);
  assert.equal(f.get('academic-status').value, 'all'); assert.equal(f.get('nav-search-input').value, '');
  f.choose('field','https://openalex.org/fields/13'); f.get('all-papers-btn').click();
  assert.equal(f.ids().length, 4);
});

test('filter options/results use only the current loaded library and cannot summon other account papers', () => {
  const f = libraryFixture();
  f.context.otherAccount = academicPaper('private', 3, 17, 1702);
  f.run('academicSelection.field="https://openalex.org/fields/17"');
  assert.deepEqual(f.ids(), []);
  f.run('populateAcademicFilters()');
  assert.ok(!f.get('academic-field').children.some(option => option.value.endsWith('/17')));
  assert.equal(f.calls.length, 0);
});

test('academic panel has literal option text, Escape/close focus return, and no hidden shelf cap while filtering', () => {
  const f = libraryFixture();
  f.context.papers[0].academicClassification.field.name = '<b>XSS test</b>';
  f.run('populateAcademicFilters()');
  assert.ok(f.get('academic-field').children.some(option => option.textContent === '<b>XSS test</b>' && option.children.length === 0));
  f.get('academic-filters-panel').hidden = true; f.get('academic-filter-toggle').click();
  assert.equal(f.context.document.activeElement, f.get('academic-domain'));
  f.get('academic-filters-panel').events.keydown({key:'Escape'});
  assert.equal(f.context.document.activeElement, f.get('academic-filter-toggle'));
  f.get('academic-filter-toggle').click(); f.get('academic-filter-close').click();
  assert.equal(f.get('academic-filters-panel').hidden, true);
  f.context.more = Array.from({length:7}, (_, i) => academicPaper('many-' + i));
  f.run('allPapers=more; populateAcademicFilters()');
  f.choose('field','https://openalex.org/fields/13');
  assert.equal(f.get('shelves').children[0].children[1].children.length, 7);
});

test('full editorial cover has integrated decorative SVG, academic pill, year and status without a category edge', () => {
  const f = fixture(); f.context.paper = academicPaper('cover');
  f.context.paper.publicationDate = '2025-04-08';
  const card = f.run('renderPaperCard(paper, {})');
  assert.match(card.className, /academic-paper/);
  assert.equal(card.children[0].tagName, 'svg');
  assert.equal(card.children[0].attributes['aria-hidden'], 'true');
  assert.equal(card.children[0].attributes.focusable, 'false');
  assert.equal(card.children[0].attributes['data-family'], 'cellular');
  assert.equal(card.children[1].hidden, true, 'Personal category is not the cover identity');
  assert.equal(card.children[3].children[0].textContent, '2025');
  assert.match(card.children[5].textContent, /Subfield/);
  const css = read('public/css/style.css');
  assert.ok(!css.includes('flex: 0 0 26px'));
  assert.match(css, /\.academic-illustration\{\s*position: absolute/);
  assert.match(css, /\.paper-card\.academic-paper\{[\s\S]*?border: 1px solid #fffdf5/);
});

const svgShapes = node => (['path','circle','ellipse','line','rect'].includes(node.tagName) ? 1 : 0) +
  node.children.reduce((count, child) => count + svgShapes(child), 0);

test('all 26 fields have explicit illustrated families, with recognizable controlled geometry', () => {
  const f = fixture();
  const expected = ['botanical','manuscript','cellular','business','apparatus','molecular','network','decision',
    'geological','statistical','energy','structural','ecology','microbial','crystalline','geometry',
    'anatomical','neuronal','care','pharmaceutical','orbital','cognitive','community','veterinary','dental','clinical'];
  for (let field=11;field<=36;field++) {
    f.context.paper = academicPaper('all-families',1,field);
    assert.equal(f.run('AcademicVisuals.getAcademicVisual(paper).family'), expected[field-11]);
    const art = f.run('AcademicVisuals.renderArtwork(paper)');
    assert.equal(art.attributes['data-family'], expected[field-11]);
    assert.ok(svgShapes(art) >= 5, 'Composition includes geometry inside nested transform groups');
  }
});

test('SVG composition is deterministic, varies by stable seed and ignores personal category', () => {
  const f = fixture(); f.context.paper = academicPaper('seed-a',1,28);
  const before = JSON.stringify(f.run('AcademicVisuals.renderArtwork(paper)'));
  assert.equal(JSON.stringify(f.run('AcademicVisuals.renderArtwork(paper)')), before);
  f.context.paper.category = 'Another category';
  assert.equal(JSON.stringify(f.run('AcademicVisuals.renderArtwork(paper)')), before);
  f.context.paper.paperId = 'shared-seed-b';
  const next = JSON.stringify(f.run('AcademicVisuals.renderArtwork(paper)'));
  assert.notEqual(next, before);
  assert.equal(JSON.stringify(f.run('AcademicVisuals.renderArtwork(paper)')), next);
});

test('legacy cover has an illustrated scholarly composition without inventing classification', () => {
  const f = fixture(); f.context.paper = {id:'legacy',title:'Neurons and Biology',author:'Writer',category:'Physics'};
  const card = f.run('renderPaperCard(paper, {})');
  assert.equal(card.children[0].attributes['data-family'], 'scholarly');
  assert.ok(svgShapes(card.children[0]) >= 5);
  assert.equal(card.children[5].textContent, 'Research paper');
  assert.equal(f.run('AcademicVisuals.classification(paper)'), null);
});

test('desktop expansion is a native labelled chevron button with reversible ARIA state', () => {
  const f=fixture();f.context.paper={...academicPaper('expand'),title:'Long research title '.repeat(8)};
  const card=f.run('renderPaperCard(paper,{})'), button=card.children[4].children[0];
  assert.equal(button.tagName,'button');assert.equal(button.type,'button');
  assert.equal(button.attributes['aria-expanded'],'false');
  assert.equal(button.children[0].className,'ti ti-chevron-down');
  assert.equal(button.textContent,'');
  button.click();assert.equal(button.attributes['aria-expanded'],'true');
  assert.equal(button.attributes['aria-label'],'Collapse paper card');
  assert.equal(button.children[0].className,'ti ti-chevron-up');
  button.click();assert.equal(button.attributes['aria-expanded'],'false');
  assert.equal(button.attributes['aria-label'],'Expand paper card');
  f.context.paper.title='Short';f.context.paper.author='Writer';
  assert.equal(f.run('renderPaperCard(paper,{})').children[4].children[0].hidden,true);
  assert.match(read('public/css/style.css'), /\.card-expand-btn:focus-visible/);
});

test('generic art is deterministic research sheets with two-column lines and a chart, not an open folio', () => {
  const f=fixture();f.context.paper={id:'legacy',title:'Research'};
  const art=f.run('AcademicVisuals.renderArtwork(paper)');
  const serialized=JSON.stringify(art);
  assert.ok(serialized.includes('M286 177 H407 L431 201 V395 H286Z'));
  assert.ok(!serialized.includes('M270 286 Q325 274'));
  assert.equal(JSON.stringify(f.run('AcademicVisuals.renderArtwork(paper)')),serialized);
  f.context.paper=academicPaper('humanities',2,12);
  const humanities=JSON.stringify(f.run('AcademicVisuals.renderArtwork(paper)'));
  assert.ok(humanities.includes('M270 286 Q325 274'),'Classified Humanities retains its existing manuscript');
  assert.ok(!humanities.includes('M286 177 H407 L431 201 V395 H286Z'));
});

test('provider strings never enter SVG geometry, SVG attributes or executable markup', () => {
  const f = fixture(); f.context.paper = academicPaper('unsafe');
  const text = '<svg onload=alert(1)><script>bad()</script>';
  f.context.paper.title = text; f.context.paper.author = text;
  for (const node of Object.values(f.context.paper.academicClassification)) node.name = text;
  const card = f.run('renderPaperCard(paper, {})');
  assert.ok(!JSON.stringify(card.children[0]).includes(text));
  assert.equal(card.children[2].children[0].textContent, text);
  assert.equal(card.children[2].children[1].textContent, text);
  assert.equal(card.children[5].children[1].textContent, text);
  assert.equal(card.children[5].children[1].children.length, 0);
});

test('editorial status pills keep every actual status and existing accessible label', () => {
  const f = fixture();
  for (const [value,label] of [['to-read','To read'],['in-progress','In progress'],['completed','Completed'],['dnf','DNF'],['dropped','Dropped']]) {
    f.context.paper = {...academicPaper('status'),readingStatus:value};
    const badge = f.run('renderPaperCard(paper, {}).children[3].children[1]');
    assert.equal(badge.attributes['data-status'], value);
    assert.equal(badge.textContent.trim(), label);
  }
});

test('Library counts distinguish 21 displayed cards from 27 matches and remain consistent after filter/reset', () => {
  const f = libraryFixture();
  f.context.many = [9,5,4,3,3,3].flatMap((count,cat) => Array.from({length:count},(_,i) =>
    ({...academicPaper(cat+'-'+i),category:'Category '+cat})));
  f.run('allPapers=many; populateAcademicFilters(); render()');
  const count = () => f.get('shelves').children.reduce((n,shelf) => n+shelf.children[1].children.length,0);
  const summary = () => f.get('shelves').attributes['data-result-summary'];
  assert.equal(count(),21);
  assert.equal(summary(),'21 of 27 matching papers shown');
  assert.equal(f.get('academic-filter-count').textContent,summary());
  f.choose('field','https://openalex.org/fields/13');
  assert.equal(count(),27); assert.equal(summary(),'27 papers shown');
  f.choose('status','completed');
  assert.equal(count(),0); assert.equal(summary(),'0 papers shown');
  assert.equal(f.get('academic-filter-count').textContent,summary());
  f.get('reset-library-filters').click();
  assert.equal(count(),21); assert.equal(summary(),'21 of 27 matching papers shown');
});

test('covers use square constraints, bounded miniature text, and retain the approved column breakpoint', () => {
  const css = read('public/css/style.css');
  const covers = css.slice(css.indexOf('/* Full paper covers:'));
  assert.match(covers, /width: 280px; height: 280px; aspect-ratio: 1/);
  const desktop = covers.split('@media (min-width: 601px){')[1].split('@media (max-width: 600px){')[0];
  assert.match(desktop, /width: 220px; height: 220px; flex: 0 0 220px/);
  assert.match(desktop, /\.paper-title\{[^}]*-webkit-line-clamp: 3/);
  assert.match(desktop, /\.expanded\{ height: auto; min-height: 220px/);
  assert.match(covers, /width: 100%; height: auto; min-height: 0; aspect-ratio: 1/);
  assert.ok(!covers.includes('height: 258px'));
  assert.ok(!covers.includes('height: 292px'));
  assert.match(covers, /\.paper-title\{[^}]*-webkit-line-clamp: 3/);
  assert.match(covers, /\.paper-author\{[^}]*-webkit-line-clamp: 1/);
  assert.match(css, /@media \(min-width: 360px\) and \(max-width: 600px\)/);
  assert.match(css, /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
});

test('compact mobile shelves center fixed square columns while retaining a left-aligned final card', () => {
  const css = read('public/css/style.css');
  const mobile = css.slice(css.indexOf('--mobile-cover-size:'));
  assert.match(mobile, /clamp\(155px, calc\(155px \+ \(100vw - 360px\) \/ 3\), 176px\)/);
  assert.match(mobile, /grid-template-columns: repeat\(2, var\(--mobile-cover-size\)\)/);
  assert.match(mobile, /justify-content: center; gap: 14px/);
  assert.match(mobile, /grid-template-columns: min\(255px, 100%\)/);
  assert.match(mobile, /width: 100%; height: auto; min-height: 0; aspect-ratio: 1/);
  assert.match(mobile, /\.paper-title\{[^}]*font-size: \.9375rem[^}]*-webkit-line-clamp: 3/);
  assert.ok(!mobile.split('.academic-metadata{')[0].includes('grid-column: 1 / -1'), 'A final single card retains its first-column position');
});

test('neuronal SVG retains separated rotation coordinates and the final branch path', () => {
  const f = fixture(); f.context.paper = academicPaper('neuron',1,28);
  const artwork = f.run('AcademicVisuals.renderArtwork(paper)');
  assert.match(artwork.children[0].attributes.transform,/rotate\(-?[\d.]+ 350 300\)/);
  const paths = artwork.children[0].children.filter(node=>node.tagName==='path').map(node=>node.attributes.d).join(' ');
  assert.ok(paths.includes('M388 404 L406 424 L410 444'));
  assert.ok(!paths.includes('M388404'));
  assert.ok(!artwork.children[0].attributes.transform.includes('350300'));
});

test('academic pill prefers subfield, then field, then a neutral label independently of category', () => {
  const f = fixture(); f.context.paper = academicPaper('label');
  f.context.paper.academicClassification.subfield.name = 'Molecular Biology';
  f.context.paper.academicClassification.field.name = 'Biochemistry, Genetics and Molecular Biology';
  assert.equal(f.run('AcademicVisuals.renderCover(paper).textContent'),'Molecular Biology');
  delete f.context.paper.academicClassification.subfield;
  assert.equal(f.run('AcademicVisuals.renderCover(paper).textContent'),'Biochemistry, Genetics and Molecular Biology');
  delete f.context.paper.academicClassification;
  assert.equal(f.run('AcademicVisuals.renderCover(paper).textContent'),'Research paper');
});
