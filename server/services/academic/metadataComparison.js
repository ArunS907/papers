// Pure comparison: no I/O or mutation. See docs/metadata-comparison.md for
// input representations, bounds, thresholds, and the decision matrix.
const LIMITS = Object.freeze({ title: 2000, authors: 50, author: 200, publicationDate: 64 });
const FIELDS = ['title', 'authors', 'publicationDate'];

class InvalidManualMetadataError extends Error {
  constructor() {
    super('manualMetadata may contain only title (up to 2000 characters), authors (up to 50 strings of 200 characters), and publicationDate (up to 64 characters).');
    this.name = 'InvalidManualMetadataError';
  }
}

function record(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === null || Object.getPrototypeOf(prototype) === null;
}

function text(value, limit) {
  return typeof value === 'string' && value.length <= limit &&
    !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value);
}

function authorList(value) {
  return Array.isArray(value) && value.length <= LIMITS.authors &&
    value.every(author => text(author, LIMITS.author));
}

function validateManualMetadata(value) {
  if (!record(value) || Object.keys(value).some(key => !FIELDS.includes(key)) ||
      (Object.hasOwn(value, 'title') && !text(value.title, LIMITS.title)) ||
      (Object.hasOwn(value, 'authors') && !authorList(value.authors)) ||
      (Object.hasOwn(value, 'publicationDate') && !text(value.publicationDate, LIMITS.publicationDate))) {
    throw new InvalidManualMetadataError();
  }
}

function normalizeTitle(value) {
  return value.normalize('NFKC').toLowerCase()
    .replace(/['’‘ʼ"“”]/gu, '').replace(/\p{P}/gu, ' ')
    .replace(/\s+/gu, ' ').trim();
}

function informativeTitle(value) {
  const words = value.split(' ').filter(word => /[\p{L}\p{N}]/u.test(word));
  return value.length >= 20 && new Set(words).size >= 4;
}

function titleEvidence(manual, candidate) {
  if (!manual?.trim()) return { status: 'missing' };
  if (candidate == null || candidate === '') return { status: 'missing' };
  if (!text(candidate, LIMITS.title)) return { status: 'insufficient', score: null };
  const a = normalizeTitle(manual), b = normalizeTitle(candidate);
  if (!a || !b) return { status: 'insufficient', score: null };
  const wordsA = a.split(' '), wordsB = b.split(' ');
  const counts = new Map();
  wordsB.forEach(word => counts.set(word, (counts.get(word) || 0) + 1));
  let overlap = 0;
  for (const word of wordsA) {
    if (counts.get(word)) { overlap++; counts.set(word, counts.get(word) - 1); }
  }
  const score = 2 * overlap / (wordsA.length + wordsB.length);
  // Equality is the only automatic title match. Even score=1 can mean
  // reordered words; a high fuzzy score must not hide changed meaning.
  if (a === b && informativeTitle(a)) return { status: 'match', score: 1 };
  const contained = overlap === Math.min(wordsA.length, wordsB.length);
  const unrelated = informativeTitle(a) && informativeTitle(b) && !contained && score < 0.2;
  return { status: unrelated ? 'conflict' : 'insufficient', score: Math.round(score * 1000) / 1000 };
}

function normalizeName(value) {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/['’‘ʼ]/gu, '').replace(/[^\p{L}\s]/gu, ' ').replace(/\s+/gu, ' ').trim();
}

function nameParts(value) {
  const parts = value.trim().split(',');
  if (parts.length > 2 || /\bet\s+al\.?\s*$/i.test(value)) return null;
  const words = normalizeName(parts.length === 2 ? `${parts[1]} ${parts[0]}` : value).split(' ');
  const surname = words.at(-1), given = words[0];
  if (words.length < 2 || !/^\p{L}{2,}$/u.test(surname) || !given) return null;
  if (parts.length === 2 && (!normalizeName(parts[0]) || !normalizeName(parts[1]))) return null;
  const family = normalizeName(parts.length === 2 ? parts[0] : value.trim().split(/\s+/u).at(-1));
  return { surname, family, given, remainder: words.slice(1).join(' ') };
}

function authorsEvidence(manual, candidate) {
  if (!manual || !manual.some(author => author.trim())) return { status: 'missing', matchedCount: 0 };
  if (candidate == null || (Array.isArray(candidate) && candidate.length === 0)) return { status: 'missing', matchedCount: 0 };
  if (!authorList(candidate)) return { status: 'insufficient', matchedCount: 0 };
  const a = manual.filter(author => author.trim()).map(nameParts);
  const b = candidate.filter(author => author.trim()).map(nameParts);
  if (!b.length) return { status: 'missing', matchedCount: 0 };
  let matchedCount = 0, sharedSurname = false;
  for (const author of a) {
    if (!author) continue;
    if (b.some(other => other && other.surname === author.surname)) sharedSurname = true;
    if (b.some(other => other && (other.family === author.family || other.remainder === author.remainder) &&
        (other.given === author.given ||
         ((other.given.length === 1 || author.given.length === 1) && other.given[0] === author.given[0])))) matchedCount++;
  }
  // An overlap supports a match, not a claim that the complete lists match.
  if (matchedCount) return { status: 'match', matchedCount };
  const uncertain = sharedSurname || a.some(author => !author) || b.some(author => !author);
  return { status: uncertain ? 'insufficient' : 'conflict', matchedCount: 0 };
}

function year(value) {
  const trimmed = value.trim();
  if (/^\d{4}(?:-\d{2}){0,2}$/u.test(trimmed)) {
    const [y, month, day] = trimmed.split('-').map(Number);
    const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
    if (month !== undefined && (month < 1 || month > 12)) return null;
    const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (day !== undefined && (day < 1 || day > days[month - 1])) return null;
  }
  const years = [...value.matchAll(/(?:^|[^\p{L}\p{N}])([1-9]\d{3})(?![\p{L}\p{N}])/gu)].map(match => Number(match[1]));
  return new Set(years).size === 1 ? years[0] : null;
}

function yearEvidence(manual, candidate) {
  if (!manual?.trim()) return { status: 'missing', manual: null, candidate: null };
  const a = year(manual);
  const b = text(candidate, LIMITS.publicationDate) ? year(candidate) : null;
  if (a === null) return { status: 'insufficient', manual: a, candidate: b };
  if (candidate == null || candidate === '') return { status: 'missing', manual: a, candidate: null };
  if (b === null) return { status: 'insufficient', manual: a, candidate: b };
  const difference = Math.abs(a - b);
  return { status: difference === 0 ? 'match' : difference === 1 ? 'insufficient' : 'conflict', manual: a, candidate: b };
}

function compareMetadata(manual, candidate) {
  validateManualMetadata(manual);
  const source = record(candidate) ? candidate : {};
  const fields = {
    title: titleEvidence(manual.title, source.title),
    authors: authorsEvidence(manual.authors, source.authors),
    publicationYear: yearEvidence(manual.publicationDate, source.publicationDate)
  };
  const reasons = [];
  if (fields.title.status === 'missing') reasons.push(manual.title?.trim() ? 'insufficient_candidate_metadata' : 'insufficient_manual_metadata');
  if (fields.title.status === 'conflict') reasons.push('title_mismatch');
  if (fields.title.status === 'insufficient') reasons.push('title_ambiguous');
  if (fields.authors.status === 'conflict') reasons.push('author_mismatch');
  if (fields.authors.status === 'insufficient') reasons.push('author_ambiguous');
  if (fields.publicationYear.status === 'conflict') reasons.push('publication_year_mismatch');
  if (fields.publicationYear.status === 'insufficient') {
    const { manual: a, candidate: b } = fields.publicationYear;
    reasons.push(a !== null && b !== null && Math.abs(a - b) === 1 ? 'publication_year_close' : 'publication_year_ambiguous');
  }
  const evidence = Object.values(fields);
  const status = evidence.some(field => field.status === 'conflict') ? 'conflict'
    : fields.title.status === 'match' && !evidence.some(field => field.status === 'insufficient') ? 'consistent'
    : 'insufficient';
  return { status, fields, reasons };
}

module.exports = { compareMetadata, validateManualMetadata, InvalidManualMetadataError };
