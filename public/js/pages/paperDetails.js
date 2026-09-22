const params = new URLSearchParams(window.location.search);
const paperEntryId = params.get('id');

const loadingNote = document.getElementById('loading-note');
const detailsForm = document.getElementById('details-form');
const errorNote = document.getElementById('error-note');
const shelfmarkTag = document.getElementById('shelfmark-tag');
const datesFootnote = document.getElementById('dates-footnote');

const titleInput = document.getElementById('title-input');
const authorInput = document.getElementById('author-input');
const pubdateInput = document.getElementById('pubdate-input');
const categoryInput = document.getElementById('category-input');
const statusInput = document.getElementById('status-input');
const doiInput = document.getElementById('doi-input');
const tagsInput = document.getElementById('tags-input');
const urlInput = document.getElementById('url-input');
const abstractInput = document.getElementById('abstract-input');
const notesInput = document.getElementById('notes-input');

const allFields = [
  titleInput, authorInput, pubdateInput, categoryInput, statusInput,
  doiInput, tagsInput, urlInput, abstractInput, notesInput
];

const editBtn = document.getElementById('edit-btn');
const saveBtn = document.getElementById('save-btn');
const cancelBtn = document.getElementById('cancel-btn');
const deleteBtn = document.getElementById('delete-btn');
const deleteModal = document.getElementById('delete-confirm-modal');
const confirmDeleteBtn = document.getElementById('confirm-delete-btn');

let originalData = null;

function showError(msg){
  errorNote.textContent = msg;
  errorNote.style.display = 'block';
}

function fillForm(data){
  titleInput.value = data.title;
  authorInput.value = data.author;
  pubdateInput.value = data.publicationDate || '';
  categoryInput.value = data.category;
  statusInput.value = data.readingStatus;
  doiInput.value = data.doi || '';
  tagsInput.value = (data.tags || []).join(', ');
  urlInput.value = data.url || '';
  abstractInput.value = data.abstract || '';
  notesInput.value = data.notes || '';

  shelfmarkTag.textContent = data.category;

  const added = data.dateAdded ? new Date(data.dateAdded).toLocaleDateString() : '—';
  const read = data.dateRead ? new Date(data.dateRead).toLocaleDateString() : null;
  datesFootnote.textContent = read
    ? `Added ${added} · Completed ${read}`
    : `Added ${added}`;
}

function setEditing(isEditing){
  allFields.forEach(f => { f.disabled = !isEditing; });
  editBtn.hidden = isEditing;
  saveBtn.hidden = !isEditing;
  cancelBtn.hidden = !isEditing;
}

async function loadPaper(){
  if (!paperEntryId) {
    loadingNote.textContent = 'No paper specified.';
    return;
  }
  try {
    const res = await fetch(`/api/papers/${paperEntryId}`);
    const data = await res.json();
    if (!res.ok) {
      loadingNote.style.display = 'none';
      showError(data.error || 'Could not load this paper.');
      return;
    }
    originalData = data;
    fillForm(data);
    loadingNote.hidden = true;
    detailsForm.hidden = false;
  } catch (err) {
    console.error(err);
    loadingNote.textContent = 'Could not load this paper. Check your connection.';
  }
}

editBtn.addEventListener('click', () => setEditing(true));

cancelBtn.addEventListener('click', () => {
  fillForm(originalData);
  setEditing(false);
  errorNote.style.display = 'none';
});

detailsForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  errorNote.style.display = 'none';

  const payload = {
    title: titleInput.value.trim(),
    author: authorInput.value.trim(),
    publicationDate: pubdateInput.value.trim(),
    category: categoryInput.value.trim(),
    readingStatus: statusInput.value,
    doi: doiInput.value.trim(),
    tags: tagsInput.value,
    url: urlInput.value.trim(),
    abstract: abstractInput.value.trim(),
    notes: notesInput.value.trim()
  };

  saveBtn.disabled = true;
  saveBtn.textContent = 'Saving…';

  try {
    const res = await fetch(`/api/papers/${paperEntryId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) {
      showError(data.error || 'Could not save changes.');
      return;
    }
    originalData = data;
    fillForm(data);
    setEditing(false);
  } catch (err) {
    console.error(err);
    showError('Could not save changes. Check your connection.');
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = 'Save changes';
  }
});

// ---- Delete flow ----
deleteBtn.addEventListener('click', () => { deleteModal.hidden = false; });
document.querySelectorAll('[data-close-modal]').forEach(btn => {
  btn.addEventListener('click', () => { deleteModal.hidden = true; });
});
deleteModal.addEventListener('click', (e) => {
  if (e.target === deleteModal) deleteModal.hidden = true;
});

confirmDeleteBtn.addEventListener('click', async () => {
  confirmDeleteBtn.disabled = true;
  confirmDeleteBtn.textContent = 'Removing…';
  try {
    const res = await fetch(`/api/papers/${paperEntryId}`, { method: 'DELETE' });
    if (!res.ok) {
      const data = await res.json();
      showError(data.error || 'Could not remove the paper.');
      deleteModal.hidden = true;
      return;
    }
    window.location.href = 'dashboard.html';
  } catch (err) {
    console.error(err);
    showError('Could not remove the paper. Check your connection.');
    deleteModal.hidden = true;
  } finally {
    confirmDeleteBtn.disabled = false;
    confirmDeleteBtn.textContent = 'Yes, remove it';
  }
});

// ---- Auth check (same pattern as dashboard.js) ----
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
  window.location.href = 'index.html';
});

loadUser();
loadPaper();