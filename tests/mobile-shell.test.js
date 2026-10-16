const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function setup(page = 'dashboard.html', narrow = true, query = '') {
  const observers = [], mediaListeners = [], nodes = new Map();
  let active;
  class Element {
    constructor(tag = 'div') {
      this.tagName = tag; this.children = []; this.events = {}; this.attrs = {};
      this.dataset = {}; this.hidden = false; this.disabled = false; this.clicks = 0;
      this.classes = new Set();
      this.classList = { add: c => this.classes.add(c), toggle: (c, on) => on ? this.classes.add(c) : this.classes.delete(c) };
    }
    set textContent(value) { this.text = String(value); this.children = []; }
    get textContent() { return (this.text || '') + this.children.map(c => c.textContent).join(''); }
    set innerHTML(_) { throw new Error('Shell must use safe DOM construction'); }
    append(...children) { children.forEach(c => { c.detach(); c.parentNode = this; this.children.push(c); }); }
    prepend(child) { child.detach(); child.parentNode = this; this.children.unshift(child); }
    detach() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(c => c !== this); }
    after(child) { this.parentNode.insertBefore(child, this.nextSibling); }
    get nextSibling() { return this.parentNode?.children[this.parentNode.children.indexOf(this) + 1] || null; }
    get isConnected() { return Boolean(this.parentNode?.children.includes(this)); }
    closest() { return ['button', 'a'].includes(this.tagName) ? this : this.parentNode?.closest(); }
    insertBefore(child, next) { child.detach(); child.parentNode = this; const i = this.children.indexOf(next); this.children.splice(i < 0 ? this.children.length : i, 0, child); }
    setAttribute(key, value) { this.attrs[key] = value; }
    getAttribute(key) { return this.attrs[key] ?? null; }
    removeAttribute(key) { delete this.attrs[key]; }
    addEventListener(event, fn) { (this.events[event] ||= []).push(fn); }
    click() { this.clicks++; this.events.click?.forEach(fn => fn({ target: this, preventDefault() {} })); }
    focus() {
      for (let ancestor = this; ancestor; ancestor = ancestor.parentNode) if (ancestor.inert) return;
      active = this;
    }
    showModal() { this.open = true; }
    close() { this.open = false; this.events.close?.forEach(fn => fn()); }
    getClientRects() { return this.hidden ? [] : [{}]; }
    querySelectorAll(selector) {
      const all = this.children.flatMap(c => [c, ...c.querySelectorAll('*')]);
      if (selector === '*') return all;
      if (selector === '.paper-card') return all.filter(c => c.className === 'paper-card');
      if (selector === 'a') return all.filter(c => c.tagName === 'a');
      if (selector.includes('button,')) return all.filter(c => ['button', 'input', 'a'].includes(c.tagName));
      return all.filter(c => c.className === selector.slice(1));
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  }
  const get = id => { if (!nodes.has(id)) nodes.set(id, new Element()); return nodes.get(id); };
  const body = new Element('body'), main = new Element('main'), header = new Element('header');
  const heading = new Element(); heading.className = 'dash-section-head'; main.append(heading);
  main.append(get('add-category-btn'), get('category-list'));
  const search = new Element(); search.className = 'nav-search'; header.append(search, new Element());
  const brand = new Element(); brand.className = 'masthead-brand'; header.append(brand);
  const user = get('user-name'); user.textContent = '<img src=x> Reader';
  const dialogs = ['add-choice-modal', 'academic-search-modal'].map(id => { const d = get(id); d.id = id; d.hidden = true; return d; });
  const media = { matches: narrow, addEventListener: (_, fn) => mediaListeners.push(fn) };
  const events = {};
  const document = {
    body, createElement: tag => new Element(tag), getElementById: get,
    querySelector: selector => ({ main, '.masthead': header, '.masthead-inner': header, '.masthead-brand': brand, '.nav-search': search, '#user-name strong': user })[selector],
    querySelectorAll: selector => selector === '.modal-backdrop' ? dialogs : [],
    addEventListener: (event, fn) => { events[event] = fn; }, get activeElement() { return active; }
  };
  let replaced;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/js/utils/mobileShell.js'), 'utf8'), {
    document, location: { pathname: '/' + page, search: query, href: 'http://localhost/' + page + query },
    matchMedia: () => media, URL, URLSearchParams, history: { replaceState: (_, __, url) => { replaced = url; } },
    MutationObserver: class { constructor(fn) { this.fn = fn; } observe(target) { observers.push({ target, fn: this.fn }); } }
  });
  return { get, body, main, header, search, media, dialogs, events, user,
    nav: body.children.find(c => c.tagName === 'nav'), account: body.children.find(c => c.tagName === 'dialog'),
    notify(target) { observers.filter(o => o.target === target).forEach(o => o.fn()); },
    resize(on) { media.matches = on; mediaListeners.forEach(fn => fn()); },
    get replaced() { return replaced; }, get active() { return active; }, Element };
}

test('mobile navigation delegates Search/Add/logout to existing handlers and safely renders account text', () => {
  const f = setup();
  f.nav.children.find(c => c.textContent === 'Add').click();
  f.nav.children.find(c => c.textContent === 'Search').click();
  assert.equal(f.get('fab-add').clicks, 1);
  assert.equal(f.get('choose-search').clicks, 1);
  f.nav.children.find(c => c.textContent === 'Account').click();
  assert.equal(f.account.open, true);
  assert.ok(f.account.textContent.includes('<img src=x> Reader'));
  f.account.children.find(c => c.textContent === 'Sign out').click();
  assert.equal(f.get('logout-btn').clicks, 1);
});

test('cross-page Add/Search links use existing dashboard, and one-time mobile intent is consumed', () => {
  const f = setup('library.html');
  assert.equal(f.nav.children.find(c => c.textContent === 'Search').href, 'dashboard.html?mobile=search');
  assert.equal(f.nav.children.find(c => c.textContent === 'Add').href, 'dashboard.html?mobile=add');
  assert.equal(f.nav.children.find(c => c.textContent === 'Library').attrs['aria-current'], 'page');
  const destination = setup('dashboard.html', true, '?mobile=search');
  assert.equal(destination.get('choose-search').clicks, 1);
  assert.equal(destination.replaced, '/dashboard.html');
  assert.equal(setup('dashboard.html', false, '?mobile=search').get('choose-search').clicks, 0);
});

test('mobile Library heading uses the renderer summary for capped shelves, reset and empty results', () => {
  const f = setup('library.html');
  const collection = f.get('shelves');
  for (const summary of ['21 of 27 matching papers shown','27 papers shown','0 papers shown','21 of 27 matching papers shown']) {
    collection.setAttribute('data-result-summary',summary);
    f.notify(collection);
    assert.equal(f.main.querySelector('.mobile-paper-count').textContent,summary);
  }
});

test('moving local search preserves the same control and restores desktop position on resize', () => {
  const f = setup('library.html');
  f.search.value = 'retained query';
  assert.equal(f.search.parentNode, f.main);
  f.resize(false);
  assert.equal(f.search.parentNode, f.header);
  assert.equal(f.header.children[0], f.search);
  assert.equal(f.search.value, 'retained query');
  f.resize(true);
  assert.equal(f.search.parentNode, f.main);
  assert.ok(f.main.children.indexOf(f.main.querySelector('.mobile-paper-count')) < f.main.children.indexOf(f.search),
    'Returning to mobile keeps the paper count between the heading and search');
});

test('mobile sheets isolate background, update navigation, trap focus, and restore desktop interactivity', () => {
  const f = setup();
  const dialog = f.dialogs[1];
  const first = new f.Element('button'), last = new f.Element('input');
  dialog.append(first, last); dialog.hidden = false; f.notify(dialog);
  assert.equal(f.main.inert, true);
  assert.equal(f.nav.children.find(c => c.textContent === 'Search').attrs['aria-current'], 'page');
  last.focus(); let prevented = false;
  f.events.keydown({ key: 'Tab', preventDefault() { prevented = true; } });
  assert.equal(prevented, true); assert.equal(f.active, first);
  f.resize(false); assert.equal(f.main.inert, false);
  f.resize(true); dialog.hidden = true; f.notify(dialog);
  assert.equal(f.main.inert, false);
  assert.equal(f.active, f.nav.children.find(c => c.textContent === 'Add'));
});

test('visible paper counts update after filtering without requests or exposing metadata', () => {
  const f = setup('category.html');
  const collection = f.get('shelf-row-container');
  const card = new f.Element(); card.className = 'paper-card'; collection.append(card); f.notify(collection);
  assert.equal(f.main.querySelector('.mobile-paper-count').textContent, '1 paper shown');
  collection.children = []; f.notify(collection);
  assert.equal(f.main.querySelector('.mobile-paper-count').textContent, '0 papers shown');
});

test('login is not given an authenticated shell', () => {
  const f = setup('index.html');
  assert.equal(f.nav, undefined);
  assert.equal(f.body.classes.has('mobile-app'), false);
});

test('Manage Categories reuses the Add button in its mobile heading and restores desktop position', () => {
  const f = setup('manage-categories.html');
  const button = f.get('add-category-btn');
  assert.equal(button.parentNode, f.main.querySelector('.dash-section-head'));
  assert.equal(button.textContent, '+ Add');
  f.resize(false);
  assert.equal(button.parentNode, f.main);
  assert.equal(button.nextSibling, f.get('category-list'));
  assert.equal(button.textContent, '+ Add Category');
  f.resize(true);
  assert.equal(button.parentNode, f.main.querySelector('.dash-section-head'));
});

test('category and details dialogs restore their opener after clearing inert, with a safe fallback if it is removed', () => {
  for (const page of ['manage-categories.html', 'paper-details.html']) {
    const f = setup(page);
    const opener = new f.Element('button'), cancel = new f.Element('button');
    f.main.append(opener);
    const dialog = f.dialogs[0]; dialog.append(cancel);
    f.events.click({ target: opener });
    dialog.hidden = false; f.notify(dialog);
    cancel.focus();
    assert.equal(f.main.inert, true);
    // The page's immediate focus attempt is blocked until the shell clears inert.
    dialog.hidden = true; opener.focus();
    assert.equal(f.active, cancel);
    f.notify(dialog);
    assert.equal(f.main.inert, false);
    assert.equal(f.active, opener);

    dialog.hidden = false; f.notify(dialog); opener.detach();
    dialog.hidden = true; f.notify(dialog);
    assert.equal(f.active, f.get(page === 'manage-categories.html' ? 'add-category-btn' : 'delete-btn'));
  }
});


test('dashboard mobile header opens existing Account and dismissible Reminders without backend requests', () => {
  const f = setup();
  const actions = f.header.querySelector('.mobile-home-actions');
  const [bell, avatar] = actions.children;
  assert.equal(bell.getAttribute('aria-label'), 'Reminders');
  assert.equal(avatar.getAttribute('aria-label'), 'Open account');
  avatar.click();
  assert.equal(f.account.open, true);
  assert.equal(avatar.getAttribute('aria-expanded'), 'true');
  f.account.close();
  assert.equal(avatar.getAttribute('aria-expanded'), 'false');
  const reminders = f.body.children.find(c => c.id === 'mobile-reminders');
  bell.click();
  assert.equal(reminders.open, true);
  assert.match(reminders.textContent, /Reminders are coming soon/);
  assert.match(reminders.textContent, /schedule reading reminders/);
  reminders.children[0].click();
  assert.equal(reminders.open, false);
  assert.equal(bell.getAttribute('aria-expanded'), 'false');
  bell.click();
  f.resize(false);
  assert.equal(reminders.open, false);
  bell.click();
  assert.equal(reminders.open, false);
  assert.equal(setup('library.html').header.querySelector('.mobile-home-actions'), null);
});

test('dashboard avatar uses existing authenticated image with safe initials and load-error fallback', () => {
  const f = setup();
  const avatar = f.header.querySelector('.mobile-home-actions').children[1];
  const [initials, image] = avatar.children;
  f.user.textContent = 'Ada Lovelace';
  f.notify(f.user);
  assert.equal(initials.textContent, 'AL');
  assert.equal(image.hidden, true);
  const source = f.get('user-avatar');
  source.setAttribute('src', 'https://lh3.googleusercontent.com/avatar');
  f.notify(source);
  assert.equal(image.getAttribute('src'), 'https://lh3.googleusercontent.com/avatar');
  image.events.load[0]();
  assert.equal(image.hidden, false);
  assert.equal(initials.hidden, true);
  image.events.error[0]();
  assert.equal(image.hidden, true);
  assert.equal(initials.hidden, false);
  source.setAttribute('src', 'javascript:alert(1)');
  f.notify(source);
  assert.equal(image.getAttribute('src'), null);
  f.user.textContent = '';
  f.notify(f.user);
  assert.equal(initials.textContent, 'R');
});
