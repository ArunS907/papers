const SEED_CATEGORIES = [
  { name: 'Biology', icon: 'leaf' },
  { name: 'Chemistry', icon: 'flask' },
  { name: 'Physics', icon: 'atom' },
  { name: 'Computer Science', icon: 'cpu' },
  { name: 'Mathematics', icon: 'square-root' },
  { name: 'Statistics', icon: 'chart-bar' },
  { name: 'Neuroscience', icon: 'brain' },
  { name: 'Psychology', icon: 'mood-smile' },
  { name: 'Medicine', icon: 'stethoscope' },
  { name: 'Genetics', icon: 'dna' },
  { name: 'Astronomy', icon: 'telescope' },
  { name: 'Astrophysics', icon: 'telescope' },
  { name: 'Cosmology', icon: 'planet' },
  { name: 'Economics', icon: 'currency-dollar' },
  { name: 'Sociology', icon: 'users' },
  { name: 'Political Science', icon: 'flag' },
  { name: 'Law', icon: 'gavel' },
  { name: 'Philosophy', icon: 'bulb' },
  { name: 'History', icon: 'history' },
  { name: 'Linguistics', icon: 'language' },
  { name: 'Environmental Science', icon: 'trees' },
  { name: 'Earth Science', icon: 'mountain' },
  { name: 'Engineering', icon: 'tool' },
  { name: 'Materials Science', icon: 'cube' },
  { name: 'Education', icon: 'school' },
  { name: 'Anthropology', icon: 'world' },
  { name: 'Literature', icon: 'book' },
  { name: 'Art & Design', icon: 'palette' }
];

const ICON_LIBRARY = [
  { id: 'flask', ti: 'ti-flask', label: 'Flask' },
  { id: 'atom', ti: 'ti-atom', label: 'Atom' },
  { id: 'dna', ti: 'ti-dna', label: 'DNA' },
  { id: 'brain', ti: 'ti-brain', label: 'Brain' },
  { id: 'telescope', ti: 'ti-telescope', label: 'Telescope' },
  { id: 'microscope', ti: 'ti-microscope', label: 'Microscope' },
  { id: 'calculator', ti: 'ti-calculator', label: 'Calculator' },
  { id: 'square-root', ti: 'ti-square-root', label: 'Math' },
  { id: 'world', ti: 'ti-world', label: 'World' },
  { id: 'planet', ti: 'ti-planet', label: 'Planet' },
  { id: 'gavel', ti: 'ti-gavel', label: 'Law' },
  { id: 'palette', ti: 'ti-palette', label: 'Art' },
  { id: 'cpu', ti: 'ti-cpu', label: 'CPU' },
  { id: 'leaf', ti: 'ti-leaf', label: 'Leaf' },
  { id: 'trees', ti: 'ti-trees', label: 'Trees' },
  { id: 'mountain', ti: 'ti-mountain', label: 'Mountain' },
  { id: 'heart', ti: 'ti-heart', label: 'Heart' },
  { id: 'heartbeat', ti: 'ti-heartbeat', label: 'Heartbeat' },
  { id: 'stethoscope', ti: 'ti-stethoscope', label: 'Medicine' },
  { id: 'bug', ti: 'ti-bug', label: 'Bug' },
  { id: 'virus', ti: 'ti-virus', label: 'Virus' },
  { id: 'vaccine', ti: 'ti-vaccine', label: 'Vaccine' },
  { id: 'history', ti: 'ti-history', label: 'History' },
  { id: 'language', ti: 'ti-language', label: 'Language' },
  { id: 'chart-bar', ti: 'ti-chart-bar', label: 'Chart' },
  { id: 'chart-line', ti: 'ti-chart-line', label: 'Trend' },
  { id: 'currency-dollar', ti: 'ti-currency-dollar', label: 'Economics' },
  { id: 'building-bank', ti: 'ti-building-bank', label: 'Bank' },
  { id: 'book', ti: 'ti-book', label: 'Book' },
  { id: 'books', ti: 'ti-books', label: 'Books' },
  { id: 'school', ti: 'ti-school', label: 'School' },
  { id: 'users', ti: 'ti-users', label: 'People' },
  { id: 'flag', ti: 'ti-flag', label: 'Flag' },
  { id: 'pencil', ti: 'ti-pencil', label: 'Pencil' },
  { id: 'tool', ti: 'ti-tool', label: 'Tool' },
  { id: 'cube', ti: 'ti-cube', label: 'Cube' },
  { id: 'bulb', ti: 'ti-bulb', label: 'Idea' },
  { id: 'mood-smile', ti: 'ti-mood-smile', label: 'Psychology' },
  { id: 'scale', ti: 'ti-scale', label: 'Scale' },
  { id: 'color-swatch', ti: 'ti-color-swatch', label: 'Design' },
  { id: 'bookmark', ti: 'ti-bookmark', label: 'Bookmark (default)' }
];

const ACCENT_PALETTE = ['#B5615B', '#6B8F71', '#3E6E7E', '#7A6C8F', '#AD8A4E', '#4E7A8C', '#8C5E4E', '#5E8C6E'];

function colorFor(category) {
  let hash = 0;
  for (let i = 0; i < category.length; i++) hash += category.charCodeAt(i);
  return ACCENT_PALETTE[hash % ACCENT_PALETTE.length];
}

function iconIdFor(category, categoryIconMap) {
  const key = category.trim().toLowerCase();
  if (categoryIconMap[key]) return categoryIconMap[key];
  const seed = SEED_CATEGORIES.find(s => s.name.toLowerCase() === key);
  return seed ? seed.icon : 'bookmark';
}

function tiClassForIconId(iconId) {
  const found = ICON_LIBRARY.find(i => i.id === iconId);
  return found ? found.ti : 'ti-bookmark';
}

function statusIconClass(status) {
  const map = {
    'to-read': 'ti-circle',
    'in-progress': 'ti-clock',
    'completed': 'ti-circle-check',
    'dnf': 'ti-circle-x',
    'dropped': 'ti-circle-minus'
  };
  return map[status] || 'ti-circle';
}

function statusLabel(status) {
  const map = {
    'to-read': 'To read',
    'in-progress': 'In progress',
    'completed': 'Completed',
    'dnf': 'DNF',
    'dropped': 'Dropped'
  };
  return map[status] || 'To read';
}

function needsExpand(p) {
  // Offer the desktop disclosure conservatively; complete text stays in the DOM.
  return p.title.length > 40 || p.author.length > 20;
}

async function loadCategoryIconMap() {
  try {
    const res = await fetch('/api/categories');
    if (!res.ok) return {};
    const list = await res.json();
    const map = {};
    list.forEach(c => { map[c.name.toLowerCase()] = c.icon; });
    return map;
  } catch (err) {
    console.error('loadCategoryIconMap error:', err);
    return {};
  }
}

async function saveCategoryIcon(name, icon) {
  try {
    const res = await csrfFetch('/api/categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, icon })
    });
    return res.ok;
  } catch (err) {
    console.error('saveCategoryIcon error:', err);
    return false;
  }
}

async function syncCategoriesFromPapers(papers, categoryIconMap) {
  const usedCategories = [...new Set(papers.map(p => p.category))];
  for (const cat of usedCategories) {
    const key = cat.toLowerCase();
    if (!categoryIconMap[key]) {
      const icon = iconIdFor(cat, categoryIconMap);
      const ok = await saveCategoryIcon(cat, icon);
      if (ok) categoryIconMap[key] = icon;
    }
  }
}

// The whole card is an editorial cover. Personal categories remain on the
// shelves/details, independently of the academic pill and illustration.
function coverAuthor(author) {
  // The frontend's author string is comma-separated; preserve the source value.
  const names = typeof author === 'string' ? author.split(',').map(name => name.trim()).filter(Boolean) : [];
  return names.length > 1 ? `${names[0]} et al.` : names[0] || '';
}

function renderPaperCard(p, categoryIconMap) {
  const accent = colorFor(p.category);
  const iconId = iconIdFor(p.category, categoryIconMap);

  const card = document.createElement('article');
  card.className = `paper-card academic-paper academic-${AcademicVisuals.getAcademicVisual(p).domainKey}`;
  card.appendChild(AcademicVisuals.renderArtwork(p));

  const catRow = document.createElement('div');
  catRow.className = 'card-category-row';
  catRow.hidden = true;
  const categoryIcon = document.createElement('i');
  categoryIcon.className = `ti ${tiClassForIconId(iconId)}`;
  categoryIcon.style.color = accent;
  categoryIcon.setAttribute('aria-hidden', 'true');
  const categoryLabel = document.createElement('span');
  categoryLabel.className = 'card-category-label';
  categoryLabel.style.color = accent;
  categoryLabel.textContent = p.category;
  catRow.append(categoryIcon, categoryLabel);
  card.appendChild(catRow);

  const body = document.createElement('div');
  body.className = 'paper-card-body';

  const title = document.createElement('h4');
  title.className = 'paper-title';
  const detailsLink = document.createElement('a');
  detailsLink.className = 'paper-details-link';
  detailsLink.href = `paper-details.html?id=${encodeURIComponent(p.id)}`;
  detailsLink.textContent = p.title;
  title.appendChild(detailsLink);

  const author = document.createElement('p');
  author.className = 'paper-author';
  author.textContent = coverAuthor(p.author);

  const showExpand = needsExpand(p);
  if (showExpand) {
    title.classList.add('clamp-2');
    author.classList.add('clamp-1');
  }
  body.appendChild(title);
  body.appendChild(author);
  card.appendChild(body);

  const meta = document.createElement('div');
  meta.className = 'paper-meta';
  const dateText = p.publicationDate || (p.dateAdded ? new Date(p.dateAdded).getFullYear() : '');
  const date = document.createElement('span');
  date.className = 'cover-year';
  date.textContent = String(dateText).match(/\b\d{4}\b/)?.[0] || String(dateText);
  const status = document.createElement('span');
  status.className = 'status-badge';
  status.setAttribute('data-status', ['to-read', 'in-progress', 'completed', 'dnf', 'dropped'].includes(p.readingStatus) ? p.readingStatus : 'to-read');
  const statusIcon = document.createElement('i');
  statusIcon.className = `ti ${statusIconClass(p.readingStatus)}`;
  statusIcon.setAttribute('aria-hidden', 'true');
  status.append(statusIcon, ` ${statusLabel(p.readingStatus)}`);
  meta.append(date, status);
  card.appendChild(meta);

  const actions = document.createElement('div');
  actions.className = 'card-actions';
  const expandBtn = document.createElement('button');
  expandBtn.type = 'button';
  expandBtn.className = 'card-expand-btn';
  const chevron = document.createElement('i');
  chevron.className = 'ti ti-chevron-down';
  chevron.setAttribute('aria-hidden', 'true');
  expandBtn.appendChild(chevron);
  expandBtn.setAttribute('aria-label', 'Expand paper card');
  expandBtn.setAttribute('aria-expanded', 'false');

  if (showExpand) {
    expandBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const isExpanded = card.classList.toggle('expanded');
      title.classList.toggle('clamp-2', !isExpanded);
      author.classList.toggle('clamp-1', !isExpanded);
      chevron.className = isExpanded ? 'ti ti-chevron-up' : 'ti ti-chevron-down';
      expandBtn.setAttribute('aria-label', isExpanded ? 'Collapse paper card' : 'Expand paper card');
      expandBtn.setAttribute('aria-expanded', String(isExpanded));
    });
  } else {
    expandBtn.hidden = true;
    expandBtn.style.visibility = 'hidden';
    expandBtn.tabIndex = -1;
    expandBtn.setAttribute('aria-hidden', 'true');
  }

  actions.appendChild(expandBtn);
  card.appendChild(actions);

  card.appendChild(AcademicVisuals.renderCover(p));

  return card;
}

// preselectedId lets a caller (e.g. the category edit modal) open the
// picker with the category's current icon already highlighted.
function renderIconPicker(containerEl, preselectedId) {
  containerEl.innerHTML = '';
  let selected = preselectedId || null;
  const buttons = [];

  ICON_LIBRARY.forEach(iconDef => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'icon-tile' + (iconDef.id === preselectedId ? ' selected' : '');
    btn.setAttribute('aria-label', iconDef.label);
    btn.innerHTML = `<i class="ti ${iconDef.ti}" aria-hidden="true"></i>`;
    btn.addEventListener('click', () => {
      selected = iconDef.id;
      buttons.forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
    });
    buttons.push(btn);
    containerEl.appendChild(btn);
  });

  return { getSelected: () => selected };
}
