const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../public/js/utils/reminders.js'), 'utf8');
const future = () => new Date(Date.now() + 86400000).toISOString();
const past = () => new Date(Date.now() - 3600000).toISOString();
const entry = '333333333333333333333333';
const localParts = value => {
  const date = new Date(value), pad = n => String(n).padStart(2, '0');
  return { day: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    time: `${pad(date.getHours())}:${pad(date.getMinutes())}` };
};

function setup(initial = [], { libraryEntries = [{ id: entry, title: '<img src=x onerror=alert(1)>' }], failWrites = false } = {}) {
  let active;
  class Element {
    constructor(tag = 'div') {
      this.tagName = tag; this.children = []; this.events = {}; this.attrs = {};
      this.hidden = false; this.disabled = false; this.value = '';
    }
    set textContent(value) { this.text = String(value); this.children = []; }
    get textContent() { return (this.text || '') + this.children.map(child => child.textContent).join(''); }
    set innerHTML(_) { throw new Error('Reminder metadata must stay literal text'); }
    append(...nodes) { this.children.push(...nodes); }
    prepend(node) { this.children.unshift(node); }
    replaceChildren(...nodes) { this.text = ''; this.children = nodes; }
    get firstChild() { return this.children[0]; }
    addEventListener(name, fn) { (this.events[name] ||= []).push(fn); }
    setAttribute(name, value) { this.attrs[name] = value; }
    getAttribute(name) { return this.attrs[name]; }
    click() { for (const fn of this.events.click || []) fn({ target: this, preventDefault() {} }); }
    focus() { active = this; }
    contains(other) { return other === this || this.children.some(child => child.contains(other)); }
    scrollIntoView() {}
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    querySelectorAll(selector) {
      const all = this.children.flatMap(child => [child, ...child.querySelectorAll(selector)]);
      return all.filter(child => selector.startsWith('.') ? child.className?.split(' ').includes(selector.slice(1))
        : selector === '[role="option"]' ? child.getAttribute('role') === 'option' : child.tagName === selector);
    }
  }
  const dialog = new Element('dialog'); dialog.open = true;
  const mount = new Element(); mount.className = 'reminders-content'; dialog.append(mount);
  const bells = [new Element('button'), new Element('button')];
  for (const bell of bells) {
    const badge = new Element('span'); badge.className = 'reminders-badge'; badge.hidden = true; bell.append(badge);
  }
  const requests = [];
  const records = initial.map(row => ({ ...row }));
  const library = libraryEntries;
  let nextId = 10;
  const response = data => ({ ok: true, async json() { return data; } });
  const fetch = async url => {
    requests.push(['GET', url]);
    return response(url === '/api/papers' ? library : { reminders: records.filter(row => !row.completedAt) });
  };
  const csrfFetch = async (url, options) => {
    requests.push([options.method, url]);
    if (failWrites) return { ok: false };
    const body = options.body ? JSON.parse(options.body) : {};
    if (options.method === 'POST') {
      const reminder = { id: String(nextId++), libraryEntryId: body.libraryEntryId, paperId: 'paper', paperTitle: library[0].title,
        scheduledFor: body.scheduledFor, timeZone: body.timeZone, note: body.note, completedAt: null };
      records.push(reminder); return response({ reminder });
    }
    const id = url.split('/')[3];
    const index = records.findIndex(row => row.id === id);
    if (options.method === 'PUT') { records[index] = { ...records[index], ...body }; return response({ reminder: records[index] }); }
    if (options.method === 'PATCH') { records[index].completedAt = new Date().toISOString(); return response({ id, completedAt: records[index].completedAt }); }
    records.splice(index, 1); return response({ message: 'Reminder deleted.' });
  };
  let tick;
  const document = { getElementById: id => id === 'mobile-reminders' ? dialog : null,
    querySelectorAll: () => bells, createElement: tag => new Element(tag) };
  const context = vm.createContext({ document, fetch, csrfFetch, Intl, Date, setInterval(fn) { tick = fn; } });
  vm.runInContext(source, context);
  const settle = () => new Promise(resolve => setImmediate(resolve));
  const button = label => mount.querySelectorAll('button').find(value => value.textContent === label);
  return { dialog, mount, bells, records, requests, tick: () => tick(), settle, button, get active() { return active; } };
}

test('desktop/mobile bells use one server-backed list, literal metadata, and due-only badges', async () => {
  const f = setup([
    { id: '1', paperTitle: '<b>Literal paper</b>', scheduledFor: past(), note: '<img src=x>', completedAt: null },
    { id: '2', paperTitle: 'Upcoming paper', scheduledFor: future(), note: '', completedAt: null }
  ]);
  await f.settle();
  assert.equal(f.requests[0][1], '/api/reminders');
  assert.equal(f.mount.querySelectorAll('.reminder-row').length, 2);
  assert.match(f.mount.textContent, /Overdue/);
  assert.match(f.mount.textContent, /Upcoming/);
  assert.match(f.mount.textContent, /<b>Literal paper<\/b>/);
  assert.match(f.mount.textContent, /<img src=x>/);
  for (const bell of f.bells) { assert.equal(bell.querySelector('.reminders-badge').textContent, '1'); assert.equal(bell.querySelector('.reminders-badge').hidden, false); }
  await f.dialog.onOpen();
  assert.equal(f.requests.filter(([, url]) => url === '/api/reminders').length, 2);
});

test('empty state and custom picker use only current-library papers; local date/time save refreshes list', async () => {
  const f = setup(); await f.settle();
  assert.match(f.mount.textContent, /No reminders yet/);
  assert.equal(f.bells[0].querySelector('.reminders-badge').hidden, true);
  f.button('+ Add reminder').click(); await f.settle();
  assert.equal(f.mount.querySelector('select'), null);
  assert.equal(f.mount.querySelectorAll('input').some(input => input.type === 'datetime-local'), false);
  const trigger = f.mount.querySelector('.reminder-paper-trigger');
  assert.equal(trigger.getAttribute('role'), 'combobox');
  trigger.click();
  assert.equal(trigger.getAttribute('aria-expanded'), 'true');
  assert.equal(f.mount.querySelectorAll('[role="option"]')[0].textContent, '<img src=x onerror=alert(1)>');
  f.mount.querySelectorAll('[role="option"]')[0].click();
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  const day = new Date(Date.now() + 86400000), chosen = localParts(day);
  f.mount.querySelectorAll('input').find(input => input.type === 'date').value = chosen.day;
  f.mount.querySelectorAll('input').find(input => input.type === 'time').value = '18:30';
  f.mount.querySelector('textarea').value = '<b>plain note</b>';
  await f.mount.querySelector('form').events.submit[0]({ preventDefault() {} });
  assert.equal(f.records.length, 1);
  assert.equal(f.records[0].libraryEntryId, entry);
  assert.equal(f.records[0].note, '<b>plain note</b>');
  const [year, month, date] = chosen.day.split('-').map(Number);
  assert.equal(f.records[0].scheduledFor, new Date(year, month - 1, date, 18, 30).toISOString());
  assert.equal(f.mount.querySelectorAll('.reminder-row').length, 1);
  assert.equal(f.bells[0].querySelector('.reminders-badge').hidden, true);
  assert.ok(f.requests.some(([method, url]) => method === 'POST' && url === '/api/reminders'));
});

test('edit changes date/note, Done retains completion, and Delete requires inline confirmation', async () => {
  const f = setup([{ id: '1', libraryEntryId: entry, paperTitle: 'Study', scheduledFor: past(), note: '', completedAt: null }]);
  await f.settle();
  f.button('Edit').click(); await f.settle();
  assert.equal(f.mount.querySelector('.reminder-paper-trigger'), null);
  const chosen = localParts(new Date(Date.now() + 86400000));
  f.mount.querySelectorAll('input').find(input => input.type === 'date').value = chosen.day;
  f.mount.querySelectorAll('input').find(input => input.type === 'time').value = chosen.time;
  f.mount.querySelector('textarea').value = 'Edited';
  await f.mount.querySelector('form').events.submit[0]({ preventDefault() {} });
  assert.equal(f.records[0].note, 'Edited');
  assert.equal(f.bells[0].querySelector('.reminders-badge').hidden, true);
  f.button('Done').click(); await f.settle();
  assert.ok(f.records[0].completedAt);
  assert.equal(f.mount.querySelectorAll('.reminder-row').length, 0);
  const another = setup([{ id: '2', paperTitle: 'Other study', scheduledFor: future(), note: '', completedAt: null }]);
  await another.settle();
  another.button('Delete').click();
  assert.equal(another.records.length, 1);
  assert.match(another.mount.textContent, /Delete the reminder/);
  another.button('Cancel').click(); assert.equal(another.records.length, 1);
  another.button('Delete').click(); another.button('Delete reminder').click(); await another.settle();
  assert.equal(another.records.length, 0);
  assert.equal(another.mount.querySelectorAll('.reminder-row').length, 0);
});

test('local timer reclassifies due items without polling the server or requesting notification permission', async () => {
  const f = setup([{ id: '1', paperTitle: 'Study', scheduledFor: future(), note: '', completedAt: null }]);
  await f.settle();
  const reads = f.requests.length;
  f.records[0].scheduledFor = past();
  f.tick();
  assert.equal(f.requests.length, reads);
  assert.equal(f.bells[0].querySelector('.reminders-badge').textContent, '1');
  assert.doesNotMatch(source, /\bNotification\b|serviceWorker|localStorage/);
});

test('due count caps visually at 9+ while its accessible label retains the real count', async () => {
  const f = setup(Array.from({ length: 11 }, (_, index) => ({
    id: String(index), paperTitle: `Study ${index}`, scheduledFor: past(), note: '', completedAt: null
  })));
  await f.settle();
  for (const bell of f.bells) {
    assert.equal(bell.querySelector('.reminders-badge').textContent, '9+');
    assert.equal(bell.getAttribute('aria-label'), 'Reminders, 11 due');
  }
});

test('empty library blocks save, failed writes keep the form and show a safe error', async () => {
  const empty = setup([], { libraryEntries: [] }); await empty.settle();
  empty.button('+ Add reminder').click(); await empty.settle();
  assert.match(empty.mount.textContent, /need a paper in your library/);
  assert.equal(empty.button('Save reminder').disabled, true);
  const failed = setup([], { failWrites: true }); await failed.settle();
  failed.button('+ Add reminder').click(); await failed.settle();
  failed.mount.querySelector('.reminder-paper-trigger').click();
  failed.mount.querySelectorAll('[role="option"]')[0].click();
  const chosen = localParts(new Date(Date.now() + 86400000));
  failed.mount.querySelectorAll('input').find(input => input.type === 'date').value = chosen.day;
  failed.mount.querySelectorAll('input').find(input => input.type === 'time').value = chosen.time;
  const form = failed.mount.querySelector('form');
  await form.events.submit[0]({ preventDefault() {} });
  assert.equal(failed.mount.querySelector('form'), form);
  assert.match(failed.mount.textContent, /Could not save the reminder/);
  assert.equal(failed.records.length, 0);
});

test('picker filters title/author case-insensitively and supports Arrow, Enter, Escape', async () => {
  const f = setup([], { libraryEntries: [
    { id: entry, title: 'Neural Methods', author: 'Ada Researcher' },
    { id: '444444444444444444444444', title: 'Botanical Atlas', author: 'Grace Scientist' }
  ] });
  await f.settle(); f.button('+ Add reminder').click(); await f.settle();
  const trigger = f.mount.querySelector('.reminder-paper-trigger');
  trigger.click();
  const search = f.mount.querySelector('.reminder-paper-search');
  search.value = 'NEURAL'; search.events.input[0]();
  assert.equal(f.mount.querySelectorAll('[role="option"]').length, 1);
  assert.match(f.mount.querySelectorAll('[role="option"]')[0].textContent, /Ada Researcher/);
  search.events.keydown[0]({ key: 'ArrowDown', preventDefault() {} });
  assert.equal(f.active, f.mount.querySelectorAll('[role="option"]')[0]);
  f.active.events.keydown[0]({ key: 'Enter', preventDefault() {} });
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  assert.equal(f.mount.querySelector('.reminder-paper-selected').textContent, 'Neural Methods');
  trigger.click(); search.events.keydown[0]({ key: 'Escape', preventDefault() {} });
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  assert.equal(f.active, trigger);
});

test('edit keeps the original instant when local Date and Time are unchanged; past times remain blocked', async () => {
  const original = new Date(Date.now() + 86400000).toISOString();
  const f = setup([{ id: '1', libraryEntryId: entry, paperTitle: 'Study', scheduledFor: original, note: '', completedAt: null }]);
  await f.settle(); f.button('Edit').click(); await f.settle();
  const parts = localParts(original);
  assert.equal(f.mount.querySelectorAll('input').find(input => input.type === 'date').value, parts.day);
  assert.equal(f.mount.querySelectorAll('input').find(input => input.type === 'time').value, parts.time);
  await f.mount.querySelector('form').events.submit[0]({ preventDefault() {} });
  assert.equal(f.records[0].scheduledFor, original);
  f.button('Edit').click(); await f.settle();
  const old = localParts(new Date(Date.now() - 86400000));
  f.mount.querySelectorAll('input').find(input => input.type === 'date').value = old.day;
  f.mount.querySelectorAll('input').find(input => input.type === 'time').value = old.time;
  const writes = f.requests.filter(([method]) => method === 'PUT').length;
  await f.mount.querySelector('form').events.submit[0]({ preventDefault() {} });
  assert.equal(f.requests.filter(([method]) => method === 'PUT').length, writes);
  assert.match(f.mount.textContent, /Choose a future date and time/);
});

test('picker and Date/Time CSS constrain the dropdown across desktop and mobile', () => {
  const css = fs.readFileSync(path.join(__dirname, '../public/css/style.css'), 'utf8');
  assert.match(css, /\.reminder-paper-picker \{ position: relative/);
  assert.match(css, /\.reminder-paper-dropdown \{[\s\S]*position: absolute/);
  assert.match(css, /\.reminder-paper-options \{ max-height: 260px; overflow-y: auto/);
  assert.match(css, /\.reminder-paper-options \{ max-height: 220px; \}/);
  assert.match(css, /\.reminder-date-time \{ display: grid; grid-template-columns: repeat\(2/);
  assert.match(css, /@media \(max-width: 359px\)[\s\S]*\.reminder-date-time \{ grid-template-columns: 1fr/);
  assert.doesNotMatch(source, /datetime-local|node\('select'/);
});
