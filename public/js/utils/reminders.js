// One server-backed Reminders view for the desktop and mobile dashboard bells.
(() => {
  const dialog = document.getElementById('mobile-reminders');
  const mount = dialog?.querySelector('.reminders-content');
  if (!mount) return;
  const bells = [...document.querySelectorAll('.mobile-home-bell, .desktop-reminders-bell')];
  let reminders = [];
  let busy = false;
  let view = 'list';
  let showCompleted = false;
  let loadVersion = 0;
  let dueSignature = '';

  function node(tag, className, value) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (value !== undefined) element.textContent = value;
    return element;
  }

  function due(reminder) { return !reminder.completedAt && new Date(reminder.scheduledFor).getTime() <= Date.now(); }
  function badge() {
    const dueItems = reminders.filter(due);
    const count = dueItems.length;
    dueSignature = dueItems.map(item => item.id).join('|');
    for (const bell of bells) {
      const value = bell.querySelector('.reminders-badge');
      value.hidden = !count;
      value.textContent = count > 9 ? '9+' : String(count);
      bell.setAttribute('aria-label', count ? `Reminders, ${count} due` : 'Reminders');
    }
  }

  function dateText(value) { return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)); }
  function localFields(value) {
    const d = new Date(value);
    const pad = n => String(n).padStart(2, '0');
    return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
      time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
  }

  function localInstant(day, clock) {
    if (!/^\d{4}-\d\d-\d\d$/.test(day) || !/^\d\d:\d\d$/.test(clock)) return null;
    const [year, month, date] = day.split('-').map(Number);
    const [hour, minute] = clock.split(':').map(Number);
    const instant = new Date(year, month - 1, date, hour, minute);
    if (instant.getFullYear() !== year || instant.getMonth() !== month - 1 || instant.getDate() !== date ||
        instant.getHours() !== hour || instant.getMinutes() !== minute) return null;
    return instant;
  }

  function paperPicker(entries) {
    const root = node('div', 'reminder-paper-picker');
    const trigger = node('button', 'reminder-paper-trigger');
    trigger.type = 'button';
    trigger.setAttribute('role', 'combobox');
    trigger.setAttribute('aria-label', 'Paper');
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-controls', 'reminder-paper-options');
    const selectedName = node('span', 'reminder-paper-selected', 'Search or choose a paper...');
    const chevron = node('i', 'ti ti-chevron-down');
    chevron.setAttribute('aria-hidden', 'true');
    trigger.append(selectedName, chevron);
    const dropdown = node('div', 'reminder-paper-dropdown');
    dropdown.hidden = true;
    const search = node('input', 'form-control reminder-paper-search');
    search.type = 'search'; search.placeholder = 'Search papers...';
    search.setAttribute('aria-label', 'Search papers in your library');
    search.autocomplete = 'off';
    const list = node('div', 'reminder-paper-options');
    list.id = 'reminder-paper-options';
    list.setAttribute('role', 'listbox');
    dropdown.append(search, list);
    root.append(trigger, dropdown);
    let selected = null;

    function close(restoreFocus = true) {
      dropdown.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
      if (restoreFocus) trigger.focus();
    }
    function choose(entry) {
      selected = entry;
      selectedName.textContent = entry.title;
      trigger.title = entry.title;
      close();
    }
    function options() { return [...list.querySelectorAll('[role="option"]')]; }
    function renderOptions() {
      list.replaceChildren();
      const query = search.value.trim().toLocaleLowerCase();
      const matches = entries.filter(entry => `${entry.title} ${entry.author || ''}`.toLocaleLowerCase().includes(query));
      if (!matches.length) { list.append(node('p', 'reminder-paper-no-results', 'No matching papers.')); return; }
      for (const entry of matches) {
        const option = node('button', 'reminder-paper-option');
        option.type = 'button';
        option.setAttribute('role', 'option');
        option.setAttribute('aria-selected', String(selected?.id === entry.id));
        option.append(node('span', 'reminder-paper-option-title', entry.title));
        if (entry.author) option.append(node('small', 'reminder-paper-option-author', entry.author));
        option.addEventListener('click', () => choose(entry));
        option.addEventListener('keydown', event => {
          const rows = options(), index = rows.indexOf(option);
          if (event.key === 'Escape') { event.preventDefault(); close(); }
          else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault(); rows[(index + (event.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length]?.focus();
          } else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(entry); }
        });
        list.append(option);
      }
    }
    function open() {
      if (trigger.disabled) return;
      search.value = '';
      renderOptions();
      dropdown.hidden = false;
      trigger.setAttribute('aria-expanded', 'true');
      search.focus();
      dropdown.scrollIntoView?.({ block: 'nearest' });
    }
    trigger.addEventListener('click', () => dropdown.hidden ? open() : close());
    trigger.addEventListener('keydown', event => {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
        event.preventDefault(); open();
        if (event.key === 'ArrowUp') options().at(-1)?.focus();
      } else if (event.key === 'Escape' && !dropdown.hidden) { event.preventDefault(); close(); }
    });
    search.addEventListener('input', renderOptions);
    search.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); close(); }
      else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault(); (event.key === 'ArrowDown' ? options()[0] : options().at(-1))?.focus();
      } else if (event.key === 'Enter') { event.preventDefault(); options()[0]?.click(); }
    });
    root.addEventListener('focusout', event => {
      if (!root.contains(event.relatedTarget)) close(false);
    });
    trigger.disabled = !entries.length;
    return { root, trigger, selected: () => selected };
  }

  async function request(url, options) {
    const response = options ? await csrfFetch(url, options) : await fetch(url, { cache: 'no-store' });
    if (!response.ok) throw new Error('request');
    return response.json();
  }

  function message(text) {
    mount.replaceChildren(node('p', 'reminders-message', text));
  }

  function action(label, handler, className = '') {
    const button = node('button', className, label);
    button.type = 'button';
    button.addEventListener('click', handler);
    return button;
  }

  function render() {
    view = 'list';
    mount.replaceChildren();
    const toolbar = node('div', 'reminders-toolbar');
    const add = action('+ Add reminder', () => showForm(), 'btn-brass reminders-add');
    const historyBtn = action(showCompleted ? 'Hide completed' : 'Show completed', () => {
      showCompleted = !showCompleted;
      load();
    }, 'btn-ghost reminders-history-toggle');
    toolbar.append(add, historyBtn);
    mount.append(toolbar);
    if (!reminders.length) {
      mount.append(node('p', 'mobile-reminders-heading', showCompleted ? 'No reminders found.' : 'No reminders yet.'),
        node('p', 'reminders-help', 'Add a reminder for a paper you want to return to.'));
      return;
    }
    const list = node('div', 'reminders-list');
    for (const reminder of [...reminders].sort((a, b) => new Date(a.scheduledFor) - new Date(b.scheduledFor))) {
      const row = node('article', 'reminder-row');
      const isCompleted = Boolean(reminder.completedAt);
      const stateText = isCompleted ? 'Completed' : due(reminder) ? 'Overdue' : 'Upcoming';
      const stateClass = isCompleted ? 'reminder-completed' : due(reminder) ? 'reminder-overdue' : 'reminder-upcoming';
      const state = node('span', `reminder-state ${stateClass}`, stateText);
      const title = node('h3', 'reminder-paper-title');
      if (reminder.libraryEntryId) {
        const link = node('a', 'reminder-paper-link', reminder.paperTitle);
        link.href = `paper-details.html?id=${encodeURIComponent(reminder.libraryEntryId)}`;
        title.append(link);
      } else {
        title.textContent = reminder.paperTitle;
      }
      const time = node('p', 'reminder-time', dateText(reminder.scheduledFor));
      row.append(state, title, time);
      if (reminder.note) row.append(node('p', 'reminder-note', reminder.note));
      const actions = node('div', 'reminder-actions');
      if (isCompleted) {
        actions.append(action('Undo', () => reopen(reminder)), action('Delete', () => confirmDelete(reminder)));
      } else {
        actions.append(action('Edit', () => showForm(reminder)), action('Done', () => complete(reminder)),
          action('Delete', () => confirmDelete(reminder)));
      }
      row.append(actions);
      list.append(row);
    }
    mount.append(list);
  }

  async function load() {
    const version = ++loadVersion;
    view = 'list';
    if (dialog.open) message('Loading reminders…');
    try {
      const url = showCompleted ? '/api/reminders?includeCompleted=true' : '/api/reminders';
      const data = await request(url);
      if (version !== loadVersion) return;
      reminders = Array.isArray(data.reminders) ? data.reminders : [];
      badge();
      if (dialog.open && view === 'list') render();
    } catch {
      if (version === loadVersion && dialog.open && view === 'list') message('Could not load reminders. Please close and try again.');
    }
  }

  async function showForm(existing = null) {
    if (busy) return;
    view = 'form';
    const version = loadVersion;
    message(existing ? 'Loading reminder…' : 'Loading your library…');
    const form = node('form', 'reminder-form');
    const heading = node('h3', '', existing ? 'Edit reminder' : 'Add reminder');
    const paperField = node('div', 'reminder-paper-field');
    paperField.append(node('span', 'reminder-field-label', 'Paper'));
    let picker;
    if (existing) paperField.append(node('p', 'reminder-readonly-paper', existing.paperTitle));
    else {
      try {
        const entries = await request('/api/papers');
        if (version !== loadVersion || view !== 'form') return;
        picker = paperPicker(entries);
        paperField.append(picker.root);
        if (!entries.length) {
          form.append(node('p', 'reminders-help', 'You need a paper in your library before creating a reminder.'));
        }
      } catch { if (view === 'form') message('Could not load your library. Please close and try again.'); return; }
    }
    const dateTime = node('div', 'reminder-date-time');
    const dateLabel = node('label', '', 'Date');
    const date = node('input', 'form-control'); date.type = 'date'; date.required = true;
    dateLabel.append(date);
    const timeLabel = node('label', '', 'Time');
    const time = node('input', 'form-control'); time.type = 'time'; time.required = true;
    timeLabel.append(time);
    dateTime.append(dateLabel, timeLabel);
    const originalLocal = existing ? localFields(existing.scheduledFor) : null;
    if (existing) { date.value = originalLocal.date; time.value = originalLocal.time; }
    const snoozeRow = node('div', 'reminder-snooze-row');
    if (existing) {
      const applySnooze = (days) => {
        const next = new Date(Date.now() + days * 86400000);
        const fields = localFields(next.toISOString());
        date.value = fields.date;
        time.value = fields.time;
      };
      snoozeRow.append(action('+1 day', () => applySnooze(1), 'btn-ghost'), action('+1 week', () => applySnooze(7), 'btn-ghost'));
    }
    const noteLabel = node('label', '', 'Note (optional)');
    const note = node('textarea', 'form-control');
    note.maxLength = 240; note.rows = 3; note.value = existing?.note || '';
    noteLabel.append(note);
    const status = node('p', 'reminders-form-status');
    status.setAttribute('role', 'status');
    const controls = node('div', 'reminder-form-actions');
    const cancel = action('Cancel', render, 'btn-ghost');
    const save = node('button', 'btn-brass', 'Save reminder');
    save.type = 'submit'; save.disabled = !existing && picker.trigger.disabled;
    controls.append(cancel, save);
    form.append(heading, paperField, dateTime, ...(existing ? [snoozeRow] : []), noteLabel, status, controls);
    mount.replaceChildren(form);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (busy) return;
      const chosenPaper = existing || picker.selected();
      if (!chosenPaper) { status.textContent = 'Choose a paper from your library.'; return; }
      const unchangedSchedule = existing && date.value === originalLocal.date && time.value === originalLocal.time;
      const instant = unchangedSchedule
        ? new Date(existing.scheduledFor) : localInstant(date.value, time.value);
      if (!instant || (!unchangedSchedule && instant.getTime() <= Date.now())) {
        status.textContent = 'Choose a future date and time.'; return;
      }
      busy = true; save.disabled = true; cancel.disabled = true; save.textContent = 'Saving…';
      const payload = { scheduledFor: instant.toISOString(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || '', note: note.value };
      if (!existing) payload.libraryEntryId = chosenPaper.id;
      try {
        const data = await request(existing ? `/api/reminders/${existing.id}` : '/api/reminders', {
          method: existing ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
        });
        reminders = existing ? reminders.map(item => item.id === existing.id ? data.reminder : item) : [...reminders, data.reminder];
        badge(); render();
      } catch {
        status.textContent = 'Could not save the reminder. Please try again.';
      } finally { busy = false; save.disabled = false; cancel.disabled = false; save.textContent = 'Save reminder'; }
    });
  }

  async function complete(reminder) {
    if (busy) return;
    busy = true; message('Updating reminder…');
    try {
      const data = await request(`/api/reminders/${reminder.id}/complete`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      reminders = showCompleted
        ? reminders.map(item => item.id === reminder.id ? { ...item, completedAt: data.completedAt || new Date().toISOString() } : item)
        : reminders.filter(item => item.id !== reminder.id);
      badge(); render();
    } catch { render(); mount.prepend(node('p', 'reminders-error', 'Could not complete the reminder. Please try again.')); }
    finally { busy = false; }
  }

  async function reopen(reminder) {
    if (busy) return;
    busy = true; message('Restoring reminder…');
    try {
      const data = await request(`/api/reminders/${reminder.id}/reopen`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      reminders = reminders.map(item => item.id === reminder.id ? data.reminder : item);
      badge(); render();
    } catch { render(); mount.prepend(node('p', 'reminders-error', 'Could not restore the reminder. Please try again.')); }
    finally { busy = false; }
  }

  function confirmDelete(reminder) {
    view = 'confirm';
    mount.replaceChildren(node('p', 'reminders-confirm', `Delete the reminder for ${reminder.paperTitle}?`));
    const controls = node('div', 'reminder-form-actions');
    controls.append(action('Cancel', render, 'btn-ghost'), action('Delete reminder', async () => {
      if (busy) return;
      busy = true; message('Deleting reminder…');
      try {
        await request(`/api/reminders/${reminder.id}`, { method: 'DELETE' });
        reminders = reminders.filter(item => item.id !== reminder.id); badge(); render();
      } catch { render(); mount.prepend(node('p', 'reminders-error', 'Could not delete the reminder. Please try again.')); }
      finally { busy = false; }
    }, 'btn-brass'));
    mount.append(controls);
  }

  dialog.onOpen = load;
  load();
  setInterval(() => {
    if (reminders.filter(due).map(item => item.id).join('|') === dueSignature) return;
    badge();
    if (dialog.open && view === 'list') render();
  }, 60000);
})();
