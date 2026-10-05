const { fetchBoundedJson } = require('./boundedJson');
const { normalizeClassification } = require('./academicClassification');

// Ten results may contain sizeable inverted abstracts and authorships.
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_RESULTS = 10;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value, max) => typeof value === 'string' && value.length <= max ? value : '';

async function searchOpenAlex(query, limit = 10) {
  const count = Number.isSafeInteger(limit) && limit > 0 ? Math.min(limit, MAX_RESULTS) : MAX_RESULTS;
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=${count}`;

  const headers = {
    'User-Agent': 'CogniShelf (student research tracker project)'
  };

  const apiKey =
  typeof process !== 'undefined' &&
  process &&
  process.env &&
  typeof process.env.OPENALEX_API_KEY === 'string'
    ? process.env.OPENALEX_API_KEY.trim()
    : '';

  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  try {
    const data = await fetchBoundedJson(url, {
      maxBytes: MAX_BYTES,
      timeoutMs: 8000,
      headers,
      checkStatus: response => {
        if (!response.ok) {
          const error = new Error('Provider unavailable');
          error.providerStatus = response.status;
          throw error;
        }
      }
    });

    if (!object(data) || !Array.isArray(data.results)) {
      const error = new Error('Invalid response');
      error.providerFailureType = 'invalid-response-shape';
      throw error;
    }

    // Only examine the bounded prefix if the provider ignores per-page.
    return data.results.slice(0, count).filter(object);
  } catch (error) {
    // Keep diagnostics server-side and do not log queries, URLs, headers or provider bodies.
    if (Number.isInteger(error?.providerStatus)) {
      console.error('OpenAlex search provider HTTP failure:', error.providerStatus);
    } else if (error?.providerFailureType === 'invalid-response-shape') {
      console.error('OpenAlex search provider returned an invalid response shape.');
    } else {
      console.error('OpenAlex search transport/response failure.');
    }

    throw new Error('Academic search is temporarily unavailable.');
  }
}

// Omit ambiguous/excessive abstracts: <=10,000 keys/positions, words <=1,000
// UTF-16 units, positions 0..9,999, final text <=50,000 units. Never allocate
// or loop up to a supplied maximum position; sort only the bounded Map.
function reconstructAbstract(invertedIndex) {
  if (!object(invertedIndex)) return '';
  const positions = new Map();
  let tokens = 0, keys = 0, length = 0;
  for (const word in invertedIndex) {
    if (!Object.hasOwn(invertedIndex, word)) continue;
    if (++keys > 10000 || word.length > 1000) return '';
    const values = invertedIndex[word];
    if (!Array.isArray(values) || values.length > 10000 - tokens) return '';
    for (const pos of values) {
      if (!Number.isSafeInteger(pos) || pos < 0 || pos > 9999 || positions.has(pos)) return '';
      tokens++;
      length += word.length + (tokens > 1 ? 1 : 0);
      if (length > 50000) return '';
      positions.set(pos, word);
    }
  }
  return [...positions].sort((a, b) => a[0] - b[0]).map(entry => entry[1]).join(' ').replace(/\s+/g, ' ').trim();
}

function normalizeOpenAlexWork(value) {
  const work = object(value) ? value : {};
  // At most 100 names of 500 units (joined maximum 50,198 units).
  const authors = Array.isArray(work.authorships) ? work.authorships.slice(0, 100)
    .map(a => object(a) && object(a.author) ? text(a.author.display_name, 500) : '').filter(Boolean) : [];
  const doi = text(work.doi, 2048);
  const location = object(work.primary_location) ? work.primary_location : {};
  const journal = object(location.source) ? text(location.source.display_name, 1000) : '';
  const academicClassification = normalizeClassification(work);
  return {
    title: text(work.title, 2000) || text(work.display_name, 2000) || 'Untitled',
    author: authors.join(', '),
    publicationDate: Number.isInteger(work.publication_year) && work.publication_year >= 1 && work.publication_year <= 9999
      ? String(work.publication_year) : '',
    doi: doi.replace('https://doi.org/', ''),
    journal,
    url: text(location.landing_page_url, 4096) || doi || text(work.id, 2048),
    abstract: reconstructAbstract(work.abstract_inverted_index),
    citationCount: Number.isSafeInteger(work.cited_by_count) && work.cited_by_count >= 0 ? work.cited_by_count : null,
    source: 'openalex',
    externalId: text(work.id, 2048),
    ...(academicClassification ? { academicClassification } : {})
  };
}

module.exports = { searchOpenAlex, normalizeOpenAlexWork };
