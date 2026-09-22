// Talks to the OpenAlex API (no key required) and normalizes results into
// CogniShelf's paper shape. Node 18+ ships a global fetch — no extra
// dependency needed.

async function searchOpenAlex(query, limit = 10) {
  if (typeof fetch !== 'function') {
    throw new Error('Global fetch is unavailable — Node 18+ is required.');
  }

  const url = `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=${limit}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'CogniShelf (student research tracker project)' }
  });

  if (!res.ok) {
    throw new Error(`OpenAlex request failed with status ${res.status}`);
  }

  const data = await res.json();
  return data.results || [];
}

// OpenAlex stores abstracts as an "inverted index" (word -> array of
// positions) instead of plain text, to save space. This rebuilds the
// original sentence order from it.
function reconstructAbstract(invertedIndex) {
  if (!invertedIndex) return '';
  const positions = [];
  let maxPos = 0;

  for (const word in invertedIndex) {
    invertedIndex[word].forEach(pos => {
      positions[pos] = word;
      if (pos > maxPos) maxPos = pos;
    });
  }

  const words = [];
  for (let i = 0; i <= maxPos; i++) {
    words.push(positions[i] || '');
  }
  return words.join(' ').replace(/\s+/g, ' ').trim();
}

function normalizeOpenAlexWork(work) {
  const authors = (work.authorships || [])
    .map(a => a.author && a.author.display_name)
    .filter(Boolean);

  const doi = work.doi ? work.doi.replace('https://doi.org/', '') : '';
  const journal = (work.primary_location && work.primary_location.source && work.primary_location.source.display_name) || '';
  const url = (work.primary_location && work.primary_location.landing_page_url) || work.doi || work.id || '';

  return {
    title: work.title || work.display_name || 'Untitled',
    author: authors.join(', '),
    publicationDate: work.publication_year ? String(work.publication_year) : '',
    doi,
    journal,
    url,
    abstract: reconstructAbstract(work.abstract_inverted_index),
    citationCount: typeof work.cited_by_count === 'number' ? work.cited_by_count : null,
    source: 'openalex',
    externalId: work.id || ''
  };
}

module.exports = { searchOpenAlex, normalizeOpenAlexWork };