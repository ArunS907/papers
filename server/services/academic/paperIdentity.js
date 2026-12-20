const { normalizeDoi } = require('./doi');
const { compareMetadata, validateManualMetadata } = require('./metadataComparison');
const { readHandoff } = require('./classificationHandoff');

class InvalidPaperInputError extends Error {}
class SharedDoiConflictError extends Error {}

function creationIdentity(body, userId) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new InvalidPaperInputError();
  const allowed = ['title', 'author', 'publicationDate', 'category', 'readingStatus', 'doi', 'journal', 'tags', 'url', 'abstract', 'notes', 'source', 'classificationHandoff'];
  if (Object.keys(body).some(key => !allowed.includes(key))) throw new InvalidPaperInputError();
  // Only the signed classification handoff is accepted, never provider identity
  // or a client-supplied classification object. Existing source semantics stay.
  if ((body.source !== undefined && body.source !== 'manual') || body.externalId !== undefined) {
    throw new InvalidPaperInputError();
  }
  for (const field of ['title', 'author', 'category', 'readingStatus']) {
    if (typeof body[field] !== 'string' || !body[field].trim()) throw new InvalidPaperInputError();
  }
  for (const field of ['url', 'abstract', 'notes']) {
    if (body[field] !== undefined && typeof body[field] !== 'string') throw new InvalidPaperInputError();
  }
  if (body.journal !== undefined && (typeof body.journal !== 'string' ||
      body.journal.length > 1000 ||
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(body.journal))) {
    throw new InvalidPaperInputError();
  }
  const journal = typeof body.journal === 'string' && body.journal.trim() ? body.journal.trim() : undefined;
  if (body.tags !== undefined && typeof body.tags !== 'string' &&
      !(Array.isArray(body.tags) && body.tags.every(tag => typeof tag === 'string'))) throw new InvalidPaperInputError();
  const metadata = {
    title: body.title.trim(),
    authors: body.author.split(',').map(author => author.trim()).filter(Boolean),
    publicationDate: body.publicationDate === undefined ? '' : body.publicationDate
  };
  validateManualMetadata(metadata);
  if (!metadata.authors.length) throw new InvalidPaperInputError();
  const doi = body.doi === undefined || (typeof body.doi === 'string' && !body.doi.trim())
    ? undefined : normalizeDoi(body.doi);
  const academicClassification = readHandoff(body.classificationHandoff, userId, metadata, doi);
  return { doi, metadata, ...(journal ? { journal } : {}), ...(academicClassification ? { academicClassification } : {}) };
}

function hasMetadataConflict(metadata, paper) {
  // Mongoose documents are not plain objects; explicitly project comparison
  // fields rather than passing a document or any personal data to the service.
  return compareMetadata(metadata, {
    title: paper.title, authors: paper.authors, publicationDate: paper.publicationDate
  }).status === 'conflict';
}

module.exports = { creationIdentity, hasMetadataConflict, InvalidPaperInputError, SharedDoiConflictError };
