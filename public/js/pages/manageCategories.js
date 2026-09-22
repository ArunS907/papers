let categories = [];
let activeCategory = null; // { name, icon } currently being edited
let deleteTargetName = null;

const categoryListEl = document.getElementById("category-list");
const emptyStateEl = document.getElementById("empty-state");

const editModal = document.getElementById("edit-category-modal");
const editNameInput = document.getElementById("edit-category-name-input");
const editIconGrid = document.getElementById("edit-icon-picker-grid");
const editCancelBtn = document.getElementById("edit-cancel-btn");
const editSaveBtn = document.getElementById("edit-save-btn");
const editErrorNote = document.getElementById("edit-error-note");

const deleteModal = document.getElementById("delete-category-modal");
const deleteNameEl = document.getElementById("delete-category-name");
const confirmDeleteBtn = document.getElementById("confirm-delete-category-btn");

const ROW_INK = "#2f3b33";      // dark ink for controls sitting on the cream card
const DANGER_INK = "#a13a35";

document.querySelectorAll("[data-close-modal]").forEach(btn => {
  btn.addEventListener("click", () => {
    editModal.hidden = true;
    deleteModal.hidden = true;
  });
});
[editModal, deleteModal].forEach(modal => {
  modal.addEventListener("click", (e) => {
    if (e.target === modal) modal.hidden = true;
  });
});
editCancelBtn.addEventListener("click", () => { editModal.hidden = true; });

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
  actions.style.display = "flex";
  actions.style.gap = "0.5rem";

  const editBtn = document.createElement("button");
  editBtn.type = "button";
  editBtn.className = "btn-ghost icon-btn";
  editBtn.style.borderColor = ROW_INK;
  editBtn.style.color = ROW_INK;
  editBtn.setAttribute("aria-label", `Edit ${cat.name}`);
  editBtn.innerHTML = `<i class="ti ti-pencil" aria-hidden="true"></i>`;
  editBtn.addEventListener("click", () => openEditFor(cat));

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
  return row;
}

function openEditFor(cat){
  activeCategory = cat;
  editErrorNote.style.display = "none";
  editNameInput.value = cat.name;
  const picker = renderIconPicker(editIconGrid, cat.icon);
  editIconGrid._picker = picker;
  editModal.hidden = false;
  editNameInput.focus();
}

editSaveBtn.addEventListener("click", async () => {
  if (!activeCategory) return;
  const newName = editNameInput.value.trim();
  if (!newName) {
    editErrorNote.textContent = "Category name can't be empty.";
    editErrorNote.style.display = "block";
    return;
  }

  const picker = editIconGrid._picker;
  const chosenIcon = (picker && picker.getSelected()) || activeCategory.icon;

  editSaveBtn.disabled = true;
  editSaveBtn.textContent = "Saving…";

  try {
    const res = await fetch(`/api/categories/${encodeURIComponent(activeCategory.name)}`, {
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
  } catch (err) {
    console.error(err);
    editErrorNote.textContent = "Could not save changes. Check your connection.";
    editErrorNote.style.display = "block";
  } finally {
    editSaveBtn.disabled = false;
    editSaveBtn.textContent = "Save changes";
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
    const res = await fetch(`/api/categories/${encodeURIComponent(deleteTargetName)}`, {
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
    categoryListEl.innerHTML = "";
    if (categories.length === 0) {
      emptyStateEl.style.display = "block";
      return;
    }
    emptyStateEl.style.display = "none";
    categories
      .sort((a, b) => a.name.localeCompare(b.name))
      .forEach(cat => categoryListEl.appendChild(renderRow(cat)));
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
  await fetch('/api/auth/logout', { method: 'POST' });
  window.location.href = 'index.html';
});

async function init(){
  await loadUser();
  await loadCategories();
}

init();