const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

function fixture(page) {
  const nodes = new Map(), calls = [];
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
  const radios = sortValues.map(value => Object.assign(new Element('input'), { value, checked: value === 'date-desc' }));
  const context = vm.createContext({
    document: { getElementById: get, createElement: tag => new Element(tag), addEventListener() {},
      querySelectorAll: selector => selector === 'input[name="paper-sort"]' ? radios : [] },
    window: { location: { search: '?cat=Test' } }, URLSearchParams, console: { error() {} },
    fetch: async url => url === '/api/auth/me' ? new Promise(() => {}) : { ok: true, json: async () => [] },
    csrfFetch: async (url, options) => { calls.push({ url, ...options, body: JSON.parse(options.body) }); return { ok: true, json: async () => ({}) }; }
  });
  const run = code => vm.runInContext(code, context);
  run(read('public/js/utils/shared.js'));
  if (page) run(read(`public/js/pages/${page}.js`));
  return { get, calls, context, run, radios };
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

test('paper cards use a native details link and a separate expansion button without losing text', () => {
  const f = fixture();
  f.context.paperFixture = { id: 'id&query', category: 'Test', title: '<b>Title</b> '.repeat(10),
    author: '<img src=x> '.repeat(20), readingStatus: 'to-read', publicationDate: '2024' };
  const card = f.run('renderPaperCard(paperFixture, {})');
  const title = card.children[2].children[0], author = card.children[2].children[1];
  assert.equal(title.children[0].tagName, 'a');
  assert.equal(title.children[0].href, 'paper-details.html?id=id%26query');
  assert.equal(title.textContent, f.context.paperFixture.title);
  assert.equal(author.textContent, f.context.paperFixture.author);
  assert.equal(card.events.click, undefined);
  assert.equal(card.events.keydown, undefined);
  const button = card.children[4].children[0];
  button.click();
  assert.equal(button.attributes['aria-label'], 'Show less');
  button.click();
  assert.equal(button.attributes['aria-label'], 'Show more');
});
