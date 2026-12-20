const params = new URLSearchParams(window.location.search);
const paperEntryId = params.get('id');

const loadingNote = document.getElementById('loading-note');
const detailsForm = document.getElementById('details-form');
const errorNote = document.getElementById('error-note');

const shelfmarkTag = document.getElementById('shelfmark-tag');
const datesFootnote = document.getElementById('dates-footnote');

const titleInput = document.getElementById('title-input');
const authorInput = document.getElementById('author-input');
const authorField = document.getElementById('detail-author');
const authorToggleBtn = document.getElementById('author-toggle-btn');

const pubdateInput = document.getElementById('pubdate-input');
const categoryInput = document.getElementById('category-input');
const statusInput = document.getElementById('status-input');
const doiInput = document.getElementById('doi-input');
const journalInput = document.getElementById('journal-input');
const citationsInput = document.getElementById('citations-input');
const tagsInput = document.getElementById('tags-input');
const urlInput = document.getElementById('url-input');
const abstractInput = document.getElementById('abstract-input');
const notesInput = document.getElementById('notes-input');
const abstractText = document.getElementById('mobile-abstract');
const abstractToggleBtn = document.getElementById('abstract-toggle-btn');

const OVERRIDE_FIELDS = ['title', 'authors', 'publicationDate', 'journal', 'url', 'abstract'];
const editMetadataBtn = document.getElementById('edit-metadata-btn');
const overridesPanel = document.getElementById('metadata-overrides-panel');
const overridesForm = document.getElementById('metadata-overrides-form');
const overridesSummary = document.getElementById('overrides-summary');
const overridesError = document.getElementById('overrides-error');
const overridesStatus = document.getElementById('overrides-status');
const saveOverridesBtn = document.getElementById('save-overrides-btn');
const cancelOverridesBtn = document.getElementById('cancel-overrides-btn');
const resetAllOverridesBtn = document.getElementById('reset-all-overrides-btn');
const discardConfirm = document.getElementById('overrides-discard-confirm');
const discardYesBtn = document.getElementById('overrides-discard-yes');
const discardNoBtn = document.getElementById('overrides-discard-no');
const overrideInputs = {};
const overrideResetBtns = {};
const overrideStateBadges = {};
const overrideViewBadges = {
  title: document.getElementById('title-override-indicator'),
  authors: document.getElementById('authors-override-badge'),
  publicationDate: document.getElementById('publicationDate-override-badge'),
  journal: document.getElementById('journal-override-badge'),
  url: document.getElementById('url-override-badge'),
  abstract: document.getElementById('abstract-override-badge')
};
OVERRIDE_FIELDS.forEach(field => {
  overrideInputs[field] = document.getElementById(`override-${field}`);
  overrideResetBtns[field] = document.getElementById(`reset-field-${field}`);
  overrideStateBadges[field] = document.getElementById(`override-state-${field}`);
});
let overridesInitialValues = null;
let overridesPendingResets = new Set();
let isMetadataEditing = false;

const personalFields = [
  categoryInput,
  statusInput,
  tagsInput,
  notesInput
];

const editBtn = document.getElementById('edit-btn');
const saveBtn = document.getElementById('save-btn');
const cancelBtn = document.getElementById('cancel-btn');
const deleteBtn = document.getElementById('delete-btn');

const deleteModal = document.getElementById('delete-confirm-modal');
const confirmDeleteBtn = document.getElementById('confirm-delete-btn');
const breadcrumbCategory = document.getElementById('breadcrumb-category');
const breadcrumbCategorySeparator = document.getElementById('breadcrumb-category-separator');
const detailCover = document.getElementById('detail-cover');
const heroPublication = document.getElementById('hero-publication');
const heroAcademicContext = document.getElementById('hero-academic-context');
const openPaperLink = document.getElementById('open-paper-link');
const navSearchInput = document.getElementById('nav-search-input');
const searchClearBtn = document.getElementById('search-clear-btn');

let originalData = null;

function refreshAbstractDisclosure() {
  if (!abstractText || !abstractToggleBtn || detailsForm.hidden) return;
  const available = abstractText.textContent && abstractText.textContent !== 'No abstract available.';
  if (!available) {
    abstractToggleBtn.hidden = true;
    abstractToggleBtn.setAttribute('aria-expanded', 'false');
    abstractText.classList?.remove('abstract-expanded');
    return;
  }
  const overflows = !abstractText.classList?.contains('abstract-expanded') &&
    Number(abstractText.scrollHeight) > Number(abstractText.clientHeight) + 1;
  abstractToggleBtn.hidden = !overflows && !abstractText.classList?.contains('abstract-expanded');
}

if (abstractToggleBtn && abstractText) {
  abstractToggleBtn.addEventListener('click', () => {
    const expanded = abstractToggleBtn.getAttribute('aria-expanded') !== 'true';
    abstractText.classList?.toggle('abstract-expanded', expanded);
    abstractToggleBtn.setAttribute('aria-expanded', String(expanded));
    abstractToggleBtn.textContent = expanded ? 'Show less ↑' : 'Show full abstract ↓';
    abstractToggleBtn.setAttribute('aria-label', expanded ? 'Show less abstract' : 'Show full abstract');
    if (!expanded) refreshAbstractDisclosure();
  });
}

if (typeof window.addEventListener === 'function') {
  window.addEventListener('resize', refreshAbstractDisclosure);
}

if (navSearchInput && searchClearBtn) {
  navSearchInput.addEventListener('input', () => {
    searchClearBtn.hidden = navSearchInput.value.length === 0;
  });
  navSearchInput.addEventListener('keydown', event => {
    if (event.key === 'Enter' && navSearchInput.value.trim()) {
      window.location.href = `library.html?q=${encodeURIComponent(navSearchInput.value.trim())}`;
    }
  });
  searchClearBtn.addEventListener('click', () => {
    navSearchInput.value = '';
    searchClearBtn.hidden = true;
    navSearchInput.focus();
  });
}


/*
 * Small class-name helpers.
 *
 * These intentionally avoid Element.classList so Paper Details continues
 * working inside the lightweight DOM fixture used by the existing tests.
 */
function hasClass(element, className) {
  if (!element || typeof element.className !== 'string') {
    return false;
  }

  return element.className
    .split(/\s+/)
    .filter(Boolean)
    .includes(className);
}


function setClass(element, className, enabled) {
  if (!element || typeof element.className !== 'string') {
    return;
  }

  const classes = element.className
    .split(/\s+/)
    .filter(Boolean);

  const alreadyPresent = classes.includes(className);

  if (enabled && !alreadyPresent) {
    classes.push(className);
  }

  if (!enabled && alreadyPresent) {
    const index = classes.indexOf(className);
    classes.splice(index, 1);
  }

  element.className = classes.join(' ');
}


/*
 * Responsive disclosure for author lists that exceed the collapsed layout.
 *
 * Important:
 * - authorInput always contains the complete saved author metadata.
 * - CSS visually clamps the list to two desktop lines or four mobile lines.
 * - if a lightweight/non-browser DOM does not support the presentation
 *   enhancement, metadata rendering still proceeds normally.
 */
function updateAuthorDisclosure() {
  /*
   * The actual browser elements have className strings.
   * Existing unit-test fixtures intentionally use much smaller mock objects.
   * In that environment, simply skip this optional presentation enhancement.
   */
  const canEnhanceAuthorPresentation =
    authorField &&
    authorInput &&
    authorToggleBtn &&
    typeof authorField.className === 'string' &&
    typeof authorInput.className === 'string';

  if (!canEnhanceAuthorPresentation) {
    return;
  }

  setClass(
    authorField,
    'has-collapsible-authors',
    true
  );

  setClass(
    authorInput,
    'authors-expanded',
    false
  );

  authorToggleBtn.hidden = true;

  if (typeof authorToggleBtn.setAttribute === 'function') {
    authorToggleBtn.setAttribute(
      'aria-expanded',
      'false'
    );
  }

  authorToggleBtn.textContent =
    'Show all authors';
  authorToggleBtn.setAttribute?.('aria-label', 'Show all authors');
}

function refreshAuthorDisclosure() {
  if (!authorField || !authorInput || !authorToggleBtn || detailsForm.hidden) return;
  const overflows = Number(authorInput.scrollHeight) > Number(authorInput.clientHeight) + 1;
  authorToggleBtn.hidden = !overflows;
  setClass(authorField, 'has-collapsible-authors', overflows || hasClass(authorInput, 'authors-expanded'));
  if (!hasClass(authorInput, 'authors-expanded')) {
    authorToggleBtn.textContent = 'Show all authors';
    authorToggleBtn.setAttribute?.('aria-label', 'Show all authors');
  }
}


if (
  authorToggleBtn &&
  typeof authorToggleBtn.addEventListener === 'function'
) {
  authorToggleBtn.addEventListener('click', () => {
    const expanded =
      !hasClass(
        authorInput,
        'authors-expanded'
      );

    setClass(
      authorInput,
      'authors-expanded',
      expanded
    );

    if (typeof authorToggleBtn.setAttribute === 'function') {
      authorToggleBtn.setAttribute(
        'aria-expanded',
        String(expanded)
      );
    }

    authorToggleBtn.textContent =
      expanded
        ? 'Show fewer authors'
        : 'Show all authors';
    authorToggleBtn.setAttribute?.('aria-label', expanded ? 'Show fewer authors' : 'Show all authors');
  });
}


function showError(msg) {
  errorNote.textContent = msg;
  errorNote.style.display = 'block';
}


// Display-only normalization follows the server DOI grammar; stored values stay intact.
function doiLink(value) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  let doi = value.trim();
  if (/^https?:\/\/(?:dx\.)?doi\.org\//i.test(doi)) {
    doi = doi.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '');
    if (/[?#]/.test(doi)) return null;
    try { doi = decodeURIComponent(doi); } catch { return null; }
  } else doi = doi.replace(/^doi:\s*/i, '');
  if (!/^10\.\d{4,9}(?:\.\d+)*\/.+$/u.test(doi) || /[\s\p{C}]/u.test(doi)) return null;
  doi = doi.replace(/[A-Z]/g, letter => letter.toLowerCase());
  return 'https://doi.org/' + encodeURIComponent(doi).replace(/%2F/gi, '/');
}

function savedUrlLink(value) {
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value.trim()) || /[\u0000-\u001f\u007f]/.test(value)) return null;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
  } catch { return null; }
}

function renderMetadataLink(container, value, href) {
  container.textContent = value || '';
  if (!href) return;
  const link = document.createElement('a');
  link.className = 'metadata-external-link';
  link.href = href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = value;
  const icon = document.createElement('i');
  icon.className = 'ti ti-external-link';
  icon.setAttribute('aria-hidden', 'true');
  link.appendChild(icon);
  container.replaceChildren(link);
}

function renderDetailCover(data) {
  const visual = AcademicVisuals.getAcademicVisual(data);
  const cover = document.createElement('div');
  cover.className = `paper-card academic-paper academic-${visual.domainKey} detail-cover-card`;
  cover.appendChild(AcademicVisuals.renderArtwork(data));
  cover.appendChild(AcademicVisuals.renderCover(data));

  const body = document.createElement('div');
  body.className = 'paper-card-body';
  const title = document.createElement('p');
  title.className = 'paper-title';
  title.textContent = data.title || '';
  const author = document.createElement('p');
  author.className = 'paper-author';
  const authors = String(data.author || '').split(',').map(name => name.trim()).filter(Boolean);
  author.textContent = authors.length > 1 ? `${authors[0]} et al.` : authors[0] || '';
  body.append(title, author);
  cover.appendChild(body);

  const meta = document.createElement('div');
  meta.className = 'paper-meta';
  const year = document.createElement('span');
  year.className = 'cover-year';
  year.textContent = String(data.publicationDate || '').match(/^\d{4}/)?.[0] || '';
  if (year.textContent) meta.appendChild(year);
  const status = document.createElement('span');
  status.className = 'status-badge';
  status.dataset.status = data.readingStatus || 'to-read';
  const dot = document.createElement('i');
  dot.setAttribute('aria-hidden', 'true');
  const statusNames = { 'to-read': 'To read', 'in-progress': 'In progress', completed: 'Completed', dnf: 'DNF', dropped: 'Dropped' };
  status.append(dot, document.createTextNode(statusNames[data.readingStatus] || 'To read'));
  meta.appendChild(status);
  cover.appendChild(meta);
  detailCover.replaceChildren(cover);
}

function canonicalValueFor(data, field) {
  const canonical = data && data.canonicalMetadata ? data.canonicalMetadata : null;
  if (!canonical) return '';
  if (field === 'authors') {
    if (Array.isArray(canonical.authors)) return canonical.authors.join(', ');
    if (typeof canonical.author === 'string') return canonical.author;
    return '';
  }
  return Object.prototype.hasOwnProperty.call(canonical, field)
    ? (canonical[field] || '')
    : '';
}

function effectiveValueFor(data, field) {
  if (field === 'authors') return data?.author || '';
  return data?.[field] || '';
}

function updateOverrideBadges(data) {
  const overridden = new Set(Array.isArray(data?.overriddenFields) ? data.overriddenFields : []);
  OVERRIDE_FIELDS.forEach(field => {
    const badge = overrideViewBadges[field];
    if (badge) badge.hidden = !overridden.has(field);
  });
  if (overridesSummary) overridesSummary.hidden = overridden.size === 0;
  if (resetAllOverridesBtn) resetAllOverridesBtn.hidden = overridden.size === 0;
}

function isOverridesDirty() {
  if (!isMetadataEditing || !overridesInitialValues) return false;
  if (overridesPendingResets.size > 0) return true;
  return OVERRIDE_FIELDS.some(field => {
    const input = overrideInputs[field];
    return input ? input.value !== overridesInitialValues[field] : false;
  });
}

function populateOverrideEditor(data) {
  const overridden = new Set(Array.isArray(data?.overriddenFields) ? data.overriddenFields : []);
  overridesPendingResets = new Set();
  overridesInitialValues = {};
  OVERRIDE_FIELDS.forEach(field => {
    const val = effectiveValueFor(data, field);
    overridesInitialValues[field] = val;
    if (overrideInputs[field]) overrideInputs[field].value = val;
    if (overrideResetBtns[field]) overrideResetBtns[field].hidden = !overridden.has(field);
    if (overrideStateBadges[field]) overrideStateBadges[field].hidden = !overridden.has(field);
  });
  if (overridesError) {
    overridesError.textContent = '';
    overridesError.hidden = true;
  }
  if (overridesStatus) {
    overridesStatus.textContent = '';
    overridesStatus.hidden = true;
  }
  if (discardConfirm) discardConfirm.hidden = true;
  if (resetAllOverridesBtn) resetAllOverridesBtn.hidden = overridden.size === 0;
}

function openMetadataEditor() {
  if (!originalData || !overridesPanel) return;
  if (hasClass(detailsForm, 'is-editing')) {
    fillForm(originalData);
    setEditing(false);
  }
  populateOverrideEditor(originalData);
  isMetadataEditing = true;
  overridesPanel.hidden = false;
  if (editMetadataBtn) editMetadataBtn.hidden = true;
  if (overrideInputs.title && typeof overrideInputs.title.focus === 'function') {
    overrideInputs.title.focus();
  }
}

function closeMetadataEditor({ force = false } = {}) {
  if (!overridesPanel) return;
  if (!force && isOverridesDirty()) {
    if (discardConfirm) {
      discardConfirm.hidden = false;
      discardNoBtn?.focus?.();
    }
    return;
  }
  isMetadataEditing = false;
  overridesPendingResets = new Set();
  overridesInitialValues = null;
  if (discardConfirm) discardConfirm.hidden = true;
  if (overridesError) {
    overridesError.textContent = '';
    overridesError.hidden = true;
  }
  overridesPanel.hidden = true;
  if (editMetadataBtn) {
    editMetadataBtn.hidden = false;
    editMetadataBtn.focus?.();
  }
}

function showOverridesError(msg) {
  if (!overridesError) return;
  overridesError.textContent = msg;
  overridesError.hidden = false;
}

function showOverridesStatus(msg) {
  if (!overridesStatus) return;
  overridesStatus.textContent = msg;
  overridesStatus.hidden = !msg;
}

function fillForm(data) {
  renderDetailCover(data);
  AcademicVisuals.renderDetails(document.getElementById('academic-metadata'), data);
  titleInput.textContent = data.title || '';

  /*
   * Preserve and render the complete academic author metadata literally.
   * The optional mobile disclosure only changes its visual presentation.
   */
  authorInput.textContent = data.author || '';

  updateAuthorDisclosure(data.author);

  pubdateInput.value = data.publicationDate || '';
  document.getElementById('detail-pubdate').hidden = !data.publicationDate;

  const detailJournal = document.getElementById('detail-journal');
  if (journalInput && detailJournal) {
    journalInput.textContent = data.journal || '';
    detailJournal.hidden = !data.journal;
  }
  const detailCitations = document.getElementById('detail-citations');
  if (citationsInput && detailCitations) {
    const hasCount = typeof data.citationCount === 'number' && Number.isFinite(data.citationCount);
    citationsInput.textContent = hasCount ? data.citationCount.toLocaleString() : '';
    detailCitations.hidden = !hasCount;
  }

  categoryInput.value = data.category;

  statusInput.value = data.readingStatus;

  renderMetadataLink(doiInput, data.doi, doiLink(data.doi));
  document.getElementById('detail-doi').hidden = !data.doi;

  tagsInput.value = (data.tags || []).join(', ');

  renderMetadataLink(urlInput, data.url, savedUrlLink(data.url));
  document.getElementById('detail-url').hidden = !data.url;

  abstractInput.value = data.abstract || '';

  abstractText.textContent =
    data.abstract || 'No abstract available.';
  abstractText.classList?.remove('abstract-expanded');
  abstractToggleBtn.hidden = true;
  abstractToggleBtn.setAttribute('aria-expanded', 'false');
  abstractToggleBtn.textContent = 'Show full abstract ↓';

  notesInput.value = data.notes || '';

  shelfmarkTag.textContent = data.category ? `Personal category · ${data.category}` : '';

  const category = typeof data.category === 'string' ? data.category.trim() : '';
  breadcrumbCategory.hidden = !category;
  breadcrumbCategorySeparator.hidden = !category;
  if (category) {
    breadcrumbCategory.textContent = category;
    breadcrumbCategory.href = `category.html?cat=${encodeURIComponent(category)}`;
  } else breadcrumbCategory.removeAttribute('href');

  heroPublication.textContent = data.publicationDate || '';
  heroPublication.hidden = !data.publicationDate;
  const academic = AcademicVisuals.classification(data);
  const context = [academic?.domain?.name, academic?.field?.name].filter(Boolean).join(' · ');
  heroAcademicContext.textContent = context;
  heroAcademicContext.hidden = !context;
  const destination = savedUrlLink(data.url) || doiLink(data.doi);
  openPaperLink.hidden = !destination;
  if (destination) openPaperLink.href = destination;
  else openPaperLink.removeAttribute('href');

  const added = data.dateAdded
    ? new Date(data.dateAdded).toLocaleDateString()
    : '—';

  const read = data.dateRead
    ? new Date(data.dateRead).toLocaleDateString()
    : null;

  datesFootnote.textContent = read
    ? `Added ${added} · Completed ${read}`
    : `Added ${added}`;
  updateOverrideBadges(data);
  refreshAuthorDisclosure();
  refreshAbstractDisclosure();
}


function setEditing(isEditing) {
  setClass(detailsForm, 'is-editing', isEditing);
  personalFields.forEach(field => {
    field.disabled = !isEditing;
  });

  editBtn.hidden = isEditing;
  saveBtn.hidden = !isEditing;
  cancelBtn.hidden = !isEditing;
}


async function loadPaper() {
  if (!paperEntryId) {
    loadingNote.textContent = 'No paper specified.';
    return;
  }

  try {
    const res = await fetch(`/api/papers/${paperEntryId}`);
    if (typeof handleUnauthorized === 'function' && handleUnauthorized(res)) return;
    const data = await res.json();

    if (!res.ok) {
      loadingNote.style.display = 'none';

      showError(
        data.error ||
        'Could not load this paper.'
      );

      return;
    }

    originalData = data;

    fillForm(data);

    loadingNote.hidden = true;
    detailsForm.hidden = false;
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(refreshAuthorDisclosure);
    else refreshAuthorDisclosure();
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(refreshAbstractDisclosure);
    else refreshAbstractDisclosure();

  } catch (err) {
    console.error(err);

    loadingNote.textContent =
      'Could not load this paper. Check your connection.';
  }
}


editBtn.addEventListener('click', () => {
  setEditing(true);
});


cancelBtn.addEventListener('click', () => {
  fillForm(originalData);

  setEditing(false);

  errorNote.style.display = 'none';
});


detailsForm.addEventListener('submit', async (e) => {
  e.preventDefault();

  errorNote.style.display = 'none';

  const payload = {
    category: categoryInput.value.trim(),
    readingStatus: statusInput.value,
    tags: tagsInput.value,
    notes: notesInput.value.trim()
  };

  saveBtn.disabled = true;
  saveBtn.textContent = 'Saving…';

  try {
    const res = await csrfFetch(
      `/api/papers/${paperEntryId}`,
      {
        method: 'PUT',

        headers: {
          'Content-Type': 'application/json'
        },

        body: JSON.stringify(payload)
      }
    );

    const data = await res.json();

    if (typeof handleUnauthorized === 'function' && handleUnauthorized(res)) return;
    if (!res.ok) {
      showError(
        data.error ||
        'Could not save changes.'
      );

      return;
    }

    originalData = data;

    fillForm(data);

    setEditing(false);

  } catch (err) {
    console.error(err);

    showError(
      'Could not save changes. Check your connection.'
    );

  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = 'Save changes';
  }
});


/* ---- Personal metadata overrides (Option C) ---- */

if (editMetadataBtn && typeof editMetadataBtn.addEventListener === 'function') {
  editMetadataBtn.addEventListener('click', openMetadataEditor);
}
if (cancelOverridesBtn && typeof cancelOverridesBtn.addEventListener === 'function') {
  cancelOverridesBtn.addEventListener('click', () => closeMetadataEditor());
}
if (discardYesBtn && typeof discardYesBtn.addEventListener === 'function') {
  discardYesBtn.addEventListener('click', () => closeMetadataEditor({ force: true }));
}
if (discardNoBtn && typeof discardNoBtn.addEventListener === 'function') {
  discardNoBtn.addEventListener('click', () => {
    if (discardConfirm) discardConfirm.hidden = true;
    overrideInputs.title?.focus?.();
  });
}
OVERRIDE_FIELDS.forEach(field => {
  const input = overrideInputs[field];
  if (input && typeof input.addEventListener === 'function') {
    input.addEventListener('input', () => {
      overridesPendingResets.delete(field);
      if (discardConfirm) discardConfirm.hidden = true;
      if (overridesError) overridesError.hidden = true;
    });
  }
  const resetBtn = overrideResetBtns[field];
  if (resetBtn && typeof resetBtn.addEventListener === 'function') {
    resetBtn.addEventListener('click', () => {
      if (!originalData) return;
      overridesPendingResets.add(field);
      if (overrideInputs[field]) overrideInputs[field].value = canonicalValueFor(originalData, field);
      if (overrideStateBadges[field]) overrideStateBadges[field].hidden = true;
      resetBtn.hidden = true;
      showOverridesStatus('Field reset to original. Save paper info to apply.');
    });
  }
});

if (overridesForm && typeof overridesForm.addEventListener === 'function') {
  overridesForm.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeMetadataEditor();
    }
  });
  overridesForm.addEventListener('submit', async e => {
    e.preventDefault();
    if (!originalData) return;
    if (overridesError) overridesError.hidden = true;
    showOverridesStatus('');

    const patch = {};
    OVERRIDE_FIELDS.forEach(field => {
      if (overridesPendingResets.has(field)) {
        patch[field] = null;
        return;
      }
      const input = overrideInputs[field];
      if (!input) return;
      if (input.value !== overridesInitialValues?.[field]) {
        patch[field] = field === 'authors'
          ? input.value.split(',').map(s => s.trim()).filter(Boolean)
          : input.value.trim();
      }
    });

    if (Object.keys(patch).length === 0) {
      closeMetadataEditor({ force: true });
      return;
    }

    if (Object.prototype.hasOwnProperty.call(patch, 'title') && patch.title !== null && !patch.title) {
      showOverridesError('Title cannot be empty.');
      overrideInputs.title?.focus?.();
      return;
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'authors') && patch.authors !== null && patch.authors.length === 0) {
      showOverridesError('At least one author is required.');
      overrideInputs.authors?.focus?.();
      return;
    }

    if (Number.isSafeInteger(originalData.metadataOverrideVersion) && originalData.metadataOverrideVersion >= 0) {
      patch.expectedOverrideVersion = originalData.metadataOverrideVersion;
    }
    if (originalData.updatedAt) {
      patch.expectedUpdatedAt = originalData.updatedAt;
    }

    if (saveOverridesBtn) {
      saveOverridesBtn.disabled = true;
      saveOverridesBtn.textContent = 'Saving…';
    }
    try {
      const res = await csrfFetch(`/api/papers/${paperEntryId}/metadata-overrides`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch)
      });
      if (typeof handleUnauthorized === 'function' && handleUnauthorized(res)) return;
      const data = await res.json().catch(() => ({}));
      if (res.status === 409 && data.code === 'METADATA_EDIT_CONFLICT') {
        if (data.latest && typeof data.latest === 'object') {
          originalData = data.latest;
          fillForm(data.latest);
          populateOverrideEditor(data.latest);
          showOverridesError('This paper was updated elsewhere. The latest version has been loaded; review and save again.');
        } else {
          showOverridesError(data.error || 'This paper was updated elsewhere. Refresh to load the latest version.');
        }
        return;
      }
      if (!res.ok) {
        showOverridesError(data.error || 'Could not save paper info edits.');
        return;
      }
      originalData = data;
      fillForm(data);
      closeMetadataEditor({ force: true });
      if (typeof showAppNotice === 'function') {
        showAppNotice('Personal paper info saved.', { type: 'success' });
      }
    } catch (err) {
      console.error(err);
      showOverridesError('Could not save paper info edits. Check your connection.');
    } finally {
      if (saveOverridesBtn) {
        saveOverridesBtn.disabled = false;
        saveOverridesBtn.textContent = 'Save paper info';
      }
    }
  });
}

if (resetAllOverridesBtn && typeof resetAllOverridesBtn.addEventListener === 'function') {
  resetAllOverridesBtn.addEventListener('click', async () => {
    if (!originalData) return;
    resetAllOverridesBtn.disabled = true;
    resetAllOverridesBtn.textContent = 'Resetting…';
    try {
      const resetBody = {};
      if (Number.isSafeInteger(originalData.metadataOverrideVersion) && originalData.metadataOverrideVersion >= 0) {
        resetBody.expectedOverrideVersion = originalData.metadataOverrideVersion;
      }
      if (originalData.updatedAt) {
        resetBody.expectedUpdatedAt = originalData.updatedAt;
      }
      const res = await csrfFetch(`/api/papers/${paperEntryId}/metadata-overrides`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(resetBody)
      });
      if (typeof handleUnauthorized === 'function' && handleUnauthorized(res)) return;
      const data = await res.json().catch(() => ({}));
      if (res.status === 409 && data.code === 'METADATA_EDIT_CONFLICT') {
        if (data.latest && typeof data.latest === 'object') {
          originalData = data.latest;
          fillForm(data.latest);
          populateOverrideEditor(data.latest);
          showOverridesError('This paper was updated elsewhere. The latest version has been loaded; review and try again.');
        } else {
          showOverridesError(data.error || 'This paper was updated elsewhere. Refresh to load the latest version.');
        }
        return;
      }
      if (!res.ok) {
        showOverridesError(data.error || 'Could not reset paper info.');
        return;
      }
      originalData = data;
      fillForm(data);
      closeMetadataEditor({ force: true });
      if (typeof showAppNotice === 'function') {
        showAppNotice('Restored original paper details.', { type: 'success' });
      }
    } catch (err) {
      console.error(err);
      showOverridesError('Could not reset paper info. Check your connection.');
    } finally {
      resetAllOverridesBtn.disabled = false;
      resetAllOverridesBtn.textContent = 'Reset all to original';
    }
  });
}

if (typeof window.addEventListener === 'function') {
  window.addEventListener('beforeunload', e => {
    if (isOverridesDirty()) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
}


/* ---- Delete flow ---- */

deleteBtn.addEventListener('click', () => {
  deleteModal.hidden = false;
});


document.querySelectorAll('[data-close-modal]').forEach(btn => {
  btn.addEventListener('click', () => {
    deleteModal.hidden = true;
  });
});


deleteModal.addEventListener('click', (e) => {
  if (e.target === deleteModal) {
    deleteModal.hidden = true;
  }
});


confirmDeleteBtn.addEventListener('click', async () => {
  confirmDeleteBtn.disabled = true;
  confirmDeleteBtn.textContent = 'Removing…';

  try {
    const res = await csrfFetch(
      `/api/papers/${paperEntryId}`,
      {
        method: 'DELETE'
      }
    );

    if (!res.ok) {
      if (typeof handleUnauthorized === 'function' && handleUnauthorized(res)) return;
      const data = await res.json();

      showError(
        data.error ||
        'Could not remove the paper.'
      );

      deleteModal.hidden = true;

      return;
    }

    window.location.href = 'dashboard.html';

  } catch (err) {
    console.error(err);

    showError(
      'Could not remove the paper. Check your connection.'
    );

    deleteModal.hidden = true;

  } finally {
    confirmDeleteBtn.disabled = false;
    confirmDeleteBtn.textContent = 'Yes, remove it';
  }
});


/* ---- Auth check ---- */

async function loadUser() {
  const res = await fetch('/api/auth/me');
  const data = await res.json();

  if (!data.isAuthenticated) {
    window.location.href = '/';
    return;
  }

  const userNameEl =
    document.getElementById('user-name');

  userNameEl.textContent =
    'Welcome back, ';

  const nameStrong =
    document.createElement('strong');

  nameStrong.textContent =
    data.user.name;

  userNameEl.appendChild(nameStrong);

  const avatar =
    document.getElementById('user-avatar');

  if (data.user.profileImage) {
    avatar.src =
      data.user.profileImage;

    avatar.alt =
      data.user.name;

    avatar.hidden =
      false;
  }
}


document.getElementById('logout-btn').addEventListener('click', async () => {
  if (!await signOut()) return;
  window.location.href = 'index.html';
});


loadUser();
loadPaper();
