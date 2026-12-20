let papers = [];
let categoryIconMap = {};
let pendingPayload = null;
let addMode = "manual";
let classificationHandoff = null;
let submissionState = "idle";
let verificationAttempt = 0;
let verificationController = null;
let pendingConflict = null;
let saveNotice = "";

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
const journalInput = document.getElementById("journal-input");
const tagsInput = document.getElementById("tags-input");
const urlInput = document.getElementById("url-input");
const abstractInput = document.getElementById("abstract-input");
const notesInput = document.getElementById("notes-input");
const submitBtn = form.querySelector('button[type="submit"]');
const verificationStatus = document.getElementById("manual-verification-status");
const verificationNotice = document.getElementById("manual-verification-notice");
const conflictRegion = document.getElementById("manual-verification-conflict");
const comparisonContainer = document.getElementById("verification-comparison");
const useCrossrefBtn = document.getElementById("verification-use");
const keepDetailsBtn = document.getElementById("verification-keep");
const verificationBackBtn = document.getElementById("verification-back");

let academicSearchQuery = "";
let academicSearchPage = 1;
let academicSearchHasMore = false;
const academicSearchPagination = document.getElementById("academic-search-pagination");
const academicSearchLoadMoreBtn = document.getElementById("academic-search-load-more");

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
  if (modalEl === manualAddModal || modalEl === iconPickerModal) {
    // Once a creation/category request starts, keep its form until it settles.
    if (submissionState === "saving" && !pendingPayload) return;
    classificationHandoff = null;
    resetVerification();
  }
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
  if (submissionState === "saving") return;
  closeModal(addChoiceModal);
  resetManualForm();
  manualAddEyebrow.textContent = "Accession slip";
  openModal(manualAddModal);
});
chooseSearch.addEventListener("click", () => {
  if (submissionState === "saving") return;
  classificationHandoff = null;
  resetVerification();
  addMode = "openalex";
  closeModal(addChoiceModal);
  academicSearchResults.innerHTML = "";
  academicSearchStatus.textContent = "";
  academicSearchStatus.className = "search-status-note";
  academicSearchInput.value = "";
  academicSearchQuery = "";
  academicSearchPage = 1;
  academicSearchHasMore = false;
  if (academicSearchPagination) academicSearchPagination.hidden = true;
  openModal(academicSearchModal);
});

function resetManualForm(mode = "manual"){
  classificationHandoff = null;
  AcademicVisuals.renderDetails(document.getElementById('academic-preview'), {});
  resetVerification();
  addMode = mode;
  verificationNotice.textContent = "";
  form.reset();
}
form.addEventListener('reset', () => { classificationHandoff = null; });

function setSubmissionState(state){
  submissionState = state;
  submitBtn.disabled = state !== "idle";
  submitBtn.textContent = state === "verifying" ? "Checking DOI…" : state === "saving" ? "Shelving…" : "Shelve it";
  for (const button of [useCrossrefBtn, keepDetailsBtn, verificationBackBtn]) {
    button.disabled = state !== "awaiting-conflict-choice";
  }
}

function resetVerification(){
  verificationAttempt++;
  if (verificationController) verificationController.abort();
  verificationController = null;
  pendingConflict = null;
  pendingPayload = null;
  saveNotice = "";
  conflictRegion.hidden = true;
  useCrossrefBtn.hidden = false;
  keepDetailsBtn.textContent = 'Keep my details without DOI';
  document.getElementById('verification-conflict-title').textContent = 'This DOI describes different metadata';
  comparisonContainer.replaceChildren();
  verificationStatus.textContent = "";
  verificationStatus.className = "search-status-note";
  doiInput.removeAttribute("aria-invalid");
  setSubmissionState("idle");
}

function invalidateVerification(){
  if (submissionState !== "saving") resetVerification();
}
form.addEventListener("input", invalidateVerification);
form.addEventListener("change", invalidateVerification);

function crossrefPayload(payload, metadata){
  const merged = { ...payload };
  for (const field of ["title", "doi", "publicationDate", "journal", "url", "abstract"]) {
    if (typeof metadata[field] === "string" && metadata[field].trim()) merged[field] = metadata[field];
  }
  const authors = Array.isArray(metadata.authors)
    ? metadata.authors.filter(author => typeof author === "string" && author.trim()) : [];
  if (authors.length) merged.author = authors.join(", ");
  return merged;
}

function showConflict(payload, data){
  const metadata = data.metadata;
  pendingConflict = { payload, metadata };
  comparisonContainer.replaceChildren();
  const table = document.createElement("table");
  const heading = document.createElement("tr");
  for (const label of ["Field", "Your entry", "Crossref record"]) {
    const cell = document.createElement("th");
    cell.scope = "col";
    cell.textContent = label;
    heading.appendChild(cell);
  }
  const head = document.createElement("thead");
  head.appendChild(heading);
  table.appendChild(head);
  const body = document.createElement("tbody");
  const rows = [["Title", payload.title, metadata.title]];
  const fields = data.comparison.fields || {};
  if (fields.authors?.status === "conflict") rows.push(["Authors", payload.author, Array.isArray(metadata.authors) ? metadata.authors.join(", ") : ""]);
  if (fields.publicationYear?.status === "conflict") rows.push(["Publication date / year", payload.publicationDate, metadata.publicationDate]);
  rows.push(["DOI", payload.doi, metadata.doi]);
  if (metadata.journal) rows.push(["Journal", "", metadata.journal]);
  for (const values of rows) {
    const row = document.createElement("tr");
    values.forEach((value, index) => {
      const cell = document.createElement(index === 0 ? "th" : "td");
      if (index === 0) cell.scope = "row";
      cell.textContent = value || "Not supplied";
      row.appendChild(cell);
    });
    body.appendChild(row);
  }
  table.appendChild(body);
  comparisonContainer.appendChild(table);
  setSubmissionState("awaiting-conflict-choice");
  verificationStatus.textContent = "Compare the records below, then choose which details to save or go back to edit.";
  conflictRegion.hidden = false;
  conflictRegion.focus();
}

function showDoiFallback(payload, message){
  pendingConflict = { payload: { ...payload }, fallback: true };
  comparisonContainer.replaceChildren();
  document.getElementById('verification-conflict-title').textContent = 'Save this paper without DOI?';
  useCrossrefBtn.hidden = true;
  keepDetailsBtn.textContent = 'Save without DOI';
  verificationStatus.textContent = message;
  setSubmissionState('awaiting-conflict-choice');
  iconPickerModal.hidden = true;
  manualAddModal.hidden = false;
  conflictRegion.hidden = false;
  conflictRegion.focus();
}

async function chooseConflict(useCrossref){
  if (submissionState !== "awaiting-conflict-choice" || !pendingConflict) return;
  const { payload, metadata, fallback } = pendingConflict;
  if (useCrossref && fallback) return;
  pendingConflict = null;
  conflictRegion.hidden = true;
  verificationStatus.textContent = "Saving your chosen details…";
  if (useCrossref) return preparePaperSave(crossrefPayload(payload, metadata));
  // A conflicting DOI must not establish identity for the retained manual metadata.
  const manualPayload = { ...payload };
  delete manualPayload.doi;
  saveNotice = fallback ? 'Paper saved without DOI.' : "Paper saved without the conflicting DOI.";
  return preparePaperSave(manualPayload);
}
useCrossrefBtn.addEventListener("click", () => chooseConflict(true));
keepDetailsBtn.addEventListener("click", () => chooseConflict(false));
verificationBackBtn.addEventListener("click", () => {
  if (submissionState !== "awaiting-conflict-choice") return;
  resetVerification();
  doiInput.focus();
});

async function verifyManualPaper(payload){
  setSubmissionState("verifying");
  verificationStatus.textContent = "Checking DOI with Crossref…";
  const attempt = ++verificationAttempt;
  const controller = new AbortController();
  verificationController = controller;
  const timeout = setTimeout(() => controller.abort(), 10000);
  let data, response;
  try {
    response = await csrfFetch('/api/papers/verify-doi', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({ doi: payload.doi, manualMetadata: {
        title: payload.title,
        // Match createPaper's existing comma-separated author representation.
        authors: payload.author.split(',').map(author => author.trim()).filter(Boolean),
        publicationDate: payload.publicationDate
      } })
    });
    // Authentication must block creation even if its response body is unreadable.
    if (response.status !== 401) data = await response.json();
  } catch {
    // Service/network failure falls back to the original entry, without retries.
  } finally {
    clearTimeout(timeout);
    if (verificationController === controller) verificationController = null;
  }
  if (attempt !== verificationAttempt) return;
  if (response?.status === 401) {
    resetVerification();
    window.location.href = '/';
    return;
  }
  if (response?.status === 403) {
    resetVerification();
    verificationStatus.textContent = 'Could not authorize the request. Please try again.';
    return;
  }
  if (response?.status === 400 && data?.status === "invalid_input") {
    setSubmissionState("idle");
    verificationStatus.className = "search-status-note error";
    verificationStatus.textContent = "Correct or remove the DOI before saving. " + (data.error || "The DOI could not be checked.");
    doiInput.setAttribute("aria-invalid", "true");
    doiInput.focus();
    return;
  }
  if (response?.ok && data?.comparison?.status === "conflict" && data.metadata) {
    showConflict(payload, data);
    return;
  }
  if (response?.ok && data?.comparison?.status === "consistent") {
    verificationStatus.textContent = "DOI matched Crossref. Saving…";
  } else {
    showDoiFallback(payload, 'We could not confidently check this DOI. Save without DOI or go back to edit or try later.');
    return;
  }
  return preparePaperSave(payload);
}

function normalizeDoiForMatch(value) {
  if (typeof value !== 'string') return '';
  return value.trim()
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '')
    .replace(/^doi:\s*/i, '')
    .toLowerCase();
}

function libraryDoiSet() {
  const set = new Set();
  papers.forEach(p => {
    const key = normalizeDoiForMatch(p?.doi);
    if (key) set.add(key);
  });
  return set;
}

function notifyUser(message, type = 'error') {
  if (typeof showAppNotice === 'function') {
    showAppNotice(message, { type });
  } else {
    verificationStatus.className = type === 'error' ? 'search-status-note error' : 'search-status-note';
    verificationStatus.textContent = message;
  }
}

// ---- Academic search ----
async function runAcademicSearch(q, page = 1, append = false) {
  if (!append) {
    academicSearchResults.innerHTML = "";
    academicSearchQuery = q;
    academicSearchPage = 1;
    academicSearchHasMore = false;
    if (academicSearchPagination) academicSearchPagination.hidden = true;
  }
  academicSearchStatus.className = "search-status-note";
  academicSearchStatus.textContent = append ? "Loading more results…" : "Searching OpenAlex…";
  if (academicSearchLoadMoreBtn) academicSearchLoadMoreBtn.disabled = true;

  try {
    const res = await fetch(`/api/papers/search?q=${encodeURIComponent(q)}&page=${encodeURIComponent(String(page))}`);
    if (typeof handleUnauthorized === 'function' && handleUnauthorized(res)) return;
    const data = await res.json();

    if (!res.ok) {
      academicSearchStatus.className = "search-status-note error";
      academicSearchStatus.textContent = data.error || "We couldn't retrieve academic results right now.";
      return;
    }

    if (!Array.isArray(data) || data.length === 0) {
      if (!append) {
        academicSearchStatus.className = "search-status-note";
        academicSearchStatus.textContent = "No papers found matching your search.";
      } else {
        academicSearchHasMore = false;
        if (academicSearchPagination) academicSearchPagination.hidden = true;
        academicSearchStatus.textContent = "No more results.";
      }
      return;
    }

    academicSearchPage = Number(res.headers?.get?.('X-Search-Page')) || page;
    academicSearchHasMore = res.headers?.get?.('X-Search-Has-More') === 'true';
    const existingDois = libraryDoiSet();
    academicSearchStatus.textContent = "";
    data.forEach(result => academicSearchResults.appendChild(renderSearchResultRow(result, existingDois)));
    if (academicSearchPagination) academicSearchPagination.hidden = !academicSearchHasMore;
  } catch (err) {
    console.error(err);
    academicSearchStatus.className = "search-status-note error";
    academicSearchStatus.textContent = "We couldn't retrieve academic results right now. Please try again.";
  } finally {
    if (academicSearchLoadMoreBtn) academicSearchLoadMoreBtn.disabled = false;
  }
}

academicSearchForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const q = academicSearchInput.value.trim();
  if (!q) return;
  await runAcademicSearch(q, 1, false);
});

if (academicSearchLoadMoreBtn && typeof academicSearchLoadMoreBtn.addEventListener === 'function') {
  academicSearchLoadMoreBtn.addEventListener('click', async () => {
    if (!academicSearchQuery || !academicSearchHasMore) return;
    await runAcademicSearch(academicSearchQuery, academicSearchPage + 1, true);
  });
}

function renderSearchResultRow(result, existingDois = libraryDoiSet()){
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

  const normalizedDoi = normalizeDoiForMatch(result.doi);
  const alreadySaved = normalizedDoi && existingDois.has(normalizedDoi);

  if (alreadySaved) {
    const badge = document.createElement("span");
    badge.className = "in-library-badge";
    badge.textContent = "In your library";
    main.appendChild(badge);
  }

  const addBtn = document.createElement("button");
  addBtn.type = "button";
  addBtn.className = alreadySaved ? "btn-ghost" : "btn-brass";
  addBtn.textContent = alreadySaved ? "Already saved" : "Add to library";
  addBtn.disabled = Boolean(alreadySaved);
  if (!alreadySaved) {
    addBtn.addEventListener("click", () => openManualAddPrefilled(result));
  }

  row.appendChild(main);
  row.appendChild(addBtn);
  return row;
}

// Sends the picked result into the SAME manual-add form used for typing
// a paper by hand — this is the "review before saving" step: everything
// is editable, and category/status still must be chosen since they're
// personal to the user's library, not part of the academic record.
function openManualAddPrefilled(result){
  if (submissionState === "saving") return;
  resetManualForm("openalex");
  classificationHandoff = typeof result.classificationHandoff === 'string' && result.classificationHandoff.length <= 8192
    ? result.classificationHandoff : null;
  AcademicVisuals.renderDetails(document.getElementById('academic-preview'), classificationHandoff ? result : {});
  titleInput.value = result.title || "";
  authorInput.value = result.author || "";
  pubdateInput.value = result.publicationDate || "";
  doiInput.value = result.doi || "";
  if (journalInput) journalInput.value = result.journal || "";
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
    .slice(0, 4);
  recentList.innerHTML = "";
  recent.forEach(p => recentList.appendChild(renderPaperCard(p, categoryIconMap)));
  recentEmpty.style.display = recent.length ? "none" : "block";

  updateStats();
}

function updateStats(){
  const { total, toRead, inProgress, completed } = libraryStatusCounts(papers);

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
    if (typeof handleUnauthorized === 'function' && handleUnauthorized(res)) return;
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
  setSubmissionState("saving");
  const attempt = verificationAttempt;
  let choosingFallback = false;

  try {
    const res = await csrfFetch('/api/papers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (attempt !== verificationAttempt) return;
    if (typeof handleUnauthorized === 'function' && handleUnauthorized(res)) return;

    if (!res.ok) {
      if (payload.doi && ['DOI_METADATA_CONFLICT', 'DOI_VERIFICATION_REQUIRED', 'DOI_VERIFICATION_UNAVAILABLE',
        'SHARED_DOI_METADATA_CONFLICT', 'RATE_LIMITED'].includes(data.code)) {
        choosingFallback = true;
        showDoiFallback(payload, data.error || 'We could not confirm this DOI. Save without DOI or go back.');
        return;
      }
      notifyUser(data.error || "Couldn't save the paper. Please try again.", 'error');
      return;
    }

    papers.unshift(data);
    verificationNotice.textContent = saveNotice;
    classificationHandoff = null;
    form.reset();
    manualAddModal.hidden = true;
    iconPickerModal.hidden = true;
    draw();
  } catch (err) {
    if (attempt !== verificationAttempt) return;
    console.error(err);
    notifyUser("Couldn't save the paper. Check your connection and try again.", 'error');
  } finally {
    if (attempt !== verificationAttempt) return;
    if (!choosingFallback) resetVerification();
    iconSkipBtn.disabled = false;
    iconUseBtn.disabled = false;
    // A failed save from the icon picker returns to the intact editable form.
    if (!iconPickerModal.hidden) {
      iconPickerModal.hidden = true;
      openModal(manualAddModal);
    }
  }
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (submissionState !== "idle") return;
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
  const journal = journalInput ? journalInput.value.trim() : "";
  if (journal) payload.journal = journal;
  if (addMode === 'openalex' && classificationHandoff) payload.classificationHandoff = classificationHandoff;

  verificationNotice.textContent = "";
  if (addMode === "manual" && payload.doi) return verifyManualPaper(payload);
  return preparePaperSave(payload);
});

async function preparePaperSave(payload){
  setSubmissionState("saving");
  const category = payload.category;
  const key = category.toLowerCase();

  if (categoryIconMap[key]) {
    return submitPaper(payload);
  }

  const seed = SEED_CATEGORIES.find(s => s.name.toLowerCase() === key);
  if (seed) {
    await saveCategoryIcon(category, seed.icon);
    categoryIconMap[key] = seed.icon;
    return submitPaper(payload);
  }

  pendingPayload = payload;
  iconPickerTitle.textContent = `Choose an icon for "${category}"`;
  manualAddModal.hidden = true;
  renderIconPicker(iconPickerGrid);
  openModal(iconPickerModal);
}

async function finishCategoryChoice(iconId){
  if (!pendingPayload) return;
  const payload = pendingPayload;
  // Consume the choice before awaiting, so either icon button can save only once.
  pendingPayload = null;
  iconSkipBtn.disabled = true;
  iconUseBtn.disabled = true;
  await saveCategoryIcon(payload.category, iconId);
  categoryIconMap[payload.category.toLowerCase()] = iconId;
  return submitPaper(payload);
}

iconSkipBtn.addEventListener("click", () => finishCategoryChoice('bookmark'));

iconUseBtn.addEventListener("click", async () => {
  if (!pendingPayload) return;
  const picker = iconPickerGrid._picker;
  const chosen = picker ? picker.getSelected() : null;
  const iconId = chosen || 'bookmark';
  return finishCategoryChoice(iconId);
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
  if (!await signOut()) return;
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
