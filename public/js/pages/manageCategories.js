let categories = [];
let activeCategory = null; // { name, icon } currently being edited
let deleteTargetName = null;

const categoryListEl = document.getElementById("category-list");
const emptyStateEl = document.getElementById("empty-state");
const categorySearch = document.getElementById('category-search');
const categorySort = document.getElementById('category-sort');
const categoryMobile = matchMedia('(max-width: 600px)');
categorySearch.addEventListener('input', renderCategories);
categorySort.addEventListener('change', renderCategories);
categoryMobile.addEventListener('change', renderCategories);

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
const confirmDeleteBtn = document.getElementById("confirm-delete-category-btn");

const ROW_INK = "#2f3b33";      // dark ink for controls sitting on the cream card
const DANGER_INK = "#a13a35";

document.querySelectorAll("[data-close-modal]").forEach(btn => {
  btn.addEventListener("click", () => {
    closeCategoryEditor();
    deleteModal.hidden = true;
  });
});
[editModal, deleteModal].forEach(modal => {
  modal.addEventListener("click", (e) => {
    if (e.target === modal) {
      if (modal === editModal) closeCategoryEditor();
      else modal.hidden = true;
    }
  });
});
function closeCategoryEditor(){
  if (editSaveBtn.disabled) return;
  editModal.hidden = true;
  categoryDialogTrigger.focus();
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
  deleteBtn.addEventListener("click", () => openDeleteConfirm(cat.name));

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
  remove.addEventListener('click', () => { menu.open = false; openDeleteConfirm(cat.name); confirmDeleteBtn.focus(); });
  choices.append(edit, remove);
  menu.append(toggle, choices);
  menu.addEventListener('toggle', () => {
    if (!menu.open) return;
    document.querySelectorAll('.category-actions-mobile').forEach(other => { if (other !== menu) other.open = false; });
    const rect = toggle.getBoundingClientRect();
    const nav = document.querySelector('.mobile-bottom-nav');
    const bottom = nav ? Math.min(window.innerHeight, nav.getBoundingClientRect().top) : window.innerHeight;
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
  if (e.key === 'Escape') deleteModal.hidden = true;
});

function renderCategories(){
  const query = categoryMobile.matches ? categorySearch.value.trim().toLowerCase() : '';
  const direction = categoryMobile.matches && categorySort.value === 'desc' ? -1 : 1;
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

  const picker = editIconGrid._picker;
  const chosenIcon = (picker && picker.getSelected()) || (activeCategory && activeCategory.icon) || 'bookmark';
  if (!activeCategory && categories.some(cat => cat.name.toLowerCase() === newName.toLowerCase())) {
    editErrorNote.textContent = 'That category already exists. Edit it from the list.';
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

function openDeleteConfirm(name){
  deleteTargetName = name;
  deleteNameEl.textContent = name;
  deleteModal.hidden = false;
}

confirmDeleteBtn.addEventListener("click", async () => {
  if (!deleteTargetName) return;
  confirmDeleteBtn.disabled = true;
  confirmDeleteBtn.textContent = "Removing…";
  try {
    const res = await csrfFetch(`/api/categories/${encodeURIComponent(deleteTargetName)}`, {
      method: "DELETE"
    });
    if (!res.ok) {
      alert("Could not remove this category. Please try again.");
    }
  } catch (err) {
    console.error(err);
    alert("Could not remove this category. Check your connection.");
  } finally {
    confirmDeleteBtn.disabled = false;
    confirmDeleteBtn.textContent = "Yes, remove it";
    deleteModal.hidden = true;
    deleteTargetName = null;
    await loadCategories();
  }
});

async function loadCategories(){
  try {
    const res = await fetch('/api/categories');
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
