// Device-local query history and provider affordances for the existing OpenAlex form.
(() => {
  const form = document.getElementById('academic-search-form');
  const input = document.getElementById('academic-search-input');
  const clearInput = document.getElementById('mobile-search-clear-input');
  const clearRecent = document.getElementById('mobile-search-clear-recent');
  const recentList = document.getElementById('mobile-search-recent-list');
  const openAlex = document.getElementById('mobile-search-openalex');
  const storageKey = 'cognishelf.search.recentQueries.v1';

  function normalizeRecent(values) {
    if (!Array.isArray(values)) return [];
    const seen = new Set();
    const normalized = [];
    for (const value of values) {
      if (typeof value !== 'string') continue;
      const query = value.trim();
      const key = query.toLocaleLowerCase();
      if (!query || seen.has(key)) continue;
      seen.add(key);
      normalized.push(query);
      if (normalized.length === 5) break;
    }
    return normalized;
  }

  function readRecent() {
    try { return normalizeRecent(JSON.parse(localStorage.getItem(storageKey) || '[]')); }
    catch { return []; }
  }

  let recent = readRecent();
  function renderRecent() {
    recentList.replaceChildren();
    if (!recent.length) {
      const empty = document.createElement('p');
      empty.className = 'mobile-search-recent-empty';
      empty.textContent = 'No recent searches yet.';
      recentList.append(empty);
      return;
    }
    for (const query of recent) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'mobile-search-recent-row';
      const icon = document.createElement('i');
      icon.className = 'ti ti-history';
      icon.setAttribute('aria-hidden', 'true');
      const label = document.createElement('span');
      label.textContent = query;
      row.append(icon, label);
      row.addEventListener('click', () => {
        input.value = query;
        updateClearInput();
        form.requestSubmit();
      });
      recentList.append(row);
    }
  }

  function updateClearInput() { clearInput.hidden = !input.value; }
  input.addEventListener('input', updateClearInput);
  clearInput.addEventListener('click', () => {
    input.value = '';
    updateClearInput();
    input.focus();
  });
  openAlex.addEventListener('click', () => input.focus());

  form.addEventListener('submit', () => {
    const query = input.value.trim();
    if (!query) return;
    recent = normalizeRecent([query, ...recent]);
    try { localStorage.setItem(storageKey, JSON.stringify(recent)); } catch { /* Search still works without storage. */ }
    renderRecent();
  });
  clearRecent.addEventListener('click', () => {
    recent = [];
    try { localStorage.removeItem(storageKey); } catch { /* Keep the screen usable without storage. */ }
    renderRecent();
  });

  renderRecent();
  updateClearInput();
})();
