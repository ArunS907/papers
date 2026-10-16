const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const script = fs.readFileSync(path.join(root, 'public/js/utils/mobileSearch.js'), 'utf8');
const key = 'cognishelf.search.recentQueries.v1';

function setup({ mobile = true, saved = null, store = new Map() } = {}) {
  let active;
  class Element {
    constructor(tag = 'div') { this.tagName = tag; this.children = []; this.events = {}; this.attrs = {}; this.hidden = false; this.value = ''; }
    set textContent(text) { this.text = String(text); this.children = []; }
    get textContent() { return (this.text || '') + this.children.map(child => child.textContent).join(''); }
    set innerHTML(_) { throw new Error('Query text must never be parsed as HTML'); }
    setAttribute(name, value) { this.attrs[name] = value; }
    addEventListener(name, listener) { (this.events[name] ||= []).push(listener); }
    dispatch(name) { for (const listener of this.events[name] || []) listener({ preventDefault() {} }); }
    click() { if (!this.disabled) this.dispatch('click'); }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    focus() { active = this; }
  }
  const ids = ['academic-search-form', 'academic-search-input', 'mobile-search-clear-input',
    'mobile-search-clear-recent', 'mobile-search-recent-list', 'mobile-search-openalex'];
  const elements = Object.fromEntries(ids.map(id => [id, new Element()]));
  const form = elements['academic-search-form'];
  const input = elements['academic-search-input'];
  const searches = [];
  form.addEventListener('submit', () => searches.push(input.value.trim())); // Existing OpenAlex handler.
  form.requestSubmit = () => { if (input.value.trim()) form.dispatch('submit'); };
  const data = store;
  if (saved !== null) data.set(key, saved);
  const localStorage = {
    getItem(name) { return data.get(name) ?? null; },
    setItem(name, value) { data.set(name, value); },
    removeItem(name) { data.delete(name); }
  };
  const document = { getElementById: id => elements[id], createElement: tag => new Element(tag) };
  vm.runInNewContext(script, { document, localStorage, matchMedia: () => ({ matches: mobile }) });
  return {
    elements, form, input, searches, data,
    recent() { return data.has(key) ? JSON.parse(data.get(key)) : []; },
    rows() { return elements['mobile-search-recent-list'].children; },
    get active() { return active; }
  };
}

test('mobile Search has one existing form, an accessible Back control, and three truthful source cards', () => {
  const html = fs.readFileSync(path.join(root, 'public/dashboard.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'public/css/style.css'), 'utf8');
  assert.match(html, /class="mobile-search-back" data-close-modal aria-label="Back"/);
  assert.match(html, /id="academic-search-form"/);
  assert.match(html, /id="academic-search-results"/);
  const cards = [...html.matchAll(/<button type="button" class="mobile-search-provider[^\"]*"[^>]*>[\s\S]*?<\/button>/g)].map(match => match[0]);
  assert.equal(cards.length, 3);
  assert.match(cards[0], /Semantic Scholar[\s\S]*Coming soon/);
  assert.match(cards[0], /disabled aria-disabled="true"/);
  assert.match(cards[1], /id="mobile-search-openalex" aria-current="true"/);
  assert.match(cards[1], /OpenAlex[\s\S]*Available/);
  assert.match(cards[2], /Crossref[\s\S]*Search coming soon/);
  assert.match(cards[2], /disabled aria-disabled="true"/);
  assert.match(css, /@media \(max-width: 600px\)[\s\S]*\.mobile-app \.mobile-search-sources, \.mobile-app \.mobile-search-recent \{ display: block; \}/);
  assert.ok(html.indexOf('js/pages/dashboard.js') < html.indexOf('js/utils/mobileSearch.js'));
});

test('desktop Search shares the provider markup and keeps unavailable providers disabled', () => {
  const html = fs.readFileSync(path.join(root, 'public/dashboard.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'public/css/style.css'), 'utf8');
  assert.match(html, /id="academic-search-title"><span class="desktop-search-title">Search Papers/);
  assert.match(html, /id="academic-search-modal" role="dialog" aria-modal="true" aria-labelledby="academic-search-title"/);
  assert.match(html, /class="modal-close" data-close-modal aria-label="Close"/);
  assert.match(html, /id="academic-search-input" aria-label="Search papers by title, author, or topic"/);
  assert.match(css, /@media \(min-width: 601px\) \{[\s\S]*#academic-search-modal \.modal-panel \{ max-width: 800px/);
  assert.match(css, /\.mobile-search-sources, \.mobile-search-recent \{ display: block; \}/);
  const cards = [...html.matchAll(/<button type="button" class="mobile-search-provider[^\"]*"[^>]*>[\s\S]*?<\/button>/g)].map(match => match[0]);
  assert.equal(cards.length, 3);
  assert.match(cards[0], /Semantic Scholar[\s\S]*Coming soon/);
  assert.match(cards[0], /disabled aria-disabled="true"/);
  assert.match(cards[1], /OpenAlex[\s\S]*Available/);
  assert.match(cards[1], /aria-current="true"/);
  assert.match(cards[2], /Crossref[\s\S]*Search coming soon/);
  assert.match(cards[2], /disabled aria-disabled="true"/);
});

test('mobile submissions use the existing form and save trimmed, deduplicated recent queries', () => {
  const f = setup();
  assert.equal(f.rows()[0].textContent, 'No recent searches yet.');
  for (const value of ['  Graph Networks  ', 'Neuroscience', 'graph networks']) {
    f.input.value = value;
    f.form.requestSubmit();
  }
  assert.deepEqual(f.searches, ['Graph Networks', 'Neuroscience', 'graph networks']);
  assert.deepEqual(f.recent(), ['graph networks', 'Neuroscience']);
  assert.equal(f.rows().length, 2);
  f.input.value = '   ';
  f.form.requestSubmit();
  assert.equal(f.rows().length, 2);
});

test('recent history stays at five, and tapping a query reruns the existing OpenAlex form', () => {
  const f = setup();
  for (let i = 1; i <= 6; i++) { f.input.value = `Query ${i}`; f.form.requestSubmit(); }
  assert.deepEqual(f.recent(), ['Query 6', 'Query 5', 'Query 4', 'Query 3', 'Query 2']);
  f.rows()[2].click();
  assert.equal(f.input.value, 'Query 4');
  assert.equal(f.searches.at(-1), 'Query 4');
  assert.deepEqual(f.recent(), ['Query 4', 'Query 6', 'Query 5', 'Query 3', 'Query 2']);
});

test('recent query text stays literal, field clearing works, and Clear removes local history', () => {
  const f = setup();
  f.input.value = '<img src=x onerror=alert(1)>';
  f.input.dispatch('input');
  assert.equal(f.elements['mobile-search-clear-input'].hidden, false);
  f.form.requestSubmit();
  assert.equal(f.rows()[0].children[1].textContent, '<img src=x onerror=alert(1)>');
  f.elements['mobile-search-clear-input'].click();
  assert.equal(f.input.value, '');
  assert.equal(f.active, f.input);
  f.elements['mobile-search-clear-recent'].click();
  assert.equal(f.data.has(key), false);
  assert.equal(f.rows()[0].textContent, 'No recent searches yet.');
});

test('desktop submission uses the existing OpenAlex form and writes shared recent history', () => {
  const f = setup({ mobile: false });
  f.input.value = 'Paper title';
  f.form.requestSubmit();
  assert.deepEqual(f.searches, ['Paper title']);
  assert.deepEqual(f.recent(), ['Paper title']);
  f.elements['mobile-search-openalex'].click();
  assert.equal(f.active, f.input);
});

test('mobile and desktop searches appear in the same recent list and rerun through the existing form', () => {
  const store = new Map();
  const mobile = setup({ store });
  mobile.input.value = 'Neural networks';
  mobile.form.requestSubmit();
  const desktop = setup({ mobile: false, store });
  assert.equal(desktop.rows()[0].children[1].textContent, 'Neural networks');
  desktop.input.value = 'Genome mapping';
  desktop.form.requestSubmit();
  const anotherMobile = setup({ store });
  assert.deepEqual(anotherMobile.recent(), ['Genome mapping', 'Neural networks']);
  anotherMobile.rows()[1].click();
  assert.equal(anotherMobile.searches.at(-1), 'Neural networks');
});

test('Clear removes shared history from either platform', () => {
  for (const mobile of [true, false]) {
    const store = new Map();
    const first = setup({ mobile, store });
    first.input.value = 'Research topic';
    first.form.requestSubmit();
    first.elements['mobile-search-clear-recent'].click();
    assert.equal(store.has(key), false);
    assert.equal(setup({ mobile: !mobile, store }).rows()[0].textContent, 'No recent searches yet.');
  }
});

test('malformed or unavailable local storage cannot block mobile search', () => {
  const f = setup({ saved: '{invalid' });
  assert.equal(f.rows()[0].textContent, 'No recent searches yet.');
  f.input.value = 'OpenAlex query';
  f.form.requestSubmit();
  assert.deepEqual(f.searches, ['OpenAlex query']);
  assert.deepEqual(f.recent(), ['OpenAlex query']);
});
