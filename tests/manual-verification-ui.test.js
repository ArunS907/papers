const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../public/js/pages/dashboard.js'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '../public/dashboard.html'), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));
const response = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body });
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const manual = { title: 'Manual title', author: 'Ada Lovelace, Alan Turing', publicationDate: '2024',
  category: 'Test', readingStatus: 'in-progress', doi: '10.1234/example', tags: ' tag, second ',
  url: 'https://example.com/manual', abstract: 'Manual abstract', notes: 'Private notes' };

test('creation form names the personal category independently of academic fields', () => {
  assert.match(html, /for="category-input">Personal category/);
  assert.ok(!html.includes('Category / field'));
});

test('OpenAlex review safely previews available taxonomy without another request or exposing handoff/IDs', () => {
  const f = fixture();
  const text = '<img src=x onerror=alert(1)>';
  f.context.result = { ...manual, classificationHandoff: 'private-handoff', academicClassification: {
    field: {id:'https://openalex.org/fields/13',name:text},
    subfield: {id:'https://openalex.org/subfields/1312',name:'Molecular Biology'},
    primaryTopic: {id:'https://openalex.org/T1',name:'Research topic'}
  } };
  f.run('openManualAddPrefilled(result)');
  const preview = f.get('academic-preview');
  assert.equal(preview.hidden,false);
  assert.equal(preview.children[1].children.length,6);
  assert.equal(preview.children[1].children[1].textContent,text);
  assert.equal(preview.children[1].children[1].children.length,0);
  assert.ok(!preview.textContent.includes('private-handoff'));
  assert.ok(!preview.textContent.includes('https://openalex.org'));
  assert.equal(f.calls.length,0);
  f.run('resetManualForm()');
  assert.equal(preview.hidden,true); assert.equal(preview.children.length,0);
});

test('review hides absent taxonomy and taxonomy lacking the result handoff', () => {
  const f=fixture();
  for(const result of [{...manual,classificationHandoff:'handoff'},
    {...manual,academicClassification:{field:{id:'https://openalex.org/fields/13',name:'Biology'}}}]) {
    f.context.result=result; f.run('openManualAddPrefilled(result)');
    assert.equal(f.get('academic-preview').hidden,true);
    assert.equal(f.get('academic-preview').children.length,0);
  }
});
const candidate = { title: 'Crossref title', authors: ['Crossref Author'], publicationDate: '2023',
  doi: '10.1234/example', url: 'https://example.com/crossref', abstract: 'Crossref abstract',
  journal: 'Journal', publisher: 'Publisher', source: 'crossref', citationCount: 9 };
const resolved = (status, metadata = candidate) => response(200, { metadata, comparison: { status,
  fields: { title: { status: 'conflict' }, authors: { status: 'conflict' }, publicationYear: { status: 'conflict' } } } });

function fixture({ verify = () => resolved('consistent'), create = body => response(201, { ...body, id: 'fixture' }) } = {}) {
  const nodes = new Map(), calls = [], alerts = [], timers = new Map();
  let focused, timerId = 0;
  class Element {
    constructor(tag = 'div') {
      this.tagName = tag; this.value = ''; this.disabled = false; this.hidden = false;
      this.children = []; this.events = {}; this.attributes = {}; this.style = { setProperty() {} }; this._text = '';
    }
    set textContent(value) { this._text = String(value); this.children = []; }
    get textContent() { return this._text + this.children.map(child => child.textContent).join(' '); }
    set innerHTML(value) { assert.equal(value, '', 'Only existing static clear operations are allowed'); this.replaceChildren(); }
    addEventListener(name, callback) { this.events[name] = callback; }
    querySelector() { return this.submit || (this.submit = new Element('button')); }
    appendChild(child) { this.children.push(child); return child; }
    replaceChildren(...children) { this.children = children; this._text = ''; }
    setAttribute(name, value) { this.attributes[name] = value; }
    removeAttribute(name) { delete this.attributes[name]; }
    focus() { focused = this; }
    reset() { for (const [id, node] of nodes) if (id.endsWith('-input')) node.value = ''; }
  }
  const get = id => {
    if (!nodes.has(id)) {
      assert.ok(html.includes(`id="${id}"`), `Real markup contains ${id}`);
      const node = new Element();
      node.hidden = id.endsWith('-modal') || id === 'manual-verification-conflict';
      nodes.set(id, node);
    }
    return nodes.get(id);
  };
  const context = vm.createContext({
    document: { getElementById: get, querySelectorAll: () => [], addEventListener() {}, createElement: tag => new Element(tag) },
    window: { location: {} }, console: { error() {} }, alert: message => alerts.push(message), AbortController,
    setTimeout: callback => { timers.set(++timerId, callback); return timerId; }, clearTimeout: id => timers.delete(id),
    renderIconPicker: () => ({ getSelected: () => 'star' }), renderPaperCard: () => new Element(),
    SEED_CATEGORIES: [{ name: 'Seed', icon: 'book' }], saveCategoryIcon: async () => true,
    fetch: async (url, options) => {
      if (url === '/api/auth/me') return new Promise(() => {}); // Never boot the live app or database.
      const body = JSON.parse(options.body);
      calls.push({ url, body, signal: options.signal });
      if (url === '/api/papers/verify-doi') return verify(body, options);
      assert.equal(url, '/api/papers');
      assert.equal(options.method, 'POST');
      return create(body);
    }
  });
  const run = code => vm.runInContext(code, context);
  context.csrfFetch = (...args) => context.fetch(...args);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/js/utils/academicVisuals.js'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/js/utils/profile.js'), 'utf8'), context);
  vm.runInContext(source, context);
  run('categoryIconMap.test = "bookmark"');
  const fields = { publicationDate: 'pubdate', readingStatus: 'status' };
  const fill = payload => { for (const [key, value] of Object.entries(payload)) get(`${fields[key] || key}-input`).value = value; };
  const click = id => get(id).events.click({});
  click('choose-manual');
  fill(manual);
  return { get, run, context, calls, alerts, fill, click, timers,
    submit: () => get('paper-form').events.submit({ preventDefault() {} }),
    edit: (key, value) => { fill({ [key]: value }); get('paper-form').events.input({}); },
    state: () => run('submissionState'), focused: () => focused,
    saves: () => calls.filter(call => call.url === '/api/papers'),
    checks: () => calls.filter(call => call.url.endsWith('/verify-doi')) };
}

for (const doi of ['', '   ']) test(`empty DOI ${JSON.stringify(doi)} skips checking and saves once`, async () => {
  const f = fixture(); f.fill({ doi }); await f.submit();
  assert.equal(f.checks().length, 0); assert.equal(f.saves().length, 1);
  assert.equal(f.get('manual-verification-notice').textContent, '');
});

test('consistent result trims DOI, uses existing author parser, preserves original academic and personal fields', async () => {
  const f = fixture(); f.fill({ doi: '  10.1234/example  ' }); await f.submit();
  assert.deepEqual(f.checks()[0].body, { doi: manual.doi, manualMetadata: {
    title: manual.title, authors: ['Ada Lovelace', 'Alan Turing'], publicationDate: manual.publicationDate } });
  assert.equal(f.checks().length, 1); assert.deepEqual(f.saves().map(call => call.body), [manual]);
  assert.equal(f.state(), 'idle'); assert.equal(f.timers.size, 0);
});

test('consistent result defers even blank-field enrichment', async () => {
  const f = fixture(); f.fill({ abstract: '', url: '' }); await f.submit();
  assert.equal(f.saves()[0].body.abstract, ''); assert.equal(f.saves()[0].body.url, '');
});

for (const [label, verify] of [
  ['insufficient', () => resolved('insufficient')],
  ...[404, 429, 503, 500].map(status => [String(status), () => response(status, { error: 'Service failure' })]),
  ['network', () => { throw new Error('offline'); }],
  ['invalid JSON', () => ({ ok: false, status: 502, json: async () => { throw new Error('HTML response'); } })],
  ['unexpected success', () => response(200, {})]
]) test(`${label} offers explicit DOI-free save without retrying verification`, async () => {
  const f = fixture({ verify }); await f.submit();
  assert.equal(f.saves().length, 0); assert.equal(f.state(), 'awaiting-conflict-choice');
  assert.equal(f.get('doi-input').value, manual.doi);
  await f.click('verification-keep');
  const { doi, ...withoutDoi } = manual;
  assert.deepEqual(f.saves().map(call => call.body), [withoutDoi]); assert.equal(f.checks().length, 1);
  assert.equal(f.get('manual-verification-notice').textContent, 'Paper saved without DOI.');
  assert.equal(f.get('manual-verification-conflict').hidden, true); assert.equal(f.alerts.length, 0);
});

test('verification timeout aborts and offers an explicit DOI-free save', async () => {
  const f = fixture({ verify: (body, options) => new Promise((resolve, reject) => {
    options.signal.addEventListener('abort', () => reject(new Error('timeout')));
  }) });
  const pending = f.submit(); [...f.timers.values()][0](); await pending;
  assert.equal(f.checks()[0].signal.aborted, true); assert.equal(f.saves().length, 0);
  assert.equal(f.state(), 'awaiting-conflict-choice'); await f.click('verification-keep');
  const { doi, ...withoutDoi } = manual; assert.deepEqual(f.saves().map(call => call.body), [withoutDoi]);
});

test('invalid DOI blocks creation, preserves fields, focuses inline error and permits correction', async () => {
  let invalid = true;
  const f = fixture({ verify: () => invalid ? response(400, { status: 'invalid_input', error: 'Invalid DOI' }) : resolved('consistent') });
  await f.submit(); assert.equal(f.saves().length, 0); assert.equal(f.state(), 'idle');
  assert.equal(f.get('manual-add-modal').hidden, false); assert.equal(f.get('title-input').value, manual.title);
  assert.equal(f.get('notes-input').value, manual.notes); assert.equal(f.focused(), f.get('doi-input'));
  assert.equal(f.get('doi-input').attributes['aria-invalid'], 'true');
  assert.match(f.get('manual-verification-status').textContent, /Correct or remove/);
  invalid = false; f.edit('doi', '10.1234/fixed'); await f.submit(); assert.equal(f.saves().length, 1);
});

test('401 with unreadable body blocks creation and redirects to sign-in', async () => {
  const f = fixture({ verify: () => ({ status: 401, json: () => { throw new Error('must not parse'); } }) });
  await f.submit(); assert.equal(f.saves().length, 0); assert.equal(f.context.window.location.href, '/');
});

test('CSRF rejection during verification blocks creation and restores the intact form', async () => {
  const f = fixture({ verify: () => response(403, { code: 'CSRF_INVALID', error: 'Invalid or missing CSRF token.' }) });
  await f.submit();
  assert.equal(f.saves().length, 0); assert.equal(f.state(), 'idle');
  assert.equal(f.get('title-input').value, manual.title);
  assert.equal(f.get('doi-input').value, manual.doi);
  assert.match(f.get('manual-verification-status').textContent, /Could not authorize/);
});

test('double submission is blocked during both verification and creation', async () => {
  const check = deferred(), save = deferred();
  const f = fixture({ verify: () => check.promise, create: () => save.promise });
  const first = f.submit(); await f.submit(); assert.equal(f.checks().length, 1);
  assert.equal(f.state(), 'verifying'); assert.equal(f.get('paper-form').submit.disabled, true);
  check.resolve(resolved('consistent'));
  for (let i = 0; i < 8; i++) await Promise.resolve();
  assert.equal(f.state(), 'saving'); await f.submit(); assert.equal(f.saves().length, 1);
  f.run('closeModal(manualAddModal)'); assert.equal(f.get('manual-add-modal').hidden, false);
  save.resolve(response(201, manual)); await first; assert.equal(f.state(), 'idle');
});

test('conflict presents safe text with column labels, relevant fields, and focus; no immediate save', async () => {
  const attack = '<img src=x onerror=alert(1)>', title = '<b>XSS test</b>';
  const f = fixture({ verify: () => resolved('conflict', { ...candidate, title: attack, authors: [attack], journal: attack }) });
  f.fill({ title }); await f.submit();
  assert.equal(f.state(), 'awaiting-conflict-choice'); assert.equal(f.saves().length, 0);
  assert.equal(f.focused(), f.get('manual-verification-conflict'));
  const container = f.get('verification-comparison');
  for (const text of ['Your entry', 'Crossref record', title, attack, 'Authors', 'Publication date / year', 'DOI', 'Journal']) assert.ok(container.textContent.includes(text));
  const tags = node => [node.tagName, ...node.children.flatMap(tags)];
  assert.ok(tags(container).every(tag => ['div', 'table', 'thead', 'tbody', 'tr', 'th', 'td'].includes(tag)));
});

test('comparison omits non-conflicting authors/year but retains identifying title and DOI', async () => {
  const f = fixture({ verify: () => response(200, { metadata: candidate, comparison: {
    status: 'conflict', fields: { title: { status: 'conflict' }, authors: { status: 'match' }, publicationYear: { status: 'match' } } } }) });
  await f.submit(); const text = f.get('verification-comparison').textContent;
  assert.ok(text.includes('Title')); assert.ok(text.includes('DOI'));
  assert.ok(!text.includes('Authors')); assert.ok(!text.includes('Publication date / year'));
});

test('Use Crossref merges only supported present academic fields and saves once despite repeated actions', async () => {
  const f = fixture({ verify: () => resolved('conflict') });
  f.fill({ doi: 'https://doi.org/10.1234/EXAMPLE' }); await f.submit();
  const first = f.click('verification-use'); await f.click('verification-use'); await f.click('verification-keep'); await first;
  assert.equal(f.checks().length, 1); assert.deepEqual(f.saves().map(call => call.body), [{ ...manual,
    title: candidate.title, author: candidate.authors.join(', '), publicationDate: candidate.publicationDate,
    doi: candidate.doi, journal: candidate.journal, url: candidate.url, abstract: candidate.abstract }]);
});

test('missing/blank Crossref fields never erase manual fields', async () => {
  const f = fixture({ verify: () => resolved('conflict', { title: '', authors: [], doi: null, publicationDate: '  ', url: undefined }) });
  await f.submit(); await f.click('verification-use'); assert.deepEqual(f.saves().map(call => call.body), [manual]);
});

test('Keep my details without DOI preserves every other value and saves once without checking again', async () => {
  const f = fixture({ verify: () => resolved('conflict') }); await f.submit();
  const first = f.click('verification-keep'); await f.click('verification-keep'); await f.click('verification-use'); await first;
  const { doi, ...withoutDoi } = manual;
  assert.equal(f.checks().length, 1); assert.deepEqual(f.saves().map(call => call.body), [withoutDoi]);
  assert.equal(Object.hasOwn(f.saves()[0].body, 'doi'), false);
  assert.equal(f.get('manual-verification-notice').textContent, 'Paper saved without the conflicting DOI.');
});

test('keep-without-DOI leaves the editable DOI intact through the choice and category handoff', async () => {
  const f = fixture({ verify: () => resolved('conflict') });
  f.fill({ category: 'New category' }); await f.submit();
  assert.equal(f.get('doi-input').value, manual.doi);
  assert.equal(f.run('pendingConflict.payload.doi'), manual.doi);
  await f.click('verification-keep');
  assert.equal(f.get('doi-input').value, manual.doi);
  assert.equal(f.saves().length, 0);
  const first = f.click('icon-use-btn'); await f.click('icon-skip-btn'); await first;
  assert.equal(f.checks().length, 1); assert.equal(f.saves().length, 1);
  assert.equal(Object.hasOwn(f.saves()[0].body, 'doi'), false);
  assert.equal(f.get('manual-verification-notice').textContent, 'Paper saved without the conflicting DOI.');
});

test('keep-without-DOI safely renders and preserves HTML-like manual values', async () => {
  const f = fixture({ verify: () => resolved('conflict') });
  const title = '<b>XSS test</b>', author = '<img src=x onerror=alert(1)>';
  f.fill({ title, author }); await f.submit();
  const comparison = f.get('verification-comparison');
  assert.ok(comparison.textContent.includes(title)); assert.ok(comparison.textContent.includes(author));
  const tags = node => [node.tagName, ...node.children.flatMap(tags)];
  assert.ok(!tags(comparison).some(tag => ['b', 'img', 'script'].includes(tag)));
  await f.click('verification-keep');
  const { doi, ...withoutDoi } = manual;
  assert.deepEqual(f.saves().map(call => call.body), [{ ...withoutDoi, title, author }]);
  assert.match(html, />Keep my details without DOI<\/button>/);
});

test('Go back preserves values, restores form focus, and new submit checks again', async () => {
  const f = fixture({ verify: () => resolved('conflict') }); await f.submit(); await f.click('verification-back');
  assert.equal(f.saves().length, 0); assert.equal(f.state(), 'idle');
  assert.equal(f.focused(), f.get('doi-input')); assert.equal(f.get('title-input').value, manual.title);
  assert.equal(f.get('doi-input').value, manual.doi);
  assert.equal(f.get('notes-input').value, manual.notes); await f.submit(); assert.equal(f.checks().length, 2);
});

for (const field of ['doi', 'title', 'author', 'publicationDate', 'notes']) test(`editing ${field} invalidates pending conflict and checks fresh payload`, async () => {
  const f = fixture({ verify: () => resolved('conflict') }); await f.submit(); f.edit(field, 'Changed value');
  await f.click('verification-keep'); assert.equal(f.saves().length, 0); assert.equal(f.state(), 'idle');
  await f.submit(); assert.equal(f.checks().length, 2); await f.click('verification-keep');
  if (field === 'doi') assert.equal(Object.hasOwn(f.saves()[0].body, 'doi'), false);
  else assert.equal(f.saves()[0].body[field], 'Changed value');
});

for (const action of ['close', 'reset', 'edit', 'openalex']) test(`${action} aborts/ignores stale verification even if fetch ignores abort`, async () => {
  const check = deferred(); const f = fixture({ verify: () => check.promise }); const pending = f.submit();
  if (action === 'close') f.run('closeModal(manualAddModal)');
  if (action === 'reset') f.click('choose-manual');
  if (action === 'edit') f.edit('title', 'New title');
  if (action === 'openalex') { f.context.result = { title: 'OpenAlex', doi: manual.doi }; f.run('openManualAddPrefilled(result)'); }
  assert.equal(f.checks()[0].signal.aborted, true); check.resolve(resolved('conflict')); await pending;
  assert.equal(f.saves().length, 0); assert.equal(f.get('manual-verification-conflict').hidden, true);
  assert.equal(f.state(), 'idle');
});

test('OpenAlex remains editable, skips verification, preserves payload/source behavior; switching back enables verification', async () => {
  const f = fixture({ verify: () => resolved('conflict') }); await f.submit();
  f.context.result = { ...manual, source: 'openalex' }; f.run('openManualAddPrefilled(result)');
  assert.equal(f.get('manual-verification-conflict').hidden, true);
  f.fill({ ...manual, title: 'Reviewed title' }); await f.submit();
  assert.equal(f.checks().length, 1); assert.deepEqual(f.saves()[0].body, { ...manual, title: 'Reviewed title' });
  for (const field of ['title', 'author', 'pubdate', 'doi', 'url', 'abstract']) assert.equal(f.get(`${field}-input`).disabled, false);
  f.click('choose-manual'); f.fill(manual); await f.submit(); assert.equal(f.checks().length, 2);
});

test('opening academic search clears pending manual conflict', async () => {
  const f = fixture({ verify: () => resolved('conflict') }); await f.submit(); f.click('choose-search');
  assert.equal(f.state(), 'idle'); assert.equal(f.get('manual-verification-conflict').hidden, true);
  await f.click('verification-use'); assert.equal(f.saves().length, 0);
});

test('late result from a closed session cannot overwrite a newer conflict choice', async () => {
  const old = deferred(); let checks = 0;
  const f = fixture({ verify: () => ++checks === 1 ? old.promise : resolved('conflict') });
  const first = f.submit(); f.run('closeModal(manualAddModal)'); f.click('choose-manual');
  f.fill({ ...manual, title: 'New session' }); await f.submit();
  old.resolve(resolved('consistent')); await first;
  assert.equal(f.state(), 'awaiting-conflict-choice'); assert.equal(f.saves().length, 0);
  await f.click('verification-keep'); assert.equal(f.saves()[0].body.title, 'New session');
});

test('closing during verification body parsing ignores its later rejection', async () => {
  const body = deferred();
  const f = fixture({ verify: () => ({ status: 200, ok: true, json: () => body.promise }) });
  const first = f.submit(); await Promise.resolve(); await Promise.resolve();
  f.run('closeModal(manualAddModal)'); body.reject(new Error('aborted body')); await first;
  assert.equal(f.saves().length, 0); assert.equal(f.state(), 'idle');
});

test('Crossref choice survives category selection without losing chosen or personal metadata', async () => {
  const f = fixture({ verify: () => resolved('conflict') }); f.fill({ category: 'New category' });
  await f.submit(); await f.click('verification-use'); await f.click('icon-use-btn');
  assert.equal(f.checks().length, 1); assert.equal(f.saves().length, 1);
  const saved = f.saves()[0].body;
  assert.equal(saved.title, candidate.title); assert.equal(saved.category, 'New category');
  for (const key of ['tags', 'notes', 'readingStatus']) assert.equal(saved[key], manual[key]);
});

for (const failure of ['http', 'network']) test(`recoverable ${failure} save failure returns intact form and allows retry`, async () => {
  let failed = true;
  const f = fixture({ create: body => {
    if (failed) { if (failure === 'network') throw new Error('offline'); return response(500, { error: 'Failed' }); }
    return response(201, body);
  } });
  await f.submit(); assert.equal(f.state(), 'idle'); assert.equal(f.get('paper-form').submit.disabled, false);
  assert.equal(f.get('title-input').value, manual.title); assert.equal(f.get('manual-add-modal').hidden, false);
  failed = false; await f.submit(); assert.equal(f.saves().length, 2); assert.equal(f.checks().length, 2);
});

test('new category icon buttons consume pending save before awaiting category persistence', async () => {
  const category = deferred(); const f = fixture(); f.context.saveCategoryIcon = () => category.promise;
  f.fill({ category: 'New category' }); await f.submit();
  assert.equal(f.get('icon-picker-modal').hidden, false); assert.equal(f.saves().length, 0);
  const first = f.click('icon-skip-btn'); await f.click('icon-use-btn'); await f.submit();
  category.resolve(true); await first; assert.equal(f.saves().length, 1); assert.equal(f.checks().length, 1);
});

test('seed category persistence is also guarded against duplicate submits', async () => {
  const category = deferred(); const f = fixture(); f.context.saveCategoryIcon = () => category.promise;
  f.fill({ category: 'Seed', doi: '' }); const first = f.submit(); await f.submit();
  assert.equal(f.state(), 'saving'); category.resolve(true); await first; assert.equal(f.saves().length, 1);
});

test('canceling category picker discards pending creation and resets next session', async () => {
  const f = fixture(); f.fill({ category: 'New category' }); await f.submit();
  f.run('closeModal(iconPickerModal)'); await f.click('icon-skip-btn'); assert.equal(f.saves().length, 0);
  f.click('choose-manual'); f.fill(manual); await f.submit(); assert.equal(f.saves().length, 1);
});

test('save failure after category selection returns to editable form without automatic retry', async () => {
  const f = fixture({ create: () => response(409, { error: 'Already in library' }) });
  f.fill({ category: 'New category' }); await f.submit(); await f.click('icon-use-btn');
  assert.equal(f.saves().length, 1); assert.equal(f.state(), 'idle');
  assert.equal(f.get('manual-add-modal').hidden, false); assert.equal(f.get('icon-picker-modal').hidden, true);
  assert.equal(f.get('title-input').value, manual.title);
});

test('conflict actions and status regions have keyboard/accessibility markup', () => {
  for (const id of ['verification-use', 'verification-keep', 'verification-back']) {
    assert.match(html, new RegExp(`<button type="button"[^>]*id="${id}"`));
  }
  assert.match(html, /id="manual-verification-conflict"[^>]*aria-labelledby="verification-conflict-title"[^>]*tabindex="-1"/);
  assert.match(html, /id="manual-verification-status"[^>]*role="status"[^>]*aria-live="polite"/);
});

for (const code of ['DOI_METADATA_CONFLICT', 'DOI_VERIFICATION_REQUIRED', 'DOI_VERIFICATION_UNAVAILABLE', 'RATE_LIMITED', 'SHARED_DOI_METADATA_CONFLICT']) {
  test(`creation ${code} offers safe explicit fallback, keeps DOI, and prevents duplicate saves`, async () => {
    const f = fixture({ create: value => value.doi ? response(code === 'RATE_LIMITED' ? 429 : 409,
      { code, error: '<b>Could not confirm</b>' }) : response(201, value) });
    await f.submit();
    assert.equal(f.saves().length, 1); assert.equal(f.state(), 'awaiting-conflict-choice');
    assert.equal(f.get('doi-input').value, manual.doi); assert.equal(f.get('verification-use').hidden, true);
    assert.equal(f.get('verification-keep').textContent, 'Save without DOI');
    assert.equal(f.get('manual-verification-status').textContent, '<b>Could not confirm</b>');
    assert.equal(f.get('manual-verification-status').children.length, 0);
    await f.click('verification-use'); assert.equal(f.saves().length, 1);
    const saving = f.click('verification-keep'); await f.click('verification-keep'); await f.submit(); await saving;
    const { doi, ...withoutDoi } = manual;
    assert.deepEqual(f.saves().map(call => call.body), [manual, withoutDoi]);
    assert.equal(f.checks().length, 1); assert.equal(f.get('manual-verification-notice').textContent, 'Paper saved without DOI.');
  });
}

test('creation fallback Go back keeps every field and does not submit again', async () => {
  const f = fixture({ create: () => response(422, { code: 'DOI_VERIFICATION_REQUIRED' }) });
  await f.submit(); await f.click('verification-back');
  assert.equal(f.saves().length, 1); assert.equal(f.state(), 'idle');
  for (const [key, value] of Object.entries(manual)) {
    const id = ({ publicationDate: 'pubdate', readingStatus: 'status' })[key] || key;
    assert.equal(f.get(id + '-input').value, value);
  }
});

test('editing invalidates fallback so an old payload cannot be saved', async () => {
  const f = fixture({ verify: () => resolved('insufficient') }); await f.submit();
  f.edit('title', 'Edited title'); await f.click('verification-keep');
  assert.equal(f.saves().length, 0); assert.equal(f.state(), 'idle');
});

test('creation fallback from icon picker returns to form and preserves chosen category', async () => {
  const f = fixture({ create: value => value.doi ? response(503, { code: 'DOI_VERIFICATION_UNAVAILABLE' }) : response(201, value) });
  f.fill({ category: 'New category' }); await f.submit(); await f.click('icon-use-btn');
  assert.equal(f.get('manual-add-modal').hidden, false); assert.equal(f.get('icon-picker-modal').hidden, true);
  assert.equal(f.state(), 'awaiting-conflict-choice'); await f.click('verification-keep');
  assert.equal(f.saves().length, 2); assert.equal(f.saves()[1].body.category, 'New category');
  assert.equal(Object.hasOwn(f.saves()[1].body, 'doi'), false);
});

for (const doi of ['', manual.doi]) test(`OpenAlex review DOI ${JSON.stringify(doi)} obeys creation fallback without extra verification`, async () => {
  const f = fixture({ create: value => value.doi ? response(409, { code: 'DOI_METADATA_CONFLICT' }) : response(201, value) });
  f.context.result = { ...manual, doi }; f.run('openManualAddPrefilled(result)');
  f.fill({ ...manual, doi }); await f.submit();
  assert.equal(f.checks().length, 0);
  if (doi) { assert.equal(f.state(), 'awaiting-conflict-choice'); await f.click('verification-keep'); }
  assert.equal(f.saves().length, doi ? 2 : 1);
  assert.ok(!f.saves().at(-1).body.doi);
});

test('late creation rejection cannot replace a newer form state', async () => {
  const saved = deferred(); const f = fixture({ create: () => saved.promise });
  const pending = f.submit();
  for (let i = 0; i < 8; i++) await Promise.resolve();
  f.run('resetManualForm()'); f.fill({ ...manual, title: 'New session' });
  saved.resolve(response(503, { code: 'DOI_VERIFICATION_UNAVAILABLE' })); await pending;
  assert.equal(f.state(), 'idle'); assert.equal(f.get('title-input').value, 'New session');
  assert.equal(f.get('manual-verification-conflict').hidden, true);
});

test('stale creation network failure cannot alert or reset a newer form', async () => {
  const saved = deferred(); const f = fixture({ create: () => saved.promise });
  const pending = f.submit(); for (let i = 0; i < 8; i++) await Promise.resolve();
  f.run('resetManualForm()'); f.fill({ ...manual, title: 'New session' });
  saved.reject(new Error('offline')); await pending;
  assert.equal(f.alerts.length, 0); assert.equal(f.get('title-input').value, 'New session');
});

test('OpenAlex review carries only the opaque handoff through personal edits and DOI-free fallback', async () => {
  const f = fixture({ create: value => value.doi ? response(409, {code:'DOI_METADATA_CONFLICT'}) : response(201,value) });
  f.context.result = {...manual,classificationHandoff:'opaque-test-handoff',academicClassification:{untrusted:true},source:'openalex',externalId:'W1'};
  f.run('openManualAddPrefilled(result)');
  f.fill(manual); f.edit('notes','Changed personal notes'); await f.submit();
  assert.equal(f.saves()[0].body.classificationHandoff,'opaque-test-handoff');
  await f.click('verification-back');
  assert.equal(f.run('classificationHandoff'),'opaque-test-handoff');
  await f.submit(); await f.click('verification-keep');
  const saved=f.saves().at(-1).body;
  assert.equal(saved.classificationHandoff,'opaque-test-handoff');
  assert.equal(saved.notes,'Changed personal notes'); assert.equal(saved.doi,undefined);
  for (const key of ['academicClassification','source','externalId']) assert.equal(Object.hasOwn(saved,key),false);
  assert.equal(f.checks().length,0); assert.equal(f.run('classificationHandoff'),null);
  assert.ok(!f.get('manual-add-eyebrow').textContent.includes('opaque-test-handoff'));
});

for (const reset of ['closeModal(manualAddModal)','resetManualForm()', 'form.events.reset()',
  'chooseManual.events.click({})', 'chooseSearch.events.click({})']) {
  test(`review handoff cannot survive abandoning/resetting the form: ${reset}`, async () => {
    const f=fixture(); f.context.result={...manual,classificationHandoff:'previous-handoff'};
    f.run('openManualAddPrefilled(result)'); f.run(reset);
    assert.equal(f.run('classificationHandoff'),null);
    f.click('choose-manual'); f.fill({...manual,doi:''}); await f.submit();
    assert.equal(f.saves()[0].body.classificationHandoff,undefined);
  });
}

test('a later OpenAlex result without a handoff and a canceled icon picker cannot inherit the previous one', async () => {
  const f=fixture(); f.context.result={...manual,classificationHandoff:'previous-handoff'};
  f.run('openManualAddPrefilled(result)');
  f.context.result={...manual}; f.run('openManualAddPrefilled(result)');
  assert.equal(f.run('classificationHandoff'),null);
  f.context.result={...manual,classificationHandoff:'next-handoff'}; f.run('openManualAddPrefilled(result)');
  f.fill({...manual,category:'New category'}); await f.submit();
  assert.equal(f.run('pendingPayload.classificationHandoff'),'next-handoff');
  f.run('closeModal(iconPickerModal)');
  assert.equal(f.run('classificationHandoff'),null); assert.equal(f.run('pendingPayload'),null);
});
