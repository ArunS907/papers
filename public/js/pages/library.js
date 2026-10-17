const SHELF_CAP = 4;

let allPapers = [];
let categoryIconMap = {};
let savedCategoryNames = [];
let categoryFilter = "all";
let searchTerm = "";
const academicSelection = { domain: 'all', field: 'all', subfield: 'all' };
let readingStatusFilter = 'all';
const academicToggle = document.getElementById('academic-filter-toggle');
const academicPanel = document.getElementById('academic-filters-panel');
const academicControls = Object.fromEntries(['domain', 'field', 'subfield'].map(level =>
  [level, document.getElementById(`academic-${level}`)]));

function populateAcademicFilters() {
  for (const level of ['domain', 'field', 'subfield']) {
    const control = academicControls[level];
    const values = AcademicVisuals.options(allPapers, level, academicSelection);
    if (level === 'domain' && allPapers.some(p => !AcademicVisuals.classification(p))) {
      values.push({ id: 'unclassified', name: 'Unclassified' });
    }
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
    render();
  });
}
document.getElementById('academic-status').addEventListener('change', event => {
  readingStatusFilter = event.target.value;
  render();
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
  render();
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
if (['to-read', 'in-progress', 'completed'].includes(requestedStatus)) {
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
  const cats = [...new Set([...allCategories(allPapers), ...savedCategoryNames])].sort();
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
      render();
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
  render();
});
searchClearBtn.addEventListener("click", () => {
  searchInput.value = "";
  searchTerm = "";
  searchClearBtn.hidden = true;
  render();
  searchInput.focus();
});

function getFilteredPapers(){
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
    const summary = shown < filtered.length
      ? `${shown} of ${filtered.length} matching papers shown`
      : `${shown} ${shown === 1 ? 'paper' : 'papers'} shown`;
    document.getElementById('academic-filter-count').textContent = summary;
    // The mobile heading consumes this same summary, including capped shelves.
    shelvesEl.setAttribute('data-result-summary', summary);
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

    if (!isSearching && items.length > SHELF_CAP) {
      const viewMore = document.createElement("a");
      viewMore.className = "view-more-link shelf-view-more";
      viewMore.href = `category.html?cat=${encodeURIComponent(cat)}`;
      viewMore.textContent = `View more →`;
      head.appendChild(viewMore);
    }
    shelf.appendChild(head);

    const row = document.createElement("div");
    row.className = "shelf-row";
    const visibleItems = isSearching ? items : items.slice(0, SHELF_CAP);
    shown += visibleItems.length;
    visibleItems.forEach(p => row.appendChild(renderPaperCard(p, categoryIconMap)));
    shelf.appendChild(row);

    shelvesEl.appendChild(shelf);
  });
  updateCount();
}

async function loadPapers(){
  try {
    const res = await fetch('/api/papers');
    if (!res.ok) throw new Error('Failed to load papers');
    allPapers = await res.json();
    await syncCategoriesFromPapers(allPapers, categoryIconMap);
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
