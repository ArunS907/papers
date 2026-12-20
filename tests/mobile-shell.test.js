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
      this.classList = {
        add: c => this.classes.add(c), remove: c => this.classes.delete(c),
        contains: c => this.classes.has(c),
        toggle: (c, on) => on ? this.classes.add(c) : this.classes.delete(c)
      };
    }
    set textContent(value) { this.text = String(value); this.children = []; }
    get textContent() { return (this.text || '') + this.children.map(c => c.textContent).join(''); }
    set innerHTML(_) { throw new Error('Shell must use safe DOM construction'); }
    append(...children) { children.forEach(c => { c.detach(); c.parentNode = this; this.children.push(c); }); }
    prepend(...children) { children.reverse().forEach(child => { child.detach(); child.parentNode = this; this.children.unshift(child); }); }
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
    click() { this.clicks++; this.events.click?.forEach(fn => fn({ target: this, preventDefault() {}, stopPropagation() {} })); }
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
      if (selector === 'a' || selector === 'a[href]') return all.filter(c => c.tagName === 'a');
      if (selector === 'a, button') return all.filter(c => ['a', 'button'].includes(c.tagName));
      if (selector === 'a[href], button') return all.filter(c => ['a', 'button'].includes(c.tagName));
      if (selector.includes('button,')) return all.filter(c => ['button', 'input', 'a'].includes(c.tagName));
      return all.filter(c => c.className?.split(' ').includes(selector.slice(1)));
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  }
  const get = id => { if (!nodes.has(id)) nodes.set(id, new Element()); return nodes.get(id); };
  const body = new Element('body'), main = new Element('main'), header = new Element('header');
  const heading = new Element(); heading.className = 'dash-section-head'; main.append(heading);
  main.append(get('add-category-btn'), get('category-list'));
  const search = new Element(); search.className = 'nav-search'; header.append(search, new Element());
  header.append(get('user-avatar'));
  const brand = new Element(); brand.className = 'masthead-brand'; header.append(brand);
  const user = get('user-name'); user.textContent = '<img src=x> Reader';
  const dialogs = ['add-choice-modal', 'academic-search-modal'].map(id => { const d = get(id); d.id = id; d.hidden = true; return d; });
  const media = { matches: narrow, addEventListener: (_, fn) => mediaListeners.push(fn) };
  const events = {}, handlers = {};
  const document = {
    body, createElement: tag => new Element(tag), getElementById: get,
    querySelector: selector => ({ main, '.masthead': header, '.masthead-inner': header, '.masthead-brand': brand, '.nav-search': search, '#user-name strong': user })[selector],
    querySelectorAll: selector => selector === '.modal-backdrop' ? dialogs : [],
    addEventListener: (event, fn) => {
      (handlers[event] ||= []).push(fn);
      events[event] = value => handlers[event].forEach(handler => handler(value));
    }, get activeElement() { return active; }
  };
  let replaced;
  const context = vm.createContext({
    document, location: { pathname: '/' + page, search: query, href: 'http://localhost/' + page + query },
    matchMedia: () => media, URL, URLSearchParams, setTimeout, history: { replaceState: (_, __, url) => { replaced = url; } },
    fetch: async url => ({ ok: true, json: async () => url === '/api/auth/me' ? { isAuthenticated: true, user: { name: 'Ada Lovelace', email: 'ada@example.invalid', bio: 'Researcher' } } : [{ readingStatus: 'completed' }, { readingStatus: 'in-progress' }] }),
    csrfFetch: async (_, options) => ({ ok: true, json: async () => ({ user: { ...JSON.parse(options.body), email: 'ada@example.invalid' } }) }),
    MutationObserver: class { constructor(fn) { this.fn = fn; } observe(target) { observers.push({ target, fn: this.fn }); } }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/js/utils/profile.js'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/js/utils/mobileShell.js'), 'utf8'), context);
  return { context, get, body, main, header, search, media, dialogs, events, user,
    nav: body.querySelector('.app-primary-nav'), shell: body.querySelector('.app-sidebar'),
    backdrop: body.querySelector('.app-nav-backdrop'),
    addLink: body.querySelector('.app-sidebar-add'),
    accountAvatar: header.querySelector('.mobile-home-actions')?.children[1],
    hamburger: header.querySelector('.app-nav-toggle'),
    account: body.children.find(c => c.tagName === 'dialog'),
    notify(target) { observers.filter(o => o.target === target).forEach(o => o.fn()); },
    resize(on) { media.matches = on; mediaListeners.forEach(fn => fn()); },
    get replaced() { return replaced; }, get active() { return active; }, Element };
}

test('shared navigation has real branding, four destinations, and no bottom bar', () => {
  for (const page of ['dashboard.html', 'library.html', 'category.html', 'paper-details.html', 'manage-categories.html']) {
    const f = setup(page);
    assert.equal(f.shell.querySelector('.app-sidebar-brand').children[0].src, 'assets/Logo.svg');
    assert.equal(f.shell.querySelector('.app-sidebar-wordmark').textContent, 'CogniShelf');
    assert.equal(f.shell.querySelector('.app-sidebar-drawer-label').textContent, 'Menu');
    assert.equal(f.shell.querySelector('.app-sidebar-identity'), null);
    assert.equal(f.shell.querySelector('.app-sidebar-avatar'), null);
    assert.equal(f.shell.querySelector('.app-sidebar-count'), null);
    assert.deepEqual(f.nav.children.map(link => link.textContent), ['Home', 'Library', 'Search', 'Categories']);
    assert.deepEqual(f.shell.querySelector('.app-sidebar-utilities').children.map(link => link.textContent),
      ['Contact developer', 'Report an issue', 'Sign out']);
    const [contact, issue] = f.shell.querySelector('.app-sidebar-utilities').children;
    assert.equal(contact.href, 'mailto:cognishelf.support@gmail.com?subject=CogniShelf%20feedback');
    assert.equal(issue.href, 'https://github.com/ArunS907/cognishelf-support/issues');
    assert.equal(issue.rel, 'noopener noreferrer');
    assert.equal(f.body.querySelector('.mobile-bottom-nav'), null);
    assert.equal(f.body.querySelector('.app-shared-fab')?.href,
      page === 'dashboard.html' ? undefined : 'dashboard.html?mobile=add');
    const current = f.nav.children.filter(link => link.getAttribute('aria-current') === 'page');
    assert.equal(current.length, 1);
    assert.equal(current[0].textContent,
      page === 'dashboard.html' ? 'Home' : page === 'manage-categories.html' ? 'Categories' : 'Library');
  }
});

test('authenticated shell keeps bell, header avatars and FAB visible while hiding sidebar Add', () => {
  const f = setup();
  assert.ok(f.header.querySelector('.desktop-reminders-bell'));
  assert.ok(f.header.querySelector('.mobile-home-bell'));
  assert.ok(f.header.querySelector('.desktop-profile-trigger'));
  assert.ok(f.accountAvatar);
  assert.ok(f.get('fab-add'));
  const css = fs.readFileSync(path.join(__dirname, '../public/css/style.css'), 'utf8');
  assert.match(css, /\.mobile-app \.app-sidebar-add \{ display: none; \}/);
  assert.doesNotMatch(css, /\.mobile-app \.desktop-profile-trigger\s*\{ display: none; \}/);
  assert.doesNotMatch(css, /\.mobile-app \.mobile-home-actions \.mobile-home-avatar\s*\{ display: none; \}/);
  assert.match(css, /@media \(min-width: 901px\)[\s\S]*?\.mobile-app #fab-add \{ display: flex; z-index: 35; \}/);
  assert.match(css, /\.mobile-app \.app-shared-fab \{ display: flex; z-index: 35;/);
});

test('overview keeps five data rows and filters while mobile displays one three-stat row', () => {
  const dashboard = fs.readFileSync(path.join(__dirname, '../public/dashboard.html'), 'utf8');
  assert.equal((dashboard.match(/class="stat-row"/g) || []).length, 5);
  for (const status of ['to-read', 'in-progress', 'completed']) {
    assert.match(dashboard, new RegExp(`href="library\\.html\\?status=${status}"`));
  }
  const css = fs.readFileSync(path.join(__dirname, '../public/css/style.css'), 'utf8');
  assert.match(css, /\.mobile-app \.dashboard-grid \.stats-panel \{\s*max-width: none;/);
  assert.match(css, /\.mobile-app \.dashboard-grid \.stat-list \{ grid-template-columns: repeat\(3, minmax\(0, 1fr\)\); gap: 0; \}/);
  assert.match(css, /\.mobile-app \.dashboard-grid \.stat-row:nth-child\(2\),\s*\.mobile-app \.dashboard-grid \.stat-row:nth-child\(5\) \{ display: none; \}/);
});

test('active sidebar and drawer navigation retain dynamic state with bronze styling', () => {
  const css = fs.readFileSync(path.join(__dirname, '../public/css/style.css'), 'utf8');
  assert.match(css, /\.mobile-app \.app-nav-link\[aria-current="page"\] \{\s*background: #ecdcb9; color: #5e3f12; font-weight: 600;\s*border-left: 4px solid #8a5f22;/);
  assert.match(css, /\.mobile-app \.app-nav-link\[aria-current="page"\] i \{ color: #5e3f12; \}/);
  for (const [page, name] of [['dashboard.html', 'Home'], ['library.html', 'Library'], ['category.html', 'Library'], ['paper-details.html', 'Library'], ['manage-categories.html', 'Categories']]) {
    const f = setup(page);
    assert.equal(f.nav.children.find(link => link.getAttribute('aria-current') === 'page').textContent, name);
  }
});

test('Search takes the active navigation state while its dialog is open', () => {
  const f = setup();
  const home = f.nav.children.find(link => link.textContent === 'Home');
  const search = f.nav.children.find(link => link.textContent === 'Search');
  assert.equal(home.getAttribute('aria-current'), 'page');
  const dialog = f.get('academic-search-modal');
  dialog.hidden = false; f.notify(dialog);
  assert.equal(search.getAttribute('aria-current'), 'page');
  assert.equal(home.getAttribute('aria-current'), null);
  dialog.hidden = true; f.notify(dialog);
  assert.equal(home.getAttribute('aria-current'), 'page');
});

test('Dashboard stats link to canonical Library filters and login footer offers support email', () => {
  const dashboard = fs.readFileSync(path.join(__dirname, '../public/dashboard.html'), 'utf8');
  for (const status of ['to-read', 'in-progress', 'completed']) {
    assert.match(dashboard, new RegExp(`href="library\\.html\\?status=${status}"`));
  }
  assert.match(dashboard, /href="library\.html" aria-label="View all papers in Library"/);
  assert.doesNotMatch(dashboard.match(/<dl class="stat-list">([\s\S]*?)<\/dl>/)[1], /[○◐✓]/);
  assert.match(dashboard, /ti-calendar-month/);
  const login = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
  assert.match(login, /href="mailto:cognishelf\.support@gmail\.com">Contact<\/a>/);
  assert.doesNotMatch(login, /href="https:\/\/github\.com\/ArunS907"[^>]*>GitHub<\/a>/);
  const css = fs.readFileSync(path.join(__dirname, '../public/css/style.css'), 'utf8');
  assert.match(css, /\.mobile-app \.masthead-actions \.user-name \{ display: none; \}/);
  assert.match(css, /#reading-list > \.paper-card\.academic-paper:first-child[\s\S]*?aspect-ratio: 1/);
});

test('mobile drawer opens accessibly, traps focus, and closes by Escape, backdrop, close button and resize', () => {
  const f = setup();
  assert.equal(f.shell.inert, true);
  assert.equal(f.hamburger.getAttribute('aria-expanded'), 'false');
  const open = () => {
    f.hamburger.click();
    assert.equal(f.shell.inert, false);
    assert.equal(f.hamburger.getAttribute('aria-expanded'), 'true');
    assert.equal(f.backdrop.hidden, false);
    assert.equal(f.body.classes.has('app-nav-open'), true);
    assert.equal(f.active, f.shell.querySelector('.app-sidebar-close'));
  };
  open();
  const first = f.shell.querySelector('.app-sidebar-brand');
  const last = f.shell.querySelector('.app-nav-signout');
  last.focus();
  let prevented = false;
  f.events.keydown({ key: 'Tab', preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(f.active, first);
  first.focus();
  f.events.keydown({ key: 'Tab', shiftKey: true, preventDefault() {} });
  assert.equal(f.active, last);
  f.events.keydown({ key: 'Escape', preventDefault() {} });
  assert.equal(f.shell.inert, true);
  assert.equal(f.active, f.hamburger);
  open(); f.backdrop.click(); assert.equal(f.shell.inert, true);
  open(); f.shell.querySelector('.app-sidebar-close').click(); assert.equal(f.shell.inert, true);
  open(); f.resize(false);
  assert.equal(f.shell.inert, false);
  assert.equal(f.hamburger.getAttribute('aria-expanded'), 'false');
  assert.equal(f.backdrop.hidden, true);
});

test('mobile navigation delegates Add/Search/logout to existing handlers and safely renders account text', async () => {
  const f = setup();
  f.context.fetch = async url => ({ ok: true, json: async () => url === '/api/auth/me' ? { isAuthenticated: true, user: { name: '<img src=x> Reader', email: 'reader@example.invalid' } } : [] });
  f.addLink.click();
  f.nav.children.find(c => c.textContent === 'Search').click();
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.equal(f.get('fab-add').clicks, 2);
  assert.equal(f.get('choose-search').clicks, 1);
  assert.equal(f.nav.children.find(c => c.textContent === 'Search').href, 'dashboard.html?mobile=search');
  f.accountAvatar.click();
  assert.equal(f.account.open, true);
  await settleProfile();
  assert.equal(profileParts(f).details.children[0].textContent, '<img src=x> Reader');
  assert.equal(profileParts(f).details.children[0].children.length, 0);
  profileParts(f).view.children.find(c => c.className.includes('mobile-profile-signout')).click();
  assert.equal(f.get('logout-btn').clicks, 1);
});

test('cross-page Add/Search links use existing dashboard, and one-time mobile intent is consumed', async () => {
  const f = setup('library.html');
  assert.equal(f.nav.children.find(c => c.textContent === 'Search').href, 'dashboard.html?mobile=search');
  assert.equal(f.addLink.href, 'dashboard.html?mobile=add');
  assert.equal(f.nav.children.find(c => c.textContent === 'Library').attrs['aria-current'], 'page');
  const destination = setup('dashboard.html', true, '?mobile=search');
  destination.events.DOMContentLoaded();
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.equal(destination.get('choose-search').clicks, 1);
  assert.equal(destination.get('fab-add').clicks, 1);
  assert.equal(destination.replaced, '/dashboard.html');
  const desktop = setup('dashboard.html', false, '?mobile=search');
  desktop.events.DOMContentLoaded();
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.equal(desktop.get('choose-search').clicks, 1);
});

test('secondary-page floating Add action opens the original Dashboard add chooser once', () => {
  const library = setup('library.html');
  const action = library.body.querySelector('.app-shared-fab');
  assert.equal(action.href, 'dashboard.html?mobile=add');
  assert.equal(action.getAttribute('aria-label'), 'Add a paper');
  const dashboard = setup('dashboard.html', true, '?mobile=add');
  assert.equal(dashboard.get('fab-add').clicks, 1);
  assert.equal(dashboard.get('choose-search').clicks, 0);
  assert.equal(dashboard.replaced, '/dashboard.html');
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

test('desktop header search is contextual while mobile keeps the existing control', () => {
  const css = fs.readFileSync(path.join(__dirname, '../public/css/style.css'), 'utf8');
  assert.match(css, /@media \(min-width: 901px\)[\s\S]*?\.mobile-app:not\(\[data-mobile-page="library"\]\):not\(\[data-mobile-page="category"\]\):not\(\[data-mobile-page="paper-details"\]\) \.masthead \.nav-search \{ display: none; \}/);
  for (const page of ['library.html', 'category.html']) {
    const f = setup(page, false);
    assert.equal(f.search.parentNode, f.header);
    f.resize(true);
    assert.equal(f.search.parentNode, f.main);
  }
  const dashboard = setup('dashboard.html');
  assert.equal(dashboard.search.parentNode, dashboard.main);
  const paperDetails = fs.readFileSync(path.join(__dirname, '../public/paper-details.html'), 'utf8');
  assert.match(paperDetails, /class="nav-search"/);
  const paper = setup('paper-details.html', false);
  assert.equal(paper.search.parentNode, paper.header);
  paper.resize(true);
  assert.equal(paper.search.parentNode, paper.header, 'Paper Details keeps the desktop search control out of mobile content');
  const manage = fs.readFileSync(path.join(__dirname, '../public/manage-categories.html'), 'utf8');
  assert.doesNotMatch(manage, /class="nav-search"/);
  const category = fs.readFileSync(path.join(__dirname, '../public/category.html'), 'utf8');
  assert.match(category, /placeholder="Search this category…"/);
});

test('mobile Search isolates its dialog, traps focus within it, and restores desktop interactivity', () => {
  const f = setup();
  const dialog = f.dialogs[1];
  const first = new f.Element('button'), last = new f.Element('input');
  dialog.append(first, last); dialog.hidden = false; f.notify(dialog);
  assert.equal(f.main.inert, true);
  assert.equal(f.shell.inert, true);
  assert.equal(dialog.getAttribute('aria-modal'), 'true');
  assert.equal(dialog.getAttribute('aria-labelledby'), 'mobile-search-title');
  last.focus(); let prevented = false;
  f.events.keydown({ key: 'Tab', preventDefault() { prevented = true; } });
  assert.equal(prevented, true); assert.equal(f.active, first);
  first.focus();
  f.events.keydown({ key: 'Tab', shiftKey: true, preventDefault() {} });
  assert.equal(f.active, last);
  f.resize(false); assert.equal(f.main.inert, false);
  assert.equal(dialog.getAttribute('aria-modal'), 'true');
  assert.equal(dialog.getAttribute('aria-labelledby'), 'academic-search-title');
  f.resize(true); dialog.hidden = true; f.notify(dialog);
  assert.equal(f.main.inert, false);
  assert.equal(f.active, f.hamburger);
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
  assert.equal(f.nav, null);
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


test('Dashboard Account and shared Reminders controls open and close correctly', () => {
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
  assert.equal(reminders.children[2].className, 'reminders-content');
  assert.doesNotMatch(reminders.textContent, /coming soon/);
  reminders.children[0].click();
  assert.equal(reminders.open, false);
  assert.equal(bell.getAttribute('aria-expanded'), 'false');
  bell.click();
  f.resize(false);
  assert.equal(reminders.open, true);
  reminders.children[0].click();
  assert.equal(reminders.open, false);
  assert.equal(f.active, bell);
  assert.ok(setup('library.html').header.querySelector('.mobile-home-actions'));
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


const settleProfile = () => new Promise(resolve => setImmediate(resolve));
function profileParts(f) {
  const panel = f.account.querySelector('.mobile-profile');
  const view = panel.querySelector('.mobile-profile-view');
  const identity = view.querySelector('.mobile-profile-identity');
  const details = identity.querySelector('.mobile-profile-details');
  const form = panel.querySelector('.mobile-profile-form');
  const inputs = form.children.filter(c => c.className === 'field').map(c => c.children[1]);
  const buttons = form.children.filter(c => c.tagName === 'button');
  return { panel, view, identity, details, form, inputs, buttons,
    edit: details.children.find(c => c.tagName === 'button'),
    status: panel.querySelector('.mobile-profile-status') };
}

test('one Profile panel renders real user/status data from header avatars', async () => {
  const f = setup();
  const calls = [];
  f.context.fetch = async url => { calls.push(url); return { ok: true, json: async () => url === '/api/auth/me'
    ? { isAuthenticated: true, user: { name: '<b>Ada</b>', email: 'long-address@example.invalid', bio: 'Research & reading', profileImage: 'https://example.invalid/photo' } }
    : [{ readingStatus: 'in-progress' }, { readingStatus: 'completed' }, { readingStatus: 'to-read' }, { readingStatus: 'dropped' }] }; };
  f.header.querySelector('.mobile-home-actions').children[1].click();
  await settleProfile();
  const p = profileParts(f);
  assert.equal(p.details.children[0].textContent, '<b>Ada</b>');
  assert.equal(p.details.children[0].children.length, 0);
  assert.equal(p.details.querySelector('.mobile-profile-email').textContent, 'long-address@example.invalid');
  assert.equal(p.details.querySelector('.mobile-profile-bio').textContent, 'Research & reading');
  assert.deepEqual(p.view.querySelector('.mobile-profile-stats').children.map(c => c.children[0].textContent), ['4', '1', '1']);
  const avatar = p.identity.querySelector('.mobile-profile-avatar');
  const [initials, image] = avatar.children;
  assert.equal(image.getAttribute('src'), 'https://example.invalid/photo');
  image.events.load[0](); assert.equal(initials.hidden, true);
  image.events.error[0](); assert.equal(image.hidden, true); assert.equal(initials.hidden, false);
  const support = p.view.querySelector('.mobile-profile-actions').children;
  assert.equal(support[0].href, 'manage-categories.html');
  assert.equal(support[1].href, 'mailto:cognishelf.support@gmail.com?subject=CogniShelf%20feedback');
  assert.equal(support[2].href, 'https://github.com/ArunS907/cognishelf-support/issues');
  assert.equal(support[2].rel, 'noopener noreferrer');
  p.view.children.find(c => c.className.includes('mobile-profile-signout')).click();
  assert.equal(f.get('logout-btn').clicks, 1);
  f.account.close();
  f.resize(false);
  f.header.querySelector('.desktop-profile-trigger').click();
  await settleProfile();
  assert.equal(profileParts(f).panel, p.panel);
  assert.equal(f.account.open, true);
  assert.deepEqual(calls, ['/api/auth/me', '/api/papers', '/api/auth/me', '/api/papers']);
});

test('Profile edit keeps email/photo read-only and saves only name/bio once, updating visible identity', async () => {
  const f = setup();
  f.accountAvatar.click();
  await settleProfile();
  const p = profileParts(f);
  p.edit.click();
  const [name, email, bio] = p.inputs;
  assert.equal(email.readOnly, true);
  assert.equal(email.value, 'ada@example.invalid');
  assert.equal(p.form.hidden, false);
  assert.equal(p.view.hidden, true);
  assert.ok(p.form.children.some(c => c.className === 'mobile-profile-avatar'));
  name.value = '  My chosen name  '; bio.value = '  Research bio  '; email.value = 'other@example.invalid';
  let finish, submitted;
  f.context.csrfFetch = (url, options) => { assert.equal(submitted, undefined); submitted = { url, options }; return new Promise(resolve => { finish = resolve; }); };
  const saving = p.form.events.submit[0]({ preventDefault() {} });
  await p.form.events.submit[0]({ preventDefault() {} });
  assert.equal(p.buttons[0].disabled, true);
  assert.equal(p.buttons[0].textContent, 'Saving...');
  assert.equal(submitted.url, '/api/auth/profile');
  assert.equal(submitted.options.method, 'PUT');
  assert.deepEqual(JSON.parse(submitted.options.body), { name: 'My chosen name', bio: 'Research bio' });
  finish({ ok: true, json: async () => ({ user: { name: 'My chosen name', bio: 'Research bio', email: 'ada@example.invalid' } }) });
  await saving;
  assert.equal(f.user.textContent, 'My chosen name');
  assert.equal(p.details.children[0].textContent, 'My chosen name');
  assert.equal(p.details.querySelector('.mobile-profile-bio').textContent, 'Research bio');
  assert.equal(p.form.hidden, true); assert.equal(p.view.hidden, false);
  assert.equal(p.status.textContent, 'Profile saved.');
});

test('Profile edit validates locally and preserves input on API failure without retrying', async () => {
  const f = setup('library.html');
  f.accountAvatar.click(); await settleProfile();
  const p = profileParts(f); p.edit.click();
  let requests = 0;
  f.context.csrfFetch = async () => { requests++; return { ok: false, json: async () => ({ error: 'Invalid request' }) }; };
  p.inputs[0].value = '  '; p.inputs[2].value = '';
  await p.form.events.submit[0]({ preventDefault() {} }); assert.equal(requests, 0);
  p.inputs[0].value = 'Reader'; p.inputs[2].value = 'x'.repeat(201);
  await p.form.events.submit[0]({ preventDefault() {} }); assert.equal(requests, 0);
  p.inputs[2].value = 'Keep this bio';
  await p.form.events.submit[0]({ preventDefault() {} });
  assert.equal(requests, 1); assert.equal(p.form.hidden, false);
  assert.equal(p.inputs[2].value, 'Keep this bio'); assert.equal(p.buttons[0].disabled, false);
  assert.match(p.status.textContent, /Could not save/);
});

test('Profile requests stay lazy and unavailable library counts are never fabricated', async () => {
  const desktop = setup('dashboard.html', false);
  let requests = 0;
  desktop.context.fetch = async () => { requests++; return { ok: false }; };
  await settleProfile();
  assert.equal(requests, 0);
  const f = setup();
  f.context.fetch = async () => { throw new Error('offline'); };
  f.accountAvatar.click(); await settleProfile();
  const p = profileParts(f);
  assert.equal(p.edit.disabled, true);
  assert.deepEqual(p.view.querySelector('.mobile-profile-stats').children.map(c => c.children[0].textContent), ['\u2014', '\u2014', '\u2014']);
  assert.match(p.status.textContent, /Could not load/);
});

test('Dashboard and Profile share status count semantics, including four-digit totals', () => {
  const f = setup();
  f.context.entries = Array.from({ length: 1234 }, (_, i) => ({ readingStatus: i < 400 ? 'in-progress' : i < 800 ? 'completed' : 'to-read' }));
  assert.deepEqual(JSON.parse(JSON.stringify(vm.runInContext('libraryStatusCounts(entries)', f.context))), { total: 1234, inProgress: 400, completed: 400, toRead: 434 });
  assert.match(fs.readFileSync(path.join(__dirname, '../public/js/pages/dashboard.js'), 'utf8'), /libraryStatusCounts\(papers\)/);
});


for (const narrow of [false, true]) test(`${narrow ? 'mobile' : 'desktop'} large Profile avatar opens the same Edit Profile flow and preserves drafts`, async () => {
  const f = setup('dashboard.html', narrow);
  const trigger = narrow ? f.header.querySelector('.mobile-home-actions').children[1] : f.header.querySelector('.desktop-profile-trigger');
  trigger.focus(); trigger.click();
  await settleProfile();
  const p = profileParts(f);
  const largeAvatar = p.identity.querySelector('.mobile-profile-avatar');
  assert.equal(largeAvatar.tagName, 'button');
  assert.equal(largeAvatar.type, 'button');
  assert.equal(largeAvatar.getAttribute('aria-label'), 'Edit profile');
  largeAvatar.click();
  assert.equal(p.form.hidden, false);
  assert.equal(f.active, p.inputs[0]);
  p.inputs[0].value = 'Chosen name';
  p.inputs[2].value = 'Chosen bio';
  largeAvatar.click();
  assert.equal(p.inputs[0].value, 'Chosen name');
  assert.equal(p.inputs[2].value, 'Chosen bio');
  assert.equal(p.inputs[1].readOnly, true);
  let saved;
  f.context.csrfFetch = async (url, options) => {
    saved = { url, method: options.method, body: JSON.parse(options.body) };
    return { ok: true, json: async () => ({ user: { name: 'Chosen name', bio: 'Chosen bio', email: 'ada@example.invalid' } }) };
  };
  await p.form.events.submit[0]({ preventDefault() {} });
  assert.deepEqual(saved, { url: '/api/auth/profile', method: 'PUT', body: { name: 'Chosen name', bio: 'Chosen bio' } });
  assert.equal(f.user.textContent, 'Chosen name');
  assert.equal(p.details.children[0].textContent, 'Chosen name');
  assert.equal(p.details.querySelector('.mobile-profile-bio').textContent, 'Chosen bio');
  f.account.close();
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  assert.equal(f.active, trigger);
});

test('desktop avatar wraps the existing photo, keeps initials on errors, and shares the Account panel', async () => {
  const f = setup('library.html', false);
  const trigger = f.header.querySelector('.desktop-profile-trigger');
  const photo = f.get('user-avatar');
  assert.equal(photo.parentNode, trigger);
  assert.equal(trigger.getAttribute('aria-label'), 'Open account');
  assert.equal(trigger.getAttribute('aria-haspopup'), 'dialog');
  const initials = trigger.querySelector('.desktop-profile-initials');
  assert.equal(photo.hidden, true);
  assert.equal(initials.hidden, false);
  photo.setAttribute('src', 'https://example.invalid/photo');
  photo.complete = true; photo.naturalWidth = 96;
  f.notify(photo);
  assert.equal(photo.hidden, false);
  photo.events.error[0]();
  assert.equal(initials.hidden, false);
  trigger.click(); await settleProfile();
  const panel = profileParts(f).panel;
  assert.equal(f.account.open, true);
  assert.equal(trigger.getAttribute('aria-expanded'), 'true');
  f.resize(true);
  assert.equal(f.account.open, true);
  f.account.close();
  f.accountAvatar.click(); await settleProfile();
  assert.equal(profileParts(f).panel, panel);
});

test('desktop Settings gear keeps its existing category/report destinations and toggle handlers', () => {
  for (const file of ['dashboard.html', 'library.html', 'category.html', 'paper-details.html']) {
    const html = fs.readFileSync(path.join(__dirname, '../public', file), 'utf8');
    assert.match(html, /id="settings-toggle-btn"/);
    assert.match(html, /id="settings-dropdown"/);
    assert.match(html, /manage-categories\.html/);
    assert.match(html, /https:\/\/github\.com\/ArunS907\/cognishelf-support\/issues/);
    assert.match(html, /<script src="js\/utils\/settingsPopover\.js"><\/script>/);
    const source = fs.readFileSync(path.join(__dirname, '../public/js/utils/settingsPopover.js'), 'utf8');
    assert.match(source, /btn\.addEventListener\('click'/);
    let click, outside;
    const button = { addEventListener(_, handler) { click = handler; }, setAttribute(key, value) { this[key] = value; } };
    const panel = { hidden: true };
    vm.runInNewContext(source, { document: {
      getElementById: id => id === 'settings-toggle-btn' ? button : panel,
      addEventListener(_, handler) { outside = handler; }
    } });
    click({ stopPropagation() {} });
    assert.equal(panel.hidden, false); assert.equal(button['aria-expanded'], 'true');
    click({ stopPropagation() {} });
    assert.equal(panel.hidden, true); assert.equal(button['aria-expanded'], 'false');
    click({ stopPropagation() {} });
    outside({ target: { closest: () => null } });
    assert.equal(panel.hidden, true);
  }
});


for (const narrow of [false, true]) test(`${narrow ? 'mobile retains' : 'desktop hides'} Account navigation utilities and sign out`, async () => {
  const f = setup('dashboard.html', narrow);
  const trigger = narrow ? f.accountAvatar : f.header.querySelector('.desktop-profile-trigger');
  trigger.click(); await settleProfile();
  const p = profileParts(f);
  const actions = p.view.querySelector('.mobile-profile-actions');
  const signOut = p.view.children.find(c => c.className.includes('mobile-profile-signout'));
  assert.equal(actions.hidden, !narrow);
  assert.equal(signOut.hidden, !narrow);
  assert.deepEqual(actions.children.map(c => c.textContent), ['Categories', 'Contact developer', 'Report an issue']);
  assert.equal(p.details.children[0].textContent, 'Ada Lovelace');
  assert.equal(p.view.querySelector('.mobile-profile-stats').children.length, 3);
  assert.equal(p.edit.disabled, false);
  f.resize(!narrow);
  assert.equal(actions.hidden, narrow);
  assert.equal(signOut.hidden, narrow);
  assert.equal(f.account.open, true);
});

test('desktop Settings contains categories, email contact and issue links, with no Profile or logout duplicate', () => {
  for (const file of ['dashboard.html', 'library.html', 'category.html', 'paper-details.html']) {
    const html = fs.readFileSync(path.join(__dirname, '../public', file), 'utf8');
    const menu = html.match(/<div\s+[^>]*id="settings-dropdown"[^>]*>([\s\S]*?)<\/div>/)[1];
    const links = [...menu.matchAll(/<a\s[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)];
    assert.deepEqual(links.map(m => m[1]), ['manage-categories.html', 'mailto:cognishelf.support@gmail.com?subject=CogniShelf%20feedback', 'https://github.com/ArunS907/cognishelf-support/issues']);
    assert.deepEqual(links.map(m => m[2].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').trim()), ['Manage categories', 'Contact developer', 'Report an issue']);
    assert.doesNotMatch(links[1][0], /target="_blank"/);
    for (const link of links.slice(2)) {
      assert.match(link[0], /target="_blank"/);
      assert.match(link[0], /rel="noopener noreferrer"/);
    }
    assert.equal((html.match(/id="logout-btn"/g) || []).length, 1);
    assert.ok(!/Sign out|Edit profile/.test(menu));
  }
});

test('existing header Sign out handlers retain the shared logout flow and redirect only on success', async () => {
  for (const page of ['dashboard', 'library', 'category', 'paperDetails', 'manageCategories']) {
    const source = fs.readFileSync(path.join(__dirname, '../public/js/pages', page + '.js'), 'utf8');
    const handler = source.match(/document\.getElementById\('logout-btn'\)\.addEventListener\('click', async \(\) => \{[\s\S]*?\n\}\);/)[0];
    let click, calls = 0, allowed = false;
    const window = { location: { href: 'current.html' } };
    vm.runInNewContext(handler, {
      window, document: { getElementById: id => { assert.equal(id, 'logout-btn'); return { addEventListener: (_, callback) => { click = callback; } }; } },
      signOut: async () => { calls++; return allowed; }
    });
    await click(); assert.equal(calls, 1); assert.equal(window.location.href, 'current.html');
    allowed = true;
    await click(); assert.equal(calls, 2); assert.equal(window.location.href, page === 'dashboard' ? '/' : 'index.html');
  }
});


test('Dashboard mobile branding omits the tagline while preserving login and contextual greeting copy', () => {
  const f = setup();
  const brand = f.header.querySelector('.masthead-brand');
  assert.equal(brand.querySelector('.mobile-home-subtitle'), null);
  assert.match(f.main.querySelector('.mobile-greeting').textContent, /Keep building your research library\./);
  const dashboard = fs.readFileSync(path.join(__dirname, '../public/dashboard.html'), 'utf8');
  assert.match(dashboard, /<h1>CogniShelf<\/h1>/);
  const login = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
  assert.ok(login.includes("A quiet shelf for what you're learning"));
});

for (const narrow of [false, true]) test(`${narrow ? 'mobile' : 'desktop'} bell opens the shared Reminders dialog and asks the feature module to refresh`, () => {
  const f = setup('dashboard.html', narrow);
  const mobileBell = f.header.querySelector('.mobile-home-actions').children[0];
  const desktopBell = f.header.querySelector('.desktop-reminders-bell');
  const desktopAvatar = f.header.querySelector('.desktop-profile-trigger');
  assert.equal(desktopBell.nextSibling, desktopAvatar);
  assert.equal(desktopBell.getAttribute('aria-label'), 'Reminders');
  assert.equal(desktopBell.getAttribute('aria-haspopup'), 'dialog');
  assert.equal(desktopBell.title, 'Reminders');
  assert.equal(desktopBell.getAttribute('aria-controls'), mobileBell.getAttribute('aria-controls'));
  const dialogs = f.body.children.filter(c => c.id === 'mobile-reminders');
  assert.equal(dialogs.length, 1);
  const reminders = dialogs[0];
  assert.equal(reminders.tagName, 'dialog');
  assert.equal(reminders.getAttribute('aria-labelledby'), 'mobile-reminders-title');
  let opens = 0;
  reminders.onOpen = () => { opens++; };
  const bell = narrow ? mobileBell : desktopBell;
  bell.focus(); bell.click();
  assert.equal(reminders.open, true);
  assert.equal(f.active, reminders.children[0]);
  assert.equal(bell.getAttribute('aria-expanded'), 'true');
  assert.equal(reminders.children[1].textContent, 'Reminders');
  assert.equal(reminders.children[2].className, 'reminders-content');
  assert.equal(opens, 1);
  assert.equal(mobileBell.children[1].hidden, true);
  assert.equal(desktopBell.children[1].hidden, true);
  reminders.events.click[0]({ target: reminders.children[2] });
  assert.equal(reminders.open, true);
  reminders.events.click[0]({ target: reminders });
  assert.equal(reminders.open, false);
  assert.equal(f.active, bell);
  assert.equal(desktopBell.getAttribute('aria-expanded'), 'false');
  assert.equal(mobileBell.getAttribute('aria-expanded'), 'false');
  bell.click();
  reminders.close(); // Native dialog close event also covers Escape dismissal.
  assert.equal(f.active, bell);
  assert.ok(setup('library.html', narrow).header.querySelector('.desktop-reminders-bell'));
});
