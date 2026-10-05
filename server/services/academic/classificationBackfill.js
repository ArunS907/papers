const { setTimeout: delay } = require('node:timers/promises');
const { normalizeDoi } = require('./doi');
const { normalizeId, normalizeClassification, validClassification } = require('./academicClassification');
const { compareMetadata, validateManualMetadata } = require('./metadataComparison');
const { hasMetadataConflict } = require('./paperIdentity');
const { normalizeOpenAlexWork, lookupOpenAlexWork, searchOpenAlexForBackfill } = require('./openAlexService');

const IDENTITY_FIELDS = ['title', 'authors', 'publicationDate', 'doi', 'source', 'externalId'];
const PROJECTION = ['_id', ...IDENTITY_FIELDS, 'academicClassification'].join(' ');
const metadata = paper => ({ title: paper.title, authors: paper.authors, publicationDate: paper.publicationDate || '' });
const sameAuthorList = (a, b) => {
  const names = list => list.map(name => name.normalize('NFKC').toLowerCase().replace(/\p{P}/gu, ' ').replace(/\s+/gu, ' ').trim()).sort();
  return JSON.stringify(names(a)) === JSON.stringify(names(b));
};

function evidence(paper, work, { doi, workId, fallback = false } = {}) {
  if (!work || !normalizeId(work.id, 'work')) return false;
  if (workId && normalizeId(work.id, 'work') !== workId) return false;
  if (doi) {
    try { if (normalizeDoi(work.doi) !== doi) return false; } catch { return false; }
  }
  const normalized = normalizeOpenAlexWork(work);
  const candidate = { title: normalized.title, publicationDate: normalized.publicationDate,
    authors: Array.isArray(work.authorships) ? work.authorships.map(value => value?.author?.display_name) : [] };
  try {
    validateManualMetadata(candidate);
    const original = metadata(paper);
    if (hasMetadataConflict(original, candidate)) return false;
    const comparison = compareMetadata(original, candidate);
    // Identifier-only enrichment is unsafe for legacy records with poisoned IDs.
    // Require all three positive signals, not merely absence of a hard conflict.
    if (!Object.values(comparison.fields).every(field => field.status === 'match')) return false;
    return !fallback || sameAuthorList(original.authors, candidate.authors);
  } catch { return false; }
}

async function matchPaper(paper, lookup, search) {
  let doi;
  try {
    validateManualMetadata(metadata(paper));
    if (paper.doi != null && paper.doi !== '') doi = normalizeDoi(paper.doi);
  } catch { return null; }
  const workId = paper.source === 'openalex' ? normalizeId(paper.externalId, 'work') : undefined;
  const classificationFor = work => {
    const classification = normalizeClassification(work);
    return classification && validClassification(classification) ? classification : null;
  };
  if (workId) {
    const work = await lookup({ workId });
    if (work) return evidence(paper, work, { workId, doi }) ? classificationFor(work) : null;
  }
  if (doi) {
    const work = await lookup({ doi });
    if (work) return evidence(paper, work, { doi }) ? classificationFor(work) : null;
  }
  // Never search on private notes/tags/categories; use only bounded academic title.
  // Missing publication/author evidence cannot meet the strict fallback policy.
  if (!paper.title?.trim() || !paper.authors?.length || !paper.publicationDate?.trim()) return null;
  const works = await search(paper.title, 10);
  // A full result page may hide another match. Do not guess or paginate broadly.
  if (!Array.isArray(works) || works.length >= 10) return null;
  const matches = works.filter(work => evidence(paper, work, { doi, fallback: true }));
  return matches.length === 1 ? classificationFor(matches[0]) : null;
}

// Guard identity as well as absence: a concurrent correction/classification wins.
function updateFilter(paper) {
  const filter = { _id: paper._id, academicClassification: { $exists: false } };
  for (const field of IDENTITY_FIELDS) {
    filter[field] = Object.hasOwn(paper, field) ? { $eq: paper[field] } : { $exists: false };
  }
  return filter;
}

async function backfillClassification({ papers, apply = false, updateOne,
  lookup = lookupOpenAlexWork, search = searchOpenAlexForBackfill, wait = delay } = {}) {
  const report = { scanned: 0, alreadyClassified: 0, legacyMissing: 0, existingInvalid: 0,
    matched: 0, skipped: 0, providerFailures: 0, wouldUpdate: 0, updated: 0,
    concurrentSkipped: 0, writeFailures: 0, halted: false };
  const seen = new Set();
  let requested = false;
  const request = async (operation, ...args) => {
    if (requested) await wait(1100); // Sequential, <1 request/sec, no automatic retry.
    requested = true;
    return operation(...args);
  };
  for await (const paper of papers) {
    const id = String(paper._id);
    if (seen.has(id)) continue;
    seen.add(id);
    report.scanned++;
    if (Object.hasOwn(paper, 'academicClassification')) {
      if (validClassification(paper.academicClassification)) report.alreadyClassified++;
      else { report.existingInvalid++; report.skipped++; }
      continue; // Even null/malformed existing values require separate human review.
    }
    report.legacyMissing++;
    if (report.halted) { report.skipped++; continue; }
    let classification;
    try {
      classification = await matchPaper(paper, args => request(lookup, args), (...args) => request(search, ...args));
    } catch {
      report.providerFailures++;
      report.skipped++;
      report.halted = true; // Includes 429: stop provider traffic for this entire run.
      continue;
    }
    if (!classification || !validClassification(classification)) { report.skipped++; continue; }
    report.matched++;
    report.wouldUpdate++;
    if (!apply) continue;
    try {
      const result = await updateOne(updateFilter(paper), { $set: { academicClassification: classification } },
        { runValidators: true, upsert: false });
      if (result.modifiedCount === 1) report.updated++;
      else report.concurrentSkipped++;
    } catch {
      // Do not retry ambiguous write outcomes. Earlier successful writes stay valid.
      report.writeFailures++;
      report.halted = true;
    }
  }
  return report;
}

module.exports = { backfillClassification, matchPaper, updateFilter, PROJECTION };
