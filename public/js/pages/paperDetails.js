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
const tagsInput = document.getElementById('tags-input');
const urlInput = document.getElementById('url-input');
const abstractInput = document.getElementById('abstract-input');
const notesInput = document.getElementById('notes-input');
const abstractText = document.getElementById('mobile-abstract');
const abstractToggleBtn = document.getElementById('abstract-toggle-btn');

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
