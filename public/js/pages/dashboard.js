let papers = [];
let categoryIconMap = {};
let pendingPayload = null;

const readingList = document.getElementById("reading-list");
const readingEmpty = document.getElementById("reading-empty");
const recentList = document.getElementById("recent-list");
const recentEmpty = document.getElementById("recent-empty");

const fabAdd = document.getElementById("fab-add");
const addChoiceModal = document.getElementById("add-choice-modal");
const manualAddModal = document.getElementById("manual-add-modal");
const manualAddEyebrow = document.getElementById("manual-add-eyebrow");
const iconPickerModal = document.getElementById("icon-picker-modal");
const iconPickerTitle = document.getElementById("icon-picker-title");
const iconPickerGrid = document.getElementById("icon-picker-grid");
const iconSkipBtn = document.getElementById("icon-skip-btn");
const iconUseBtn = document.getElementById("icon-use-btn");
const chooseManual = document.getElementById("choose-manual");
const chooseSearch = document.getElementById("choose-search");

const academicSearchModal = document.getElementById("academic-search-modal");
const academicSearchForm = document.getElementById("academic-search-form");
const academicSearchInput = document.getElementById("academic-search-input");
const academicSearchStatus = document.getElementById("academic-search-status");
const academicSearchResults = document.getElementById("academic-search-results");

const form = document.getElementById("paper-form");
const titleInput = document.getElementById("title-input");
const authorInput = document.getElementById("author-input");
const pubdateInput = document.getElementById("pubdate-input");
const categoryInput = document.getElementById("category-input");
const categoryOptionsList = document.getElementById("category-options");
const statusInput = document.getElementById("status-input");
const doiInput = document.getElementById("doi-input");
const tagsInput = document.getElementById("tags-input");
const urlInput = document.getElementById("url-input");
const abstractInput = document.getElementById("abstract-input");
const notesInput = document.getElementById("notes-input");
const submitBtn = form.querySelector('button[type="submit"]');

const navSearchInput = document.getElementById("nav-search-input");
const searchClearBtn = document.getElementById("search-clear-btn");
navSearchInput.addEventListener("input", () => {
  searchClearBtn.hidden = navSearchInput.value.length === 0;
});
navSearchInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && navSearchInput.value.trim()) {
    window.location.href = `library.html?q=${encodeURIComponent(navSearchInput.value.trim())}`;
  }
});
searchClearBtn.addEventListener("click", () => {
  navSearchInput.value = "";
  searchClearBtn.hidden = true;
  navSearchInput.focus();
});

function openModal(modalEl){
  modalEl.hidden = false;
  const firstField = modalEl.querySelector("input, button.btn-brass");
  if (firstField) firstField.focus();
}
function closeModal(modalEl){
  modalEl.hidden = true;
}
document.querySelectorAll("[data-close-modal]").forEach(btn => {
  btn.addEventListener("click", (e) => closeModal(e.target.closest(".modal-backdrop")));
});
[addChoiceModal, manualAddModal, iconPickerModal, academicSearchModal].forEach(modal => {
  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeModal(modal);
  });
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeModal(addChoiceModal);
    closeModal(manualAddModal);
    closeModal(iconPickerModal);
    closeModal(academicSearchModal);
  }
});

fabAdd.addEventListener("click", () => openModal(addChoiceModal));
chooseManual.addEventListener("click", () => {
  closeModal(addChoiceModal);
  resetManualForm();
  manualAddEyebrow.textContent = "Accession slip";
  openModal(manualAddModal);
});
chooseSearch.addEventListener("click", () => {
  closeModal(addChoiceModal);
  academicSearchResults.innerHTML = "";
  academicSearchStatus.textContent = "";
  academicSearchStatus.className = "search-status-note";
  academicSearchInput.value = "";
  openModal(academicSearchModal);
});

function resetManualForm(){
  form.reset();
}

// ---- Academic search ----
academicSearchForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const q = academicSearchInput.value.trim();
  if (!q) return;

  academicSearchResults.innerHTML = "";
  academicSearchStatus.className = "search-status-note";
  academicSearchStatus.textContent = "Searching OpenAlex…";

  try {
    const res = await fetch(`/api/papers/search?q=${encodeURIComponent(q)}`);
    const data = await res.json();

    if (!res.ok) {
      academicSearchStatus.className = "search-status-note error";
      academicSearchStatus.textContent = data.error || "We couldn't retrieve academic results right now.";
      return;
    }

    if (data.length === 0) {
      academicSearchStatus.className = "search-status-note";
      academicSearchStatus.textContent = "No papers found matching your search.";
      return;
    }

    academicSearchStatus.textContent = "";
    data.forEach(result => academicSearchResults.appendChild(renderSearchResultRow(result)));
  } catch (err) {
    console.error(err);
    academicSearchStatus.className = "search-status-note error";
    academicSearchStatus.textContent = "We couldn't retrieve academic results right now. Please try again.";
  }
});

function renderSearchResultRow(result){
  const row = document.createElement("div");
  row.className = "paper-row";
  row.style.setProperty("--accent", "var(--brass)");

  const main = document.createElement("div");
  main.className = "paper-row-main";

  const title = document.createElement("p");
  title.className = "paper-row-title";
  title.textContent = result.title;

  const meta = document.createElement("p");
  meta.className = "paper-row-meta";
  const metaParts = [
    result.author || "Unknown author",
    result.publicationDate || "",
    result.journal || ""
  ].filter(Boolean);
  meta.textContent = metaParts.join(" · ");

  main.appendChild(title);
  main.appendChild(meta);

  const addBtn = document.createElement("button");
  addBtn.type = "button";
  addBtn.className = "btn-brass";
  addBtn.textContent = "Add to library";
  addBtn.addEventListener("click", () => openManualAddPrefilled(result));

  row.appendChild(main);
  row.appendChild(addBtn);
  return row;
}

// Sends the picked result into the SAME manual-add form used for typing
// a paper by hand — this is the "review before saving" step: everything
// is editable, and category/status still must be chosen since they're
// personal to the user's library, not part of the academic record.
function openManualAddPrefilled(result){
  resetManualForm();
  titleInput.value = result.title || "";
  authorInput.value = result.author || "";
  pubdateInput.value = result.publicationDate || "";
  doiInput.value = result.doi || "";
  urlInput.value = result.url || "";
  abstractInput.value = result.abstract || "";
  categoryInput.value = "";
  statusInput.value = "to-read";
  tagsInput.value = "";
  notesInput.value = "";

  manualAddEyebrow.textContent = "From OpenAlex — review before saving";
  closeModal(academicSearchModal);
  openModal(manualAddModal);
}

// ---- Category datalist ----
function populateCategoryDatalist(){
  categoryOptionsList.innerHTML = "";
  const seen = new Set();
  SEED_CATEGORIES.forEach(c => seen.add(c.name));
  Object.keys(categoryIconMap).forEach(key => {
    const match = SEED_CATEGORIES.find(s => s.name.toLowerCase() === key);
    if (!match) seen.add(key.charAt(0).toUpperCase() + key.slice(1));
  });
  [...seen].sort().forEach(name => {
    const opt = document.createElement("option");
    opt.value = name;
    categoryOptionsList.appendChild(opt);
  });
}

function draw(){
  const reading = papers.filter(p => p.readingStatus === "in-progress").slice(0, 3);
  readingList.innerHTML = "";
  reading.forEach(p => readingList.appendChild(renderPaperCard(p, categoryIconMap)));
  readingEmpty.style.display = reading.length ? "none" : "block";

  const recent = [...papers]
    .sort((a, b) => new Date(b.dateAdded) - new Date(a.dateAdded))
    .slice(0, 3);
  recentList.innerHTML = "";
  recent.forEach(p => recentList.appendChild(renderPaperCard(p, categoryIconMap)));
  recentEmpty.style.display = recent.length ? "none" : "block";

  updateStats();
}

function updateStats(){
  const total = papers.length;
  const toRead = papers.filter(p => p.readingStatus === "to-read").length;
  const inProgress = papers.filter(p => p.readingStatus === "in-progress").length;
  const completed = papers.filter(p => p.readingStatus === "completed").length;

  const now = new Date();
  const thisMonth = papers.filter(p => {
    if (p.readingStatus !== "completed" || !p.dateRead) return false;
    const d = new Date(p.dateRead);
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  }).length;

  document.getElementById("stat-total").textContent = total;
  document.getElementById("stat-to-read").textContent = toRead;
  document.getElementById("stat-in-progress").textContent = inProgress;
  document.getElementById("stat-completed").textContent = completed;
  document.getElementById("stat-this-month").textContent = thisMonth;
}

async function loadPapers(){
  try {
    const res = await fetch('/api/papers');
    if (!res.ok) throw new Error('Failed to load papers');
    papers = await res.json();
    draw();
  } catch (err) {
    console.error(err);
    readingEmpty.textContent = "Couldn't load your library. Please refresh the page.";
    readingEmpty.style.display = "block";
  }
}

async function submitPaper(payload){
  submitBtn.disabled = true;
  submitBtn.textContent = "Shelving…";

  try {
    const res = await fetch('/api/papers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();

    if (!res.ok) {
      alert(data.error || "Couldn't save the paper. Please try again.");
      return;
    }

    papers.unshift(data);
    form.reset();
    closeModal(manualAddModal);
    closeModal(iconPickerModal);
    draw();
  } catch (err) {
    console.error(err);
    alert("Couldn't save the paper. Check your connection and try again.");
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = "Shelve it";
  }
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const title = titleInput.value.trim();
  const author = authorInput.value.trim();
  const category = categoryInput.value.trim();
  const readingStatus = statusInput.value;
  if (!title || !author || !category) return;

  const payload = {
    title,
    author,
    publicationDate: pubdateInput.value.trim(),
    category,
    readingStatus,
    doi: doiInput.value.trim(),
    tags: tagsInput.value,
    url: urlInput.value.trim(),
    abstract: abstractInput.value.trim(),
    notes: notesInput.value.trim()
  };

  const key = category.toLowerCase();

  if (categoryIconMap[key]) {
    submitPaper(payload);
    return;
  }

  const seed = SEED_CATEGORIES.find(s => s.name.toLowerCase() === key);
  if (seed) {
    await saveCategoryIcon(category, seed.icon);
    categoryIconMap[key] = seed.icon;
    submitPaper(payload);
    return;
  }

  pendingPayload = payload;
  iconPickerTitle.textContent = `Choose an icon for "${category}"`;
  closeModal(manualAddModal);
  renderIconPicker(iconPickerGrid);
  openModal(iconPickerModal);
});

iconSkipBtn.addEventListener("click", async () => {
  if (!pendingPayload) return;
  const key = pendingPayload.category.toLowerCase();
  await saveCategoryIcon(pendingPayload.category, 'bookmark');
  categoryIconMap[key] = 'bookmark';
  const payload = pendingPayload;
  pendingPayload = null;
  submitPaper(payload);
});

iconUseBtn.addEventListener("click", async () => {
  if (!pendingPayload) return;
  const picker = iconPickerGrid._picker;
  const chosen = picker ? picker.getSelected() : null;
  const iconId = chosen || 'bookmark';
  const key = pendingPayload.category.toLowerCase();
  await saveCategoryIcon(pendingPayload.category, iconId);
  categoryIconMap[key] = iconId;
  const payload = pendingPayload;
  pendingPayload = null;
  submitPaper(payload);
});

const originalRenderIconPicker = renderIconPicker;
window.renderIconPicker = function(containerEl){
  const picker = originalRenderIconPicker(containerEl);
  containerEl._picker = picker;
  return picker;
};

async function loadUser() {
  const res = await fetch('/api/auth/me');
  const data = await res.json();

  if (!data.isAuthenticated) {
    window.location.href = '/';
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
  await fetch('/api/auth/logout', { method: 'POST' });
  window.location.href = '/';
});

async function init(){
  await loadUser();
  categoryIconMap = await loadCategoryIconMap();
  populateCategoryDatalist();
  await loadPapers();
  await syncCategoriesFromPapers(papers, categoryIconMap);
  populateCategoryDatalist();
}

init();