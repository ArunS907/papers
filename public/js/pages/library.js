const SHELF_CAP = 4;
const LIBRARY_PAGE_SIZE = 24;

let allPapers = [];
let serverPaginated = false;
let serverFacets = null;
let currentPage = 1;
let totalPages = 1;
let totalMatchingPapers = 0;
let searchDebounceTimer = null;
let categoryIconMap = {};
let savedCategoryNames = [];
let categoryFilter = "all";
let searchTerm = "";
const academicSelection = { domain: 'all', field: 'all', subfield: 'all' };
let readingStatusFilter = 'all';
const paginationNav = document.getElementById('pagination-nav');
const paginationPrevBtn = document.getElementById('pagination-prev');
const paginationNextBtn = document.getElementById('pagination-next');
const paginationStatus = document.getElementById('pagination-status');
const academicToggle = document.getElementById('academic-filter-toggle');
const academicPanel = document.getElementById('academic-filters-panel');
const academicControls = Object.fromEntries(['domain', 'field', 'subfield'].map(level =>
  [level, document.getElementById(`academic-${level}`)]));

function facetOptionsFor(level) {
  if (!serverFacets) {
    const values = AcademicVisuals.options(allPapers, level, academicSelection);
    if (level === 'domain' && allPapers.some(p => !AcademicVisuals.classification(p))) {
      values.push({ id: 'unclassified', name: 'Unclassified' });
    }
    return values;
  }
  if (level === 'domain') {
    const values = [...(serverFacets.domains || [])];
    if (serverFacets.hasUnclassified) values.push({ id: 'unclassified', name: 'Unclassified' });
    return values;
  }
  if (level === 'field') {
    return (serverFacets.fields || []).filter(f =>
      academicSelection.domain === 'all' || f.domainId === academicSelection.domain
    );
  }
  return (serverFacets.subfields || []).filter(sf =>
    (academicSelection.domain === 'all' || sf.domainId === academicSelection.domain) &&
    (academicSelection.field === 'all' || sf.fieldId === academicSelection.field)
  );
}

function populateAcademicFilters() {
  for (const level of ['domain', 'field', 'subfield']) {
    const control = academicControls[level];
    const values = facetOptionsFor(level);
    if (!values.some(value => value.id === academicSelection[level])) academicSelection[level] = 'all';
    control.replaceChildren();
    const all = document.createElement('option');
    all.value = 'all';
    all.textContent = `All ${level}s`;
    control.appendChild(all);
    for (const value of values) {
      const option = document.createElement('option');
      option.value = value.id;
      option.textContent = value.name;
      control.appendChild(option);
    }
    control.value = academicSelection[level];
    control.disabled = values.length === 0;
  }
}
function closeAcademicFilters(restoreFocus = false) {
  academicPanel.hidden = true;
  academicToggle.setAttribute('aria-expanded', 'false');
  if (restoreFocus) academicToggle.focus();
}
academicToggle.addEventListener('click', () => {
  const opening = academicPanel.hidden;
  closeCategoryDropdown();
  academicPanel.hidden = !opening;
  academicToggle.setAttribute('aria-expanded', String(opening));
  if (opening) academicControls.domain.focus();
});
document.getElementById('academic-filter-close').addEventListener('click', () => closeAcademicFilters(true));
academicPanel.addEventListener('keydown', event => {
  if (event.key === 'Escape') closeAcademicFilters(true);
});
document.addEventListener('click', event => {
  if (!academicPanel.hidden && !event.target.closest('#academic-filter-wrap')) closeAcademicFilters();
});
for (const level of ['domain', 'field', 'subfield']) {
  academicControls[level].addEventListener('change', () => {
    academicSelection[level] = academicControls[level].value;
    if (level === 'domain') academicSelection.field = 'all';
    if (level !== 'subfield') academicSelection.subfield = 'all';
    populateAcademicFilters();
    if (serverPaginated) loadPapers(1);
    else render();
  });
}
document.getElementById('academic-status').addEventListener('change', event => {
  readingStatusFilter = event.target.value;
  if (serverPaginated) loadPapers(1);
  else render();
});
function resetLibraryFilters() {
  categoryFilter = 'all';
  searchTerm = '';
  searchInput.value = '';
  searchClearBtn.hidden = true;
  for (const level of ['domain', 'field', 'subfield']) academicSelection[level] = 'all';
  readingStatusFilter = 'all';
  document.getElementById('academic-status').value = 'all';
  if (urlParams.has('status')) {
    urlParams.delete('status');
    const query = urlParams.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash || ''}`);
  }
  setAllPapersActive(true);
  populateCategoryDropdown();
  populateAcademicFilters();
  if (serverPaginated) loadPapers(1);
  else render();
}
document.getElementById('reset-library-filters').addEventListener('click', resetLibraryFilters);

const allPapersBtn = document.getElementById("all-papers-btn");
const categoryToggleBtn = document.getElementById("category-toggle-btn");
const categoryDropdown = document.getElementById("category-dropdown");
const shelvesEl = document.getElementById("shelves");
const emptyStateEl = document.getElementById("empty-state");
const searchInput = document.getElementById("nav-search-input");
const searchClearBtn = document.getElementById("search-clear-btn");

const urlParams = new URLSearchParams(window.location.search);
const requestedStatus = urlParams.get('status');
if (['to-read', 'in-progress', 'completed', 'dnf', 'dropped'].includes(requestedStatus)) {
  readingStatusFilter = requestedStatus;
  document.getElementById('academic-status').value = requestedStatus;
}
if (urlParams.get("q")) {
  searchTerm = urlParams.get("q").toLowerCase();
  searchInput.value = urlParams.get("q");
}
searchClearBtn.hidden = searchInput.value.length === 0;

function allCategories(papers){
  const seen = [];
  papers.forEach(p => { if (!seen.includes(p.category)) seen.push(p.category); });
  return seen.sort();
}

function populateCategoryDropdown(){
  const facetCats = serverFacets && Array.isArray(serverFacets.categories) ? serverFacets.categories : [];
  const cats = [...new Set([...allCategories(allPapers), ...facetCats, ...savedCategoryNames])].sort();
  categoryDropdown.innerHTML = "";
  if (cats.length === 0) {
    const message = document.createElement('p');
    message.className = 'popover-note';
    message.textContent = 'No categories yet. Create a category to organize your papers.';
    const manageLink = document.createElement('a');
    manageLink.className = 'popover-item';
    manageLink.href = 'manage-categories.html';
    manageLink.textContent = 'Manage categories';
    categoryDropdown.append(message, manageLink);
    return;
  }
  const items = [];
  if (cats.length >= 6) {
    const search = document.createElement('input');
    search.type = 'search';
    search.className = 'form-control category-search';
    search.placeholder = 'Search categories…';
    search.setAttribute('aria-label', 'Search categories');
    const noMatches = document.createElement('p');
    noMatches.className = 'popover-note';
    noMatches.textContent = 'No matching categories.';
    noMatches.hidden = true;
    search.addEventListener('input', () => {
      const query = search.value.trim().toLowerCase();
      items.forEach(({ name, button }) => { button.hidden = !name.toLowerCase().includes(query); });
      noMatches.hidden = items.some(({ button }) => !button.hidden);
    });
    categoryDropdown.append(search, noMatches);
  }
  cats.forEach(cat => {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "popover-item" + (categoryFilter === cat ? " active" : "");
    const accent = colorFor(cat);
    const tiClass = tiClassForIconId(iconIdFor(cat, categoryIconMap));
    const icon = document.createElement("i");
    icon.className = `ti ${tiClass}`;
    icon.style.color = accent;
    icon.setAttribute("aria-hidden", "true");
    item.append(icon, cat);
    item.setAttribute('aria-pressed', String(categoryFilter === cat));
    items.push({ name: cat, button: item });
    item.addEventListener("click", () => {
      categoryFilter = cat;
      items.forEach(({ name, button }) => {
        button.classList.toggle('active', name === cat);
        button.setAttribute('aria-pressed', String(name === cat));
      });
      closeCategoryDropdown();
      setAllPapersActive(false);
      const selectedIcon = document.createElement("i");
      selectedIcon.className = `ti ${tiClass}`;
      selectedIcon.style.color = "currentColor";
      selectedIcon.setAttribute("aria-hidden", "true");
      categoryToggleBtn.replaceChildren(selectedIcon, ` ${cat} ▾`);
      if (serverPaginated) loadPapers(1);
      else render();
    });
    categoryDropdown.appendChild(item);
  });
}

function openCategoryDropdown(){
  closeAcademicFilters();
  categoryDropdown.hidden = false;
  categoryToggleBtn.setAttribute("aria-expanded", "true");
}
function closeCategoryDropdown(){
  categoryDropdown.hidden = true;
  categoryToggleBtn.setAttribute("aria-expanded", "false");
}
categoryToggleBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  categoryDropdown.hidden ? openCategoryDropdown() : closeCategoryDropdown();
});
document.addEventListener("click", (e) => {
  if (!categoryDropdown.hidden && !e.target.closest(".popover-wrap")) {
    closeCategoryDropdown();
  }
});
categoryDropdown.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    closeCategoryDropdown();
    categoryToggleBtn.focus();
  }
});

function setAllPapersActive(isActive){
  allPapersBtn.classList.toggle("active", isActive);
  categoryToggleBtn.classList.toggle("active", !isActive);
  if (isActive) categoryToggleBtn.textContent = "Category ▾";
}
allPapersBtn.addEventListener("click", () => {
  resetLibraryFilters();
});

searchInput.addEventListener("input", () => {
  searchTerm = searchInput.value.trim().toLowerCase();
  searchClearBtn.hidden = searchInput.value.length === 0;
  if (serverPaginated) {
    if (typeof clearTimeout === 'function') clearTimeout(searchDebounceTimer);
    if (typeof setTimeout === 'function') {
      searchDebounceTimer = setTimeout(() => loadPapers(1), 220);
    } else {
      loadPapers(1);
    }
  } else {
    render();
  }
});
searchClearBtn.addEventListener("click", () => {
  searchInput.value = "";
  searchTerm = "";
  searchClearBtn.hidden = true;
  if (serverPaginated) loadPapers(1);
  else render();
  searchInput.focus();
});

function getFilteredPapers(){
  if (serverPaginated) {
    // Trust the authoritative server-filtered page (covers title, author,
    // journal, tags, category, status, and academic taxonomy facets).
    return allPapers;
  }
  return allPapers.filter(p => {
    const matchesCategory = categoryFilter === "all" || p.category === categoryFilter;
    const matchesSearch = !searchTerm ||
      p.title.toLowerCase().includes(searchTerm) ||
      p.author.toLowerCase().includes(searchTerm);
    return matchesCategory && matchesSearch && AcademicVisuals.matches(p, academicSelection) &&
      (readingStatusFilter === 'all' || p.readingStatus === readingStatusFilter);
  });
}

function render(){
  const filtered = getFilteredPapers();
  const academicActive = Object.values(academicSelection).some(value => value !== 'all') || readingStatusFilter !== 'all';
  academicToggle.classList.toggle('active', academicActive);
  academicToggle.textContent = academicActive ? 'Academic filters (active)' : 'Academic filters';
  allPapersBtn.classList.toggle('active', !academicActive && categoryFilter === 'all' && !searchTerm);
  shelvesEl.innerHTML = "";
  let shown = 0;
  const updateCount = () => {
    const total = serverPaginated ? totalMatchingPapers : filtered.length;
    const summary = shown < total
      ? `${shown} of ${total} matching papers shown`
      : `${shown} ${shown === 1 ? 'paper' : 'papers'} shown`;
    document.getElementById('academic-filter-count').textContent = summary;
    // The mobile heading consumes this same summary, including capped shelves.
    shelvesEl.setAttribute('data-result-summary', summary);
    if (paginationNav) {
      const showNav = serverPaginated && totalPages > 1;
      paginationNav.hidden = !showNav;
      if (paginationPrevBtn) paginationPrevBtn.disabled = currentPage <= 1;
      if (paginationNextBtn) paginationNextBtn.disabled = currentPage >= totalPages;
      if (paginationStatus && showNav) {
        paginationStatus.textContent = `Page ${currentPage} of ${totalPages} (${totalMatchingPapers} papers)`;
      }
    }
  };

  if (filtered.length === 0){
    updateCount();
    emptyStateEl.style.display = "block";
    return;
  }
  emptyStateEl.style.display = "none";

  const isSearching = searchTerm.length > 0 || academicActive;
  const cats = categoryFilter === "all" ? allCategories(filtered) : [categoryFilter];

  cats.forEach(cat => {
    const items = filtered
      .filter(p => p.category === cat)
      .sort((a, b) => new Date(b.dateAdded) - new Date(a.dateAdded));
    if (items.length === 0) return;

    const shelf = document.createElement("section");
    shelf.className = "shelf";

    const head = document.createElement("div");
    head.className = "shelf-head";
    head.style.setProperty("--accent", colorFor(cat));

    const label = document.createElement("h3");
    label.className = "shelf-label";
    const count = document.createElement("span");
    count.className = "count";
    count.textContent = `(${items.length})`;
    label.append(`${cat} `, count);
    head.appendChild(label);

    if (!isSearching && !serverPaginated && items.length > SHELF_CAP) {
      const viewMore = document.createElement("a");
      viewMore.className = "view-more-link shelf-view-more";
      viewMore.href = `category.html?cat=${encodeURIComponent(cat)}`;
      viewMore.textContent = `View more →`;
      head.appendChild(viewMore);
    }
    shelf.appendChild(head);

    const row = document.createElement("div");
    row.className = "shelf-row";
    const visibleItems = (isSearching || serverPaginated) ? items : items.slice(0, SHELF_CAP);
    shown += visibleItems.length;
    visibleItems.forEach(p => row.appendChild(renderPaperCard(p, categoryIconMap)));
    shelf.appendChild(row);

    shelvesEl.appendChild(shelf);
  });
  updateCount();
}

function buildPapersUrl(page = 1) {
  const query = new URLSearchParams();
  query.set('page', String(page));
  query.set('limit', String(LIBRARY_PAGE_SIZE));
  if (categoryFilter !== 'all') query.set('category', categoryFilter);
  if (readingStatusFilter !== 'all') query.set('status', readingStatusFilter);
  if (searchTerm) query.set('q', searchTerm);
  if (academicSelection.domain !== 'all') query.set('domain', academicSelection.domain);
  if (academicSelection.field !== 'all') query.set('field', academicSelection.field);
  if (academicSelection.subfield !== 'all') query.set('subfield', academicSelection.subfield);
  return `/api/papers?${query.toString()}`;
}

if (paginationPrevBtn && typeof paginationPrevBtn.addEventListener === 'function') {
  paginationPrevBtn.addEventListener('click', () => {
    if (currentPage > 1) loadPapers(currentPage - 1);
  });
}
if (paginationNextBtn && typeof paginationNextBtn.addEventListener === 'function') {
  paginationNextBtn.addEventListener('click', () => {
    if (currentPage < totalPages) loadPapers(currentPage + 1);
  });
}

async function loadPapers(page = 1){
  try {
    const res = await fetch(buildPapersUrl(page));
    if (typeof handleUnauthorized === 'function' && handleUnauthorized(res)) return;
    if (!res.ok) throw new Error('Failed to load papers');
    const data = await res.json();
    if (Array.isArray(data)) {
      serverPaginated = false;
      serverFacets = null;
      allPapers = data;
      currentPage = 1;
      totalPages = 1;
      totalMatchingPapers = data.length;
    } else if (data && Array.isArray(data.items)) {
      serverPaginated = true;
      serverFacets = data.facets && typeof data.facets === 'object' ? data.facets : serverFacets;
      allPapers = data.items;
      currentPage = Number(data.page) || 1;
      totalPages = Math.max(1, Number(data.totalPages) || 1);
      totalMatchingPapers = Number(data.total) || data.items.length;
    } else {
      throw new Error('Unexpected papers response');
    }
    if (!serverPaginated || currentPage === 1) {
      await syncCategoriesFromPapers(allPapers, categoryIconMap);
    }
    populateCategoryDropdown();
    populateAcademicFilters();
    render();
  } catch (err) {
    console.error(err);
    emptyStateEl.querySelector(".lead").textContent = "Couldn't load your library.";
    emptyStateEl.querySelector(".sub").textContent = "Please refresh the page.";
    emptyStateEl.style.display = "block";
  }
}

async function loadUser() {
  const res = await fetch('/api/auth/me');
  const data = await res.json();
  if (!data.isAuthenticated) {
    window.location.href = 'index.html';
    return;
  }
  const userNameEl = document.getElementById('user-name');
  userNameEl.textContent = 'Welcome back, ';
  const nameStrong = document.createElement('strong');
  nameStrong.textContent = data.user.name;
  userNameEl.appendChild(nameStrong);

  const avatar = document.getElementById('user-avatar');
  if (data.user.profileImage) {
    avatar.src = data.user.profileImage;
    avatar.alt = data.user.name;
    avatar.hidden = false;
  }
}

document.getElementById('logout-btn').addEventListener('click', async () => {
  if (!await signOut()) return;
  window.location.href = 'index.html';
});

async function init(){
  await loadUser();
  try {
    const response = await fetch('/api/categories');
    if (response.ok) {
      const list = await response.json();
      savedCategoryNames = list.map(cat => cat.name);
      list.forEach(cat => { categoryIconMap[cat.name.toLowerCase()] = cat.icon; });
    }
  } catch (err) { console.error('Could not load categories:', err); }
  await loadPapers();
}

init();
