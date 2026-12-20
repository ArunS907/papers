let categories = [];
let activeCategory = null; // { name, icon } currently being edited
let deleteTargetName = null;
let deleteDialogTrigger = null;
const MAX_CATEGORY_LENGTH = 80;

const categoryListEl = document.getElementById("category-list");
const emptyStateEl = document.getElementById("empty-state");
const categorySearch = document.getElementById('category-search');
const categorySort = document.getElementById('category-sort');
categorySearch.addEventListener('input', renderCategories);
categorySort.addEventListener('change', renderCategories);

const editModal = document.getElementById("edit-category-modal");
const editNameInput = document.getElementById("edit-category-name-input");
const editIconGrid = document.getElementById("edit-icon-picker-grid");
const editCancelBtn = document.getElementById("edit-cancel-btn");
const editSaveBtn = document.getElementById("edit-save-btn");
const editErrorNote = document.getElementById("edit-error-note");
const addCategoryBtn = document.getElementById('add-category-btn');
const editTitle = document.getElementById('edit-category-title');
let categoryDialogTrigger = addCategoryBtn;

const deleteModal = document.getElementById("delete-category-modal");
const deleteNameEl = document.getElementById("delete-category-name");
const deleteReplacementWrap = document.getElementById("delete-replacement-wrap");
const deleteReplacementSelect = document.getElementById("delete-replacement-select");
const deleteReplacementInput = document.getElementById("delete-replacement-input");
const deleteErrorNote = document.getElementById("delete-error-note");
const confirmDeleteBtn = document.getElementById("confirm-delete-category-btn");

const ROW_INK = "#2f3b33";      // dark ink for controls sitting on the cream card
const DANGER_INK = "#a13a35";

document.querySelectorAll("[data-close-modal]").forEach(btn => {
  btn.addEventListener("click", () => {
    closeCategoryEditor();
    closeDeleteModal();
  });
});
[editModal, deleteModal].forEach(modal => {
  modal.addEventListener("click", (e) => {
    if (e.target === modal) {
      if (modal === editModal) closeCategoryEditor();
      else closeDeleteModal();
    }
  });
});
function closeCategoryEditor(){
  if (editSaveBtn.disabled) return;
  editModal.hidden = true;
  categoryDialogTrigger.focus();
}
function closeDeleteModal(){
  if (confirmDeleteBtn && confirmDeleteBtn.disabled) return;
  deleteModal.hidden = true;
  deleteTargetName = null;
  if (deleteDialogTrigger && typeof deleteDialogTrigger.focus === 'function') {
    deleteDialogTrigger.focus();
  }
  deleteDialogTrigger = null;
}
editCancelBtn.addEventListener('click', closeCategoryEditor);
addCategoryBtn.addEventListener('click', () => openEditFor(null, addCategoryBtn));
editNameInput.addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); editSaveBtn.click(); }
});
editModal.addEventListener('keydown', e => {
  if (e.key === 'Escape') { e.preventDefault(); closeCategoryEditor(); }
  if (e.key === 'Tab') {
    const controls = [...editModal.querySelectorAll('button:not(:disabled), input:not(:disabled)')];
    const first = controls[0], last = controls[controls.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
});

function renderRow(cat){
  const row = document.createElement("div");
  row.className = "paper-row";
  const accent = colorFor(cat.name);
  row.style.setProperty("--accent", accent);

  const main = document.createElement("div");
  main.className = "paper-row-main";
  main.style.display = "flex";
  main.style.alignItems = "center";
  main.style.gap = "0.6rem";

  const icon = document.createElement("i");
  icon.className = `ti ${tiClassForIconId(cat.icon)}`;
  icon.style.color = accent;
  icon.style.fontSize = "1.1rem";
  icon.setAttribute("aria-hidden", "true");

  const title = document.createElement("span");
  title.className = "paper-row-title";
  title.style.margin = "0";
  title.textContent = cat.name;

  main.appendChild(icon);
  main.appendChild(title);

  const actions = document.createElement("div");
  actions.className = 'category-actions-desktop';
  actions.style.display = "flex";
  actions.style.gap = "0.5rem";

  const editBtn = document.createElement("button");
  editBtn.type = "button";
  editBtn.className = "btn-ghost icon-btn";
  editBtn.style.borderColor = ROW_INK;
  editBtn.style.color = ROW_INK;
  editBtn.setAttribute("aria-label", `Edit ${cat.name}`);
  editBtn.innerHTML = `<i class="ti ti-pencil" aria-hidden="true"></i>`;
  editBtn.addEventListener("click", () => openEditFor(cat, editBtn));

  const deleteBtn = document.createElement("button");
  deleteBtn.type = "button";
  deleteBtn.className = "btn-ghost icon-btn";
  deleteBtn.style.borderColor = DANGER_INK;
  deleteBtn.style.color = DANGER_INK;
  deleteBtn.setAttribute("aria-label", `Remove ${cat.name}`);
  deleteBtn.innerHTML = `<i class="ti ti-trash" aria-hidden="true"></i>`;
  deleteBtn.addEventListener("click", () => openDeleteConfirm(cat.name, deleteBtn));

  actions.appendChild(editBtn);
  actions.appendChild(deleteBtn);

  row.appendChild(main);
  row.appendChild(actions);
  const menu = document.createElement('details');
  menu.className = 'category-actions-mobile';
  const toggle = document.createElement('summary');
  toggle.textContent = '⋮';
  toggle.setAttribute('aria-label', `Actions for ${cat.name}`);
  const choices = document.createElement('div');
  choices.className = 'category-action-choices';
  const edit = document.createElement('button');
  edit.type = 'button';
  edit.textContent = 'Edit category';
  edit.addEventListener('click', () => { menu.open = false; openEditFor(cat, toggle); });
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'category-delete-action';
  remove.textContent = 'Delete category';
  remove.addEventListener('click', () => { menu.open = false; openDeleteConfirm(cat.name, toggle); });
  choices.append(edit, remove);
  menu.append(toggle, choices);
  menu.addEventListener('toggle', () => {
    if (!menu.open) return;
    document.querySelectorAll('.category-actions-mobile').forEach(other => { if (other !== menu) other.open = false; });
    const rect = toggle.getBoundingClientRect();
    const bottom = window.innerHeight;
    const above = Math.max(0, rect.top - 8);
    const below = Math.max(0, bottom - rect.bottom - 8);
    const openAbove = below < choices.scrollHeight && above > below;
    menu.setAttribute('data-open-above', String(openAbove));
    choices.style.maxHeight = `${openAbove ? above : below}px`;
  });
  menu.addEventListener('keydown', e => {
    if (e.key === 'Escape') { menu.open = false; toggle.focus(); e.stopPropagation(); }
  });
  row.appendChild(menu);
  return row;
}

document.addEventListener('click', e => {
  document.querySelectorAll('.category-actions-mobile').forEach(menu => {
    if (!menu.contains(e.target)) menu.open = false;
  });
});
deleteModal.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    e.preventDefault();
    closeDeleteModal();
    return;
  }
  if (e.key === 'Tab') {
    const controls = [...deleteModal.querySelectorAll('button:not(:disabled), select:not(:disabled), input:not(:disabled)')]
      .filter(el => !el.hidden && el.closest('[hidden]') === null);
    if (!controls.length) return;
    const first = controls[0], last = controls[controls.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
});

function renderCategories(){
  const query = categorySearch.value.trim().toLowerCase();
  const direction = categorySort.value === 'desc' ? -1 : 1;
  const visible = categories.filter(cat => cat.name.toLowerCase().includes(query))
    .sort((a, b) => direction * a.name.localeCompare(b.name));
  categoryListEl.replaceChildren(...visible.map(renderRow));
  emptyStateEl.textContent = categories.length ? 'No matching categories.' : 'No categories yet. Add one to start organizing your library.';
  emptyStateEl.style.display = visible.length ? 'none' : 'block';
}

function openEditFor(cat, trigger = addCategoryBtn){
  activeCategory = cat;
  categoryDialogTrigger = trigger;
  editTitle.textContent = cat ? 'Edit category' : 'Add category';
  editSaveBtn.textContent = cat ? 'Save changes' : 'Add category';
  editErrorNote.style.display = "none";
  editNameInput.value = cat ? cat.name : '';
  const picker = renderIconPicker(editIconGrid, cat ? cat.icon : null);
  editIconGrid._picker = picker;
  editModal.hidden = false;
  editNameInput.focus();
}

editSaveBtn.addEventListener("click", async () => {
  if (editSaveBtn.disabled) return;
  const newName = editNameInput.value.trim();
  if (!newName) {
    editErrorNote.textContent = "Category name can't be empty.";
    editErrorNote.style.display = "block";
    return;
  }
  if (newName.length > MAX_CATEGORY_LENGTH) {
    editErrorNote.textContent = `Category name must be ${MAX_CATEGORY_LENGTH} characters or fewer.`;
    editErrorNote.style.display = "block";
    return;
  }
  if (/[\u0000-\u001f\u007f]/u.test(editNameInput.value)) {
    editErrorNote.textContent = 'Category name contains invalid characters.';
    editErrorNote.style.display = "block";
    return;
  }

  const picker = editIconGrid._picker;
  const chosenIcon = (picker && picker.getSelected()) || (activeCategory && activeCategory.icon) || 'bookmark';
  const duplicate = categories.some(cat =>
    cat.name.toLowerCase() === newName.toLowerCase() &&
    (!activeCategory || cat.name !== activeCategory.name)
  );
  if (duplicate) {
    editErrorNote.textContent = activeCategory
      ? 'A category with that name already exists.'
      : 'That category already exists. Edit it from the list.';
    editErrorNote.style.display = 'block';
    return;
  }

  editSaveBtn.disabled = true;
  editSaveBtn.textContent = "Saving…";

  try {
    if (!activeCategory) {
      if (!await saveCategoryIcon(newName, chosenIcon)) {
        editErrorNote.textContent = 'Could not add the category. Please try again.';
        editErrorNote.style.display = 'block';
        return;
      }
      editModal.hidden = true;
      await loadCategories();
      addCategoryBtn.focus();
      return;
    }
    const res = await csrfFetch(`/api/categories/${encodeURIComponent(activeCategory.name)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newName, icon: chosenIcon })
    });
    if (typeof handleUnauthorized === 'function' && handleUnauthorized(res)) return;
    const data = await res.json();
    if (!res.ok) {
      editErrorNote.textContent = data.error || "Could not save changes.";
      editErrorNote.style.display = "block";
      return;
    }
    editModal.hidden = true;
    activeCategory = null;
    await loadCategories();
    addCategoryBtn.focus();
  } catch (err) {
    console.error(err);
    editErrorNote.textContent = "Could not save changes. Check your connection.";
    editErrorNote.style.display = "block";
  } finally {
    editSaveBtn.disabled = false;
    editSaveBtn.textContent = activeCategory ? 'Save changes' : 'Add category';
  }
});

function openDeleteConfirm(name, trigger = document.activeElement){
  deleteTargetName = name;
  deleteDialogTrigger = trigger;
  deleteNameEl.textContent = name;
  if (deleteReplacementWrap) deleteReplacementWrap.hidden = true;
  if (deleteReplacementSelect) deleteReplacementSelect.innerHTML = "";
  if (deleteReplacementInput) {
    deleteReplacementInput.value = "";
    deleteReplacementInput.hidden = true;
  }
  if (deleteErrorNote) {
    deleteErrorNote.textContent = "";
    deleteErrorNote.style.display = "none";
  }
  deleteModal.hidden = false;
  if (confirmDeleteBtn && typeof confirmDeleteBtn.focus === 'function') {
    confirmDeleteBtn.focus();
  }
}

function showDeleteReplacementPicker(excludedName, message) {
  const others = categories
    .map(c => c.name)
    .filter(n => n !== excludedName)
    .sort((a, b) => a.localeCompare(b));

  if (deleteReplacementWrap) deleteReplacementWrap.hidden = false;
  if (deleteReplacementSelect) {
    deleteReplacementSelect.innerHTML = "";
    others.forEach(n => {
      const opt = document.createElement("option");
      opt.value = n;
      opt.textContent = n;
      deleteReplacementSelect.appendChild(opt);
    });
    const customOpt = document.createElement("option");
    customOpt.value = "__custom__";
    customOpt.textContent = "New category…";
    deleteReplacementSelect.appendChild(customOpt);
    deleteReplacementSelect.value = others.length ? others[0] : "__custom__";
  }
  if (deleteReplacementInput) {
    deleteReplacementInput.hidden = others.length > 0;
    if (others.length === 0) deleteReplacementInput.focus();
  }
  if (deleteErrorNote) {
    deleteErrorNote.textContent = message;
    deleteErrorNote.style.display = "block";
  }
}

if (deleteReplacementSelect) {
  deleteReplacementSelect.addEventListener("change", () => {
    if (!deleteReplacementInput) return;
    const isCustom = deleteReplacementSelect.value === "__custom__";
    deleteReplacementInput.hidden = !isCustom;
    if (isCustom) deleteReplacementInput.focus();
  });
}

confirmDeleteBtn.addEventListener("click", async () => {
  if (!deleteTargetName || confirmDeleteBtn.disabled) return;
  let replacementCategory;
  if (deleteReplacementWrap && !deleteReplacementWrap.hidden) {
    const selected = deleteReplacementSelect ? deleteReplacementSelect.value : "__custom__";
    replacementCategory = selected === "__custom__"
      ? (deleteReplacementInput ? deleteReplacementInput.value.trim() : "")
      : selected;
    if (!replacementCategory || replacementCategory.toLowerCase() === deleteTargetName.toLowerCase()) {
      if (deleteErrorNote) {
        deleteErrorNote.textContent = "Choose a different non-empty replacement category.";
        deleteErrorNote.style.display = "block";
      }
      return;
    }
    if (replacementCategory.length > MAX_CATEGORY_LENGTH) {
      if (deleteErrorNote) {
        deleteErrorNote.textContent = `Replacement category must be ${MAX_CATEGORY_LENGTH} characters or fewer.`;
        deleteErrorNote.style.display = "block";
      }
      return;
    }
  }

  confirmDeleteBtn.disabled = true;
  confirmDeleteBtn.textContent = "Removing…";
  let shouldClose = false;

  try {
    const fetchOpts = { method: "DELETE" };
    if (replacementCategory) {
      fetchOpts.headers = { "Content-Type": "application/json" };
      fetchOpts.body = JSON.stringify({ replacementCategory });
    }
    const res = await csrfFetch(`/api/categories/${encodeURIComponent(deleteTargetName)}`, fetchOpts);
    if (typeof handleUnauthorized === 'function' && handleUnauthorized(res)) return;
    const data = await res.json().catch(() => ({}));

    if (res.status === 409 && data.code === "CATEGORY_IN_USE") {
      showDeleteReplacementPicker(deleteTargetName, data.error || "Choose a replacement category before deleting.");
      return;
    }
    if (!res.ok) {
      if (deleteErrorNote) {
        deleteErrorNote.textContent = data.error || "Could not remove this category. Please try again.";
        deleteErrorNote.style.display = "block";
      }
      return;
    }
    shouldClose = true;
  } catch (err) {
    console.error(err);
    if (deleteErrorNote) {
      deleteErrorNote.textContent = "Could not remove this category. Check your connection.";
      deleteErrorNote.style.display = "block";
    }
  } finally {
    confirmDeleteBtn.disabled = false;
    confirmDeleteBtn.textContent = "Yes, remove it";
    if (shouldClose) {
      closeDeleteModal();
      await loadCategories();
    }
  }
});

async function loadCategories(){
  try {
    const res = await fetch('/api/categories');
    if (typeof handleUnauthorized === 'function' && handleUnauthorized(res)) return;
    if (!res.ok) throw new Error('Failed to load categories');
    categories = await res.json();
    renderCategories();
  } catch (err) {
    console.error(err);
    emptyStateEl.textContent = "Couldn't load your categories. Please refresh.";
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
  await loadCategories();
}

init();
