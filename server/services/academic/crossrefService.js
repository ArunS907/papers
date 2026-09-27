const { normalizeDoi } = require('./doi');
const { fetchBoundedJson } = require('./boundedJson');

const CROSSREF_WORKS_URL = 'https://api.crossref.org/works/';
const TIMEOUT_MS = 8000;
// Allow one work including references and abstract, without unbounded buffering.
const MAX_BYTES = 1024 * 1024;
const ERRORS = {
  404: ['not_found', 'Crossref has no record for this DOI.'],
  429: ['rate_limited', 'Crossref is rate limiting requests. Please try again later.'],
  503: ['unavailable', 'DOI verification is temporarily unavailable. Please try again later.']
};

class CrossrefError extends Error {
  constructor(httpStatus) {
    super(ERRORS[httpStatus][1]);
    this.httpStatus = httpStatus;
    this.status = ERRORS[httpStatus][0];
  }
}

// Conservative text extraction, not an HTML sanitizer. Simple JATS formatting
// is supported; complex/ambiguous markup is omitted rather than returned.
function plainText(value) {
  if (typeof value !== 'string' || value.length > 50000) return '';
  const parts = [];
  let offset = 0;
  while (offset < value.length) {
    const start = value.indexOf('<', offset);
    if (start === -1) { parts.push(value.slice(offset)); break; }
    parts.push(value.slice(offset, start));
    const end = value.indexOf('>', start + 1);
    if (end === -1) return '';
    const tag = value.slice(start + 1, end);
    if (!/^\/?[a-z][a-z0-9:._-]*\s*\/?$/i.test(tag) ||
        /^(?:\/)?(?:script|style|iframe|object|svg)$/i.test(tag)) return '';
    parts.push(' ');
    offset = end + 1;
  }
  const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  const text = parts.join('').replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (match, entity) => {
    if (entity[0] !== '#') return entities[entity.toLowerCase()];
    const hex = entity[1].toLowerCase() === 'x';
    const point = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
    if (point <= 0 || point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff)) return '';
    return String.fromCodePoint(point);
  });
  // Do not pass encoded/nested markup on to a future consumer for decoding.
  if (/[<>]|&(?:#\w+|[a-z]+);/i.test(text)) return '';
  return text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
}

function publicationDate(work) {
  for (const key of ['published', 'published-print', 'published-online', 'issued']) {
    const parts = work[key]?.['date-parts']?.[0];
    if (!Array.isArray(parts) || parts.length < 1 || parts.length > 3) continue;
    const [year, month, day] = parts;
    if (!Number.isInteger(year) || year < 1 || year > 9999) continue;
    if (parts.length > 1 && (!Number.isInteger(month) || month < 1 || month > 12)) continue;
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (parts.length > 2 && (!Number.isInteger(day) || day < 1 || day > days[month - 1])) continue;
    return parts.map((part, index) => String(part).padStart(index ? 2 : 4, '0')).join('-');
  }
  return '';
}

function normalizeCrossrefWork(data, requestedDoi) {
  const work = data?.message;
  if (data?.status !== 'ok' || data['message-type'] !== 'work' ||
      !work || typeof work !== 'object' || Array.isArray(work)) {
    throw new CrossrefError(503);
  }
  let doi;
  try { doi = normalizeDoi(work.DOI); } catch { throw new CrossrefError(503); }
  if (doi !== requestedDoi) throw new CrossrefError(503);
  const firstText = values => Array.isArray(values) ? values.map(plainText).find(Boolean) || '' : '';
  const authors = Array.isArray(work.author) ? work.author.map(author => {
    if (!author || typeof author !== 'object') return '';
    return [plainText(author.given), plainText(author.family)].filter(Boolean).join(' ') || plainText(author.name);
  }).filter(Boolean) : [];

  return {
    doi,
    title: firstText(work.title),
    authors,
    publicationDate: publicationDate(work),
    journal: firstText(work['container-title']),
    publisher: plainText(work.publisher),
    // Derive a canonical resolver URL, never trust an upstream destination.
    url: `https://doi.org/${encodeURIComponent(doi)}`,
    abstract: plainText(work.abstract),
    type: plainText(work.type),
    citationCount: Number.isSafeInteger(work['is-referenced-by-count']) && work['is-referenced-by-count'] >= 0
      ? work['is-referenced-by-count'] : null,
    source: 'crossref',
    externalId: doi
  };
}

async function lookupCrossrefDoi(input) {
  const doi = normalizeDoi(input);
  let data;
  try {
    data = await fetchBoundedJson(CROSSREF_WORKS_URL + encodeURIComponent(doi), {
      maxBytes: MAX_BYTES, timeoutMs: TIMEOUT_MS,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'CogniShelf/0.1 (academic DOI verification)'
      },
      checkStatus(response) {
        if (response.status === 404) throw new CrossrefError(404);
        if (response.status === 429) throw new CrossrefError(429);
        if (!response.ok) throw new CrossrefError(503);
      }
    });
  } catch (err) {
    if (err instanceof CrossrefError) throw err;
    // Fetch/abort/redirect failures and unreadable JSON are upstream failures.
    throw new CrossrefError(503);
  }
  return normalizeCrossrefWork(data, doi);
}

module.exports = { lookupCrossrefDoi, CrossrefError };
