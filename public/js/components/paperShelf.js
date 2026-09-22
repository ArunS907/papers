// Shared "shelf" rendering component — groups papers by category and
// renders them as cards, with filter tabs. Used by dashboard.js (and later
// library.js) so the shelving logic isn't duplicated.

const CogniShelfUI = (() => {
  const CATEGORY_COLORS = {
    "Cognitive Neuroscience": { color: "#B5615B", code: "CN" },
    "Evolutionary Biology":  { color: "#6B8F71", code: "EB" },
    "Computer Science":      { color: "#3E6E7E", code: "CS" },
    "Philosophy":            { color: "#7A6C8F", code: "PH" }
  };
  const DEFAULT_COLOR = "#AD8A4E";

  function codeFor(category){
    if (CATEGORY_COLORS[category]) return CATEGORY_COLORS[category].code;
    const letters = category.replace(/[^a-zA-Z]/g, "").toUpperCase();
    return (letters.slice(0, 2) || "GN");
  }

  function colorFor(category){
    return CATEGORY_COLORS[category] ? CATEGORY_COLORS[category].color : DEFAULT_COLOR;
  }

  function allCategories(papers){
    const seen = [];
    papers.forEach(p => { if (!seen.includes(p.category)) seen.push(p.category); });
    const preset = ["Cognitive Neuroscience", "Evolutionary Biology", "Computer Science", "Philosophy"];
    const ordered = preset.filter(c => seen.includes(c));
    seen.forEach(c => { if (!ordered.includes(c)) ordered.push(c); });
    return ordered;
  }

  // Reading status shown as symbol + text, never color alone
  function statusSymbol(status){
    const map = {
      "to-read": "○ To Read",
      "in-progress": "◐ In Progress",
      "completed": "✓ Completed",
      "dnf": "× DNF",
      "dropped": "× Dropped"
    };
    return map[status] || "○ To Read";
  }

  function renderFilters(filterRowEl, papers, activeFilter, onSelect){
    const cats = allCategories(papers);
    filterRowEl.innerHTML = "";

    const allBtn = makeFilterTab("all", "All papers", null, activeFilter, onSelect);
    filterRowEl.appendChild(allBtn);

    cats.forEach(cat => {
      filterRowEl.appendChild(makeFilterTab(cat, cat, colorFor(cat), activeFilter, onSelect));
    });
  }

  function makeFilterTab(key, label, dotColor, activeFilter, onSelect){
    const btn = document.createElement("button");
    btn.className = "filter-tab" + (activeFilter === key ? " active" : "");
    btn.dataset.filter = key;
    btn.setAttribute("aria-pressed", activeFilter === key ? "true" : "false");
    if (dotColor){
      btn.style.color = activeFilter === key ? "var(--ink)" : dotColor;
      const dot = document.createElement("span");
      dot.className = "dot";
      dot.style.background = dotColor;
      btn.append(dot, label);
    } else {
      btn.textContent = label;
    }
    btn.addEventListener("click", () => onSelect(key));
    return btn;
  }

  function renderShelves(shelvesEl, emptyStateEl, papers, activeFilter, onRemove){
    shelvesEl.innerHTML = "";

    if (papers.length === 0){
      emptyStateEl.style.display = "block";
      return;
    }
    emptyStateEl.style.display = "none";

    const cats = allCategories(papers).filter(c => activeFilter === "all" || activeFilter === c);

    cats.forEach(cat => {
      const items = papers.filter(p => p.category === cat);
      if (items.length === 0) return;

      const shelf = document.createElement("section");
      shelf.className = "shelf";

      const label = document.createElement("h3");
      label.className = "shelf-label";
      label.style.setProperty("--accent", colorFor(cat));
      const count = document.createElement("span");
      count.className = "count";
      count.textContent = '(' + items.length + ')';
      label.append(cat + ' ', count);
      shelf.appendChild(label);

      const row = document.createElement("div");
      row.className = "shelf-row";
      items.forEach(p => row.appendChild(renderCard(p, onRemove)));

      shelf.appendChild(row);
      shelvesEl.appendChild(shelf);
    });
  }

  function renderCard(p, onRemove){
    const card = document.createElement("article");
    card.className = "paper-card";
    card.style.setProperty("--accent", colorFor(p.category));
    card.dataset.id = p.id;

    const removeBtn = document.createElement("button");
    removeBtn.className = "remove-btn";
    removeBtn.setAttribute("aria-label", "Remove " + p.title);
    removeBtn.textContent = "×";
    removeBtn.addEventListener("click", () => {
      card.classList.add("leaving");
      setTimeout(() => onRemove(p.id), 200);
    });

    const title = document.createElement("h4");
    title.className = "paper-title";
    title.textContent = p.title;

    const author = document.createElement("p");
    author.className = "paper-author";
    author.textContent = p.author;

    const meta = document.createElement("p");
    meta.className = "paper-meta";
    const shelfmark = document.createElement("span");
    shelfmark.textContent = p.shelfmark || "";
    const status = document.createElement("span");
    status.className = "status-badge";
    status.textContent = statusSymbol(p.readingStatus);
    meta.append(shelfmark, status);

    card.appendChild(removeBtn);
    card.appendChild(title);
    card.appendChild(author);
    card.appendChild(meta);
    return card;
  }

  return { colorFor, codeFor, allCategories, renderFilters, renderShelves };
})();