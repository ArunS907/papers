function extractYear(dateStr){
  if (!dateStr) return null;
  const match = String(dateStr).match(/(19|20)\d{2}/);
  return match ? parseInt(match[0], 10) : null;
}

const params = new URLSearchParams(window.location.search);
const categoryName = params.get('cat') || '';

let categoryPapers = [];
let categoryIconMap = {};
let searchTerm = "";
let filters = { author: "", year: "all", status: "all", tags: "" };
let sortOption = "date-desc";

const shelfContainer = document.getElementById("shelf-row-container");
const emptyStateEl = document.getElementById("empty-state");
const searchInput = document.getElementById("nav-search-input");
const searchClearBtn = document.getElementById("search-clear-btn");

document.getElementById("category-heading").textContent = categoryName || "Category";

const filtersToggleBtn = document.getElementById("filters-toggle-btn");
const filtersPanel = document.getElementById("filters-panel");
const sortToggleBtn = document.getElementById("sort-toggle-btn");
const sortPanel = document.getElementById("sort-panel");

const filtersCloseBtn = document.createElement("button");
filtersCloseBtn.type = "button";
filtersCloseBtn.className = "popover-close-btn";
filtersCloseBtn.setAttribute("aria-label", "Close filters");
filtersCloseBtn.textContent = "×";
filtersCloseBtn.addEventListener("click", () => {
  filtersPanel.hidden = true;
  filtersToggleBtn.setAttribute("aria-expanded", "false");
  filtersToggleBtn.focus();
});
filtersPanel.insertBefore(filtersCloseBtn, filtersPanel.firstChild);

function closeAllPopovers(){
  document.querySelectorAll(".popover-panel").forEach(p => { p.hidden = true; });
  filtersToggleBtn.setAttribute("aria-expanded", "false");
  sortToggleBtn.setAttribute("aria-expanded", "false");
}

function setupPopover(toggle, panel){
  toggle.addEventListener("click", (e) => {
    e.stopPropagation();
    const isOpen = !panel.hidden;
    closeAllPopovers();
    panel.hidden = isOpen;
    toggle.setAttribute("aria-expanded", String(!isOpen));
  });
}
setupPopover(filtersToggleBtn, filtersPanel);
setupPopover(sortToggleBtn, sortPanel);
document.getElementById('sort-close-btn').addEventListener('click', () => {
  closeAllPopovers();
  sortToggleBtn.focus();
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  const toggle = !filtersPanel.hidden ? filtersToggleBtn : !sortPanel.hidden ? sortToggleBtn : null;
  closeAllPopovers();
  if (toggle) toggle.focus();
});
document.addEventListener("click", (e) => {
  if (!e.target.closest(".popover-wrap")) closeAllPopovers();
});

const authorFilterInput = document.getElementById("author-filter");
const yearFilterSelect = document.getElementById("year-filter");
const statusFilterSelect = document.getElementById("status-filter");
const tagsFilterInput = document.getElementById("tags-filter");
const sortInputs = document.querySelectorAll('input[name="paper-sort"]');

authorFilterInput.addEventListener("input", () => {
  filters.author = authorFilterInput.value.trim().toLowerCase();
  render();
});
yearFilterSelect.addEventListener("change", () => {
  filters.year = yearFilterSelect.value;
  render();
});
statusFilterSelect.addEventListener("change", () => {
  filters.status = statusFilterSelect.value;
  render();
});
tagsFilterInput.addEventListener("input", () => {
  filters.tags = tagsFilterInput.value.trim().toLowerCase();
  render();
});
sortInputs.forEach(input => input.addEventListener("change", () => {
  if (!input.checked) return;
  sortOption = input.value;
  sortPanel.hidden = true;
  sortToggleBtn.setAttribute("aria-expanded", "false");
  render();
  sortToggleBtn.focus();
}));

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

function populateYearOptions(){
  const years = [...new Set(categoryPapers.map(p => extractYear(p.publicationDate)).filter(Boolean))]
    .sort((a, b) => b - a);
  yearFilterSelect.innerHTML = '<option value="all">All years</option>';
  years.forEach(y => {
    const opt = document.createElement("option");
    opt.value = y;
    opt.textContent = y;
    yearFilterSelect.appendChild(opt);
  });
}

function getFiltered(){
  return categoryPapers.filter(p => {
    const matchesSearch = !searchTerm ||
      p.title.toLowerCase().includes(searchTerm) ||
      p.author.toLowerCase().includes(searchTerm);
    const matchesAuthor = !filters.author || p.author.toLowerCase().includes(filters.author);
    const matchesYear = filters.year === "all" || extractYear(p.publicationDate) === parseInt(filters.year, 10);
    const matchesStatus = filters.status === "all" || p.readingStatus === filters.status;
    const matchesTags = !filters.tags || (p.tags || []).some(t => t.toLowerCase().includes(filters.tags));
    return matchesSearch && matchesAuthor && matchesYear && matchesStatus && matchesTags;
  });
}

function sortPapers(papers){
  const sorted = [...papers];
  switch (sortOption) {
    case "title-asc": sorted.sort((a, b) => a.title.localeCompare(b.title)); break;
    case "title-desc": sorted.sort((a, b) => b.title.localeCompare(a.title)); break;
    case "date-asc": sorted.sort((a, b) => new Date(a.dateAdded) - new Date(b.dateAdded)); break;
    case "pubyear-desc": sorted.sort((a, b) => (extractYear(b.publicationDate) || 0) - (extractYear(a.publicationDate) || 0)); break;
    case "pubyear-asc": sorted.sort((a, b) => (extractYear(a.publicationDate) || 0) - (extractYear(b.publicationDate) || 0)); break;
    case "date-desc":
    default: sorted.sort((a, b) => new Date(b.dateAdded) - new Date(a.dateAdded));
  }
  return sorted;
}

function updateToggleStates(){
  const filtersActive = filters.author !== "" || filters.tags !== "" ||
    filters.year !== "all" || filters.status !== "all";
  filtersToggleBtn.classList.toggle("active", filtersActive);

  const sortActive = sortOption !== "date-desc";
  sortToggleBtn.classList.toggle("active", sortActive);
}

function render(){
  updateToggleStates();
  const filtered = sortPapers(getFiltered());
  shelfContainer.innerHTML = "";

  if (filtered.length === 0){
    emptyStateEl.style.display = "block";
    return;
  }
  emptyStateEl.style.display = "none";
  filtered.forEach(p => shelfContainer.appendChild(renderPaperCard(p, categoryIconMap)));
}

async function loadPapers(){
  try {
    const res = await fetch('/api/papers');
    if (typeof handleUnauthorized === 'function' && handleUnauthorized(res)) return;
    if (!res.ok) throw new Error('Failed to load papers');
    const all = await res.json();
    categoryPapers = all.filter(p => p.category === categoryName);
    populateYearOptions();
    render();
  } catch (err) {
    console.error(err);
    emptyStateEl.querySelector(".lead").textContent = "Couldn't load this category.";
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
  categoryIconMap = await loadCategoryIconMap();
  await loadPapers();
}

init();
