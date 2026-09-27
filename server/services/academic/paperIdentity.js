const { normalizeDoi } = require('./doi');
const { compareMetadata, validateManualMetadata } = require('./metadataComparison');

class InvalidPaperInputError extends Error {}
class SharedDoiConflictError extends Error {}

function creationIdentity(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new InvalidPaperInputError();
  const allowed = ['title', 'author', 'publicationDate', 'category', 'readingStatus', 'doi', 'tags', 'url', 'abstract', 'notes', 'source'];
  if (Object.keys(body).some(key => !allowed.includes(key))) throw new InvalidPaperInputError();
  // The review form does not send provider identity, and arbitrary client claims
  // are not a trusted OpenAlex handoff. Do not persist or match on those claims.
  if ((body.source !== undefined && body.source !== 'manual') || body.externalId !== undefined) {
    throw new InvalidPaperInputError();
  }
  for (const field of ['title', 'author', 'category', 'readingStatus']) {
    if (typeof body[field] !== 'string' || !body[field].trim()) throw new InvalidPaperInputError();
  }
  for (const field of ['url', 'abstract', 'notes']) {
    if (body[field] !== undefined && typeof body[field] !== 'string') throw new InvalidPaperInputError();
  }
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
  return { doi, metadata };
}

function hasMetadataConflict(metadata, paper) {
  // Mongoose documents are not plain objects; explicitly project comparison
  // fields rather than passing a document or any personal data to the service.
  return compareMetadata(metadata, {
    title: paper.title, authors: paper.authors, publicationDate: paper.publicationDate
  }).status === 'conflict';
}

module.exports = { creationIdentity, hasMetadataConflict, InvalidPaperInputError, SharedDoiConflictError };
