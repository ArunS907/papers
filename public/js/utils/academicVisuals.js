/* Academic identity is independent of personal categories. Registry checked against
 * https://api.openalex.org/fields?per_page=100 on 2026-10-05 (all 26 fields).
 * Icons reuse the existing Tabler webfont; no runtime taxonomy or image requests. */
const AcademicVisuals = (() => {
  const fields = new Map([
    [11, 'plant'], [12, 'books'], [13, 'dna'], [14, 'briefcase'],
    [15, 'flask-2'], [16, 'flask'], [17, 'code'], [18, 'git-branch'],
    [19, 'world'], [20, 'chart-line'], [21, 'bolt'], [22, 'settings'],
    [23, 'leaf'], [24, 'microscope'], [25, 'cube'], [26, 'math'],
    [27, 'stethoscope'], [28, 'brain'], [29, 'heart'], [30, 'pill'],
    [31, 'atom'], [32, 'mood-smile'], [33, 'users'], [34, 'paw'],
    [35, 'dental'], [36, 'medical-cross']
  ]);
  const domains = new Map([[1, 'life'], [2, 'social'], [3, 'physical'], [4, 'health']]);
  const motifs = ['lines', 'dots', 'grid', 'rings'];
  function hash(value) {
    let result = 2166136261;
    for (const char of String(value)) result = Math.imul(result ^ char.charCodeAt(0), 16777619);
    return result >>> 0;
  }
  function classification(paper) {
    const source = paper.academicClassification;
    if (!source || typeof source !== 'object') return null;
    const result = {};
    for (const key of ['domain', 'field', 'subfield', 'primaryTopic']) {
      const node = source[key];
      if (node && typeof node.id === 'string' && typeof node.name === 'string' && node.id && node.name) {
        result[key] = { id: node.id, name: node.name };
      }
    }
    return Object.keys(result).length ? result : null;
  }
  function canonicalNumber(node, kind) {
    const match = node?.id.match(new RegExp(`^https://openalex\\.org/${kind}/(\\d+)$`));
    return match ? Number(match[1]) : 0;
  }
  function getAcademicVisual(paper) {
    const academic = classification(paper);
    const seed = hash(paper.paperId || paper.id || paper._id || paper.doi || paper.title || 'paper');
    return {
      domainKey: domains.get(canonicalNumber(academic?.domain, 'domains')) || 'generic',
      fieldKey: academic?.field?.id || '',
      fieldName: academic?.field?.name || '',
      subfieldName: academic?.subfield?.name || '',
      icon: `ti-${fields.get(canonicalNumber(academic?.field, 'fields')) || 'file-text'}`,
      motif: motifs[hash(academic?.subfield?.id || 'unclassified') % motifs.length],
      seed, variant: seed % 4
    };
  }
  function renderCover(paper) {
    const visual = getAcademicVisual(paper);
    const cover = document.createElement('div');
    cover.className = `academic-cover academic-${visual.domainKey} motif-${visual.motif} variant-${visual.variant}`;
    const icon = document.createElement('i');
    icon.className = `ti ${visual.icon}`;
    icon.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.textContent = visual.subfieldName || visual.fieldName || 'Research paper';
    cover.title = [visual.fieldName, visual.subfieldName].filter(Boolean).join(' / ') || 'Unclassified research paper';
    cover.appendChild(icon);
    cover.appendChild(label);
    return cover;
  }
  function renderDetails(container, paper) {
    container.replaceChildren();
    const academic = classification(paper);
    container.hidden = !academic;
    if (!academic) return;
    const heading = document.createElement('h3');
    heading.textContent = 'Academic classification';
    container.appendChild(heading);
    const list = document.createElement('dl');
    for (const [key, label] of [['domain', 'Domain'], ['field', 'Academic field'], ['subfield', 'Subfield'], ['primaryTopic', 'Primary topic']]) {
      if (!academic[key]) continue;
      const term = document.createElement('dt');
      term.textContent = label;
      const value = document.createElement('dd');
      value.textContent = academic[key].name;
      list.appendChild(term);
      list.appendChild(value);
    }
    container.appendChild(list);
  }
  function matches(paper, selected) {
    const academic = classification(paper);
    if (selected.domain === 'unclassified') return !academic;
    return ['domain', 'field', 'subfield'].every(key => !selected[key] || selected[key] === 'all' || academic?.[key]?.id === selected[key]);
  }
  function options(papers, level, selected) {
    const parents = level === 'field' ? ['domain'] : level === 'subfield' ? ['domain', 'field'] : [];
    const applicable = Object.fromEntries(parents.map(key => [key, selected[key]]));
    const values = new Map();
    for (const paper of papers) {
      const node = classification(paper)?.[level];
      if (node && matches(paper, applicable) && !values.has(node.id)) values.set(node.id, node.name);
    }
    return [...values].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }
  return { classification, getAcademicVisual, renderCover, renderDetails, matches, options };
})();
