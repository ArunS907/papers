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

let originalData = null;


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
 * Mobile-only disclosure for unusually long author lists.
 *
 * Important:
 * - authorInput always contains the complete saved author metadata.
 * - desktop always displays the complete author list.
 * - mobile CSS may visually collapse very long lists.
 * - if a lightweight/non-browser DOM does not support the presentation
 *   enhancement, metadata rendering still proceeds normally.
 */
function updateAuthorDisclosure(authorText) {
  const value = String(authorText || '');

  const authorCount = value
    .split(',')
    .map(name => name.trim())
    .filter(Boolean)
    .length;

  const shouldCollapse =
    value.length > 150 ||
    authorCount > 6;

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
    shouldCollapse
  );

  setClass(
    authorInput,
    'authors-expanded',
    false
  );

  authorToggleBtn.hidden =
    !shouldCollapse;

  if (typeof authorToggleBtn.setAttribute === 'function') {
    authorToggleBtn.setAttribute(
      'aria-expanded',
      'false'
    );
  }

  authorToggleBtn.textContent =
    'Show all authors';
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

function fillForm(data) {
  AcademicVisuals.renderDetails(document.getElementById('academic-metadata'), data);
  titleInput.textContent = data.title;

  /*
   * Preserve and render the complete academic author metadata literally.
   * The optional mobile disclosure only changes its visual presentation.
   */
  authorInput.textContent = data.author;

  updateAuthorDisclosure(data.author);

  pubdateInput.value = data.publicationDate || '';

  categoryInput.value = data.category;

  statusInput.value = data.readingStatus;

  renderMetadataLink(doiInput, data.doi, doiLink(data.doi));

  tagsInput.value = (data.tags || []).join(', ');

  renderMetadataLink(urlInput, data.url, savedUrlLink(data.url));

  abstractInput.value = data.abstract || '';

  document.getElementById('mobile-abstract').textContent =
    data.abstract || 'No abstract available.';

  notesInput.value = data.notes || '';

  shelfmarkTag.textContent = data.category;

  const added = data.dateAdded
    ? new Date(data.dateAdded).toLocaleDateString()
    : '—';

  const read = data.dateRead
    ? new Date(data.dateRead).toLocaleDateString()
    : null;

  datesFootnote.textContent = read
    ? `Added ${added} · Completed ${read}`
    : `Added ${added}`;
}


function setEditing(isEditing) {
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
