const Paper = require('../models/Paper');
const UserPaper = require('../models/UserPaper');
const { searchAcademicPapers } = require('../services/academic/academicSearchService');
const { InvalidDoiError } = require('../services/academic/doi');
const { compareMetadata, InvalidManualMetadataError } = require('../services/academic/metadataComparison');
const { lookupCrossrefDoi } = require('../services/academic/crossrefService');
const { newDoiRateLimit } = require('../middleware/externalRateLimit');
const { creationIdentity, hasMetadataConflict, InvalidPaperInputError, SharedDoiConflictError } = require('../services/academic/paperIdentity');
const { getResearchSubjectId } = require('../middleware/identityContext');

class DoiClaimError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

function validCitationCount(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function mergeCitationCount(existing, candidate) {
  const next = validCitationCount(candidate);
  return next !== null ? next : validCitationCount(existing);
}

exports._internals = { validCitationCount, mergeCitationCount };

async function findOrCreatePaper({ title, authors, doi, publicationDate, journal, url, abstract, citationCount, academicClassification }, req, res) {
  let source = 'manual';
  if (doi) {
    // The existing DOI index is nonunique. Check every canonical match so a
    // conflicting duplicate cannot be hidden by arbitrary findOne ordering.
    const matches = await Paper.find({ doi }).sort({ _id: 1 });
    if (matches.some(paper => hasMetadataConflict({ title, authors, publicationDate }, paper))) {
      throw new SharedDoiConflictError();
    }
    if (matches.length) return matches[0];

    let allowed = false;
    newDoiRateLimit(req, res, () => { allowed = true; });
    if (!allowed) return null; // No provider call or further database work.

    let candidate;
    try { candidate = await lookupCrossrefDoi(doi); } catch {
      throw new DoiClaimError(503, 'DOI_VERIFICATION_UNAVAILABLE', 'We could not check this DOI. Save without DOI or go back and try later.');
    }
    const result = compareMetadata({ title, authors, publicationDate }, candidate);
    if (result.status === 'conflict') {
      throw new DoiClaimError(409, 'DOI_METADATA_CONFLICT', 'This DOI describes different details. Save without DOI or go back to review them.');
    }
    if (result.status !== 'consistent') {
      throw new DoiClaimError(422, 'DOI_VERIFICATION_REQUIRED', 'We could not confidently match this DOI to your details. Save without DOI or go back to edit.');
    }
    // Recheck after the network await, comparing the original submitted evidence.
    // This narrows, but cannot close, the race without a unique DOI index.
    const concurrent = await Paper.find({ doi }).sort({ _id: 1 });
    if (concurrent.some(paper => hasMetadataConflict({ title, authors, publicationDate }, paper))) {
      throw new SharedDoiConflictError();
    }
    if (concurrent.length) return concurrent[0];
    title = candidate.title || title;
    authors = candidate.authors.length ? candidate.authors : authors;
    publicationDate = candidate.publicationDate || publicationDate;
    journal = (typeof candidate.journal === 'string' && candidate.journal.trim()) ? candidate.journal.trim() : journal;
    url = candidate.url || url;
    abstract = candidate.abstract || abstract;
    citationCount = mergeCitationCount(citationCount, candidate.citationCount);
    source = 'crossref';
  }

  // A title is not an identity. In particular, DOI-free submissions must not
  // inherit DOI identity via a title match. Prefer separate records here.
  return Paper.create({
    title: title.trim(),
    authors,
    doi,
    publicationDate,
    journal,
    url,
    abstract,
    citationCount: validCitationCount(citationCount),
    source,
    ...(academicClassification ? { academicClassification } : {})
  });
}

const OVERRIDE_FIELDS = ['title', 'authors', 'publicationDate', 'journal', 'url', 'abstract'];
const OVERRIDE_LIMITS = { title: 500, authors: 50, author: 200, publicationDate: 64, journal: 1000, url: 2048, abstract: 15000 };
const CONTROL_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u;
const SINGLE_LINE_CONTROL = /[\u0000-\u001f\u007f]/u;
const VALID_STATUSES = ['to-read', 'in-progress', 'completed', 'dnf', 'dropped'];

class MetadataValidationError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

function isValidHttpUrl(value) {
  if (value === '') return true;
  if (typeof value !== 'string' || value.length > OVERRIDE_LIMITS.url || SINGLE_LINE_CONTROL.test(value)) return false;
  if (!/^https?:\/\//i.test(value)) return false;
  try {
    const parsed = new URL(value);
    return ['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

function isValidCalendarDate(value) {
  if (value === '') return true;
  if (!/^\d{4}(?:-\d{2}){0,2}$/.test(value)) return true; // free-text dates permitted
  const [y, month, day] = value.split('-').map(Number);
  if (y < 1 || y > 9999) return false;
  if (month !== undefined && (month < 1 || month > 12)) return false;
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (day !== undefined && (day < 1 || day > days[month - 1])) return false;
  return true;
}

function extractOverrides(userPaper) {
  const raw = userPaper?.metadataOverrides;
  if (!raw || typeof raw !== 'object') return {};
  const source = typeof raw.toObject === 'function' ? raw.toObject() : raw;
  const clean = {};
  for (const field of OVERRIDE_FIELDS) {
    if (Object.hasOwn(source, field) && source[field] !== undefined) {
      clean[field] = source[field];
    }
  }
  return clean;
}

function shapeEntry(userPaper, paper, { includeCanonical = false } = {}) {
  const canonicalAuthors = Array.isArray(paper.authors) ? paper.authors : [];
  const canonical = {
    title: paper.title,
    author: canonicalAuthors.join(', '),
    publicationDate: paper.publicationDate || '',
    journal: paper.journal || '',
    url: paper.url || '',
    abstract: paper.abstract || ''
  };
  const overrides = extractOverrides(userPaper);
  const overriddenFields = Object.keys(overrides);
  const effectiveAuthors = Object.hasOwn(overrides, 'authors') && Array.isArray(overrides.authors)
    ? overrides.authors : canonicalAuthors;

  const dto = {
    id: userPaper._id,
    paperId: paper._id,
    title: Object.hasOwn(overrides, 'title') ? overrides.title : canonical.title,
    author: effectiveAuthors.join(', '),
    doi: paper.doi || '',
    publicationDate: Object.hasOwn(overrides, 'publicationDate') ? overrides.publicationDate : canonical.publicationDate,
    journal: Object.hasOwn(overrides, 'journal') ? overrides.journal : canonical.journal,
    url: Object.hasOwn(overrides, 'url') ? overrides.url : canonical.url,
    abstract: Object.hasOwn(overrides, 'abstract') ? overrides.abstract : canonical.abstract,
    citationCount: paper.citationCount ?? null,
    ...(paper.academicClassification ? { academicClassification: paper.academicClassification } : {}),
    category: userPaper.category,
    tags: userPaper.tags,
    readingStatus: userPaper.readingStatus,
    notes: userPaper.personalNotes || '',
    dateAdded: userPaper.dateAdded,
    dateStarted: userPaper.dateStarted || null,
    dateRead: userPaper.dateRead || null
  };

  if (overriddenFields.length) {
    dto.metadataOverrides = overrides;
    dto.overriddenFields = overriddenFields;
  }
  if (includeCanonical) {
    dto.canonicalMetadata = canonical;
    dto.metadataOverrideVersion = Number.isSafeInteger(userPaper.metadataOverrideVersion) &&
      userPaper.metadataOverrideVersion >= 0
      ? userPaper.metadataOverrideVersion
      : 0;
    if (userPaper.updatedAt) {
      dto.updatedAt = new Date(userPaper.updatedAt).toISOString();
    }
  }
  return dto;
}

function validateOverridePatch(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new MetadataValidationError('INVALID_METADATA_OVERRIDE', 'Send a JSON object containing editable paper fields.');
  }
  const allowed = [...OVERRIDE_FIELDS, 'expectedUpdatedAt', 'expectedOverrideVersion'];
  const keys = Object.keys(body);
  if (keys.some(k => !allowed.includes(k))) {
    throw new MetadataValidationError(
      'READ_ONLY_FIELD',
      'Only title, authors, publicationDate, journal, url, and abstract may be edited locally. DOI, citation count, source, and system fields are read-only.'
    );
  }
  let expectedUpdatedAt = null;
  if (Object.hasOwn(body, 'expectedUpdatedAt')) {
    if (typeof body.expectedUpdatedAt !== 'string' || !Number.isFinite(Date.parse(body.expectedUpdatedAt))) {
      throw new MetadataValidationError('INVALID_METADATA_OVERRIDE', 'expectedUpdatedAt must be a valid ISO-8601 timestamp.');
    }
    expectedUpdatedAt = body.expectedUpdatedAt;
  }
  let expectedOverrideVersion = null;
  if (Object.hasOwn(body, 'expectedOverrideVersion')) {
    if (!Number.isSafeInteger(body.expectedOverrideVersion) || body.expectedOverrideVersion < 0) {
      throw new MetadataValidationError('INVALID_METADATA_OVERRIDE', 'expectedOverrideVersion must be a non-negative integer.');
    }
    expectedOverrideVersion = body.expectedOverrideVersion;
  }
  const updates = {};
  for (const field of OVERRIDE_FIELDS) {
    if (!Object.hasOwn(body, field)) continue;
    const value = body[field];
    if (value === null) {
      updates[field] = null; // reset override to canonical
      continue;
    }
    if (field === 'title') {
      if (typeof value !== 'string' || !value.trim() || value.trim().length > OVERRIDE_LIMITS.title || CONTROL_CHARS.test(value)) {
        throw new MetadataValidationError('INVALID_METADATA_OVERRIDE', 'Title must be a non-empty string up to 2000 characters.');
      }
      updates.title = value.trim();
    } else if (field === 'authors') {
      const list = Array.isArray(value)
        ? value
        : (typeof value === 'string' ? value.split(',') : null);
      if (!list || !list.every(item => typeof item === 'string')) {
        throw new MetadataValidationError('INVALID_METADATA_OVERRIDE', 'Authors must be an array of strings or comma-separated text.');
      }
      const cleaned = list.map(a => a.trim()).filter(Boolean);
      if (!cleaned.length || cleaned.length > OVERRIDE_LIMITS.authors ||
          cleaned.some(a => a.length > OVERRIDE_LIMITS.author || CONTROL_CHARS.test(a))) {
        throw new MetadataValidationError('INVALID_METADATA_OVERRIDE', 'Provide 1 to 50 author names, each up to 200 characters.');
      }
      updates.authors = cleaned;
    } else if (field === 'publicationDate') {
      if (typeof value !== 'string' || value.trim().length > OVERRIDE_LIMITS.publicationDate || CONTROL_CHARS.test(value) || !isValidCalendarDate(value.trim())) {
        throw new MetadataValidationError('INVALID_METADATA_OVERRIDE', 'Publication date must be a valid date or year up to 64 characters.');
      }
      updates.publicationDate = value.trim();
    } else if (field === 'journal') {
      if (typeof value !== 'string' || value.trim().length > OVERRIDE_LIMITS.journal || CONTROL_CHARS.test(value)) {
        throw new MetadataValidationError('INVALID_METADATA_OVERRIDE', 'Journal must be up to 1000 characters.');
      }
      updates.journal = value.trim();
    } else if (field === 'url') {
      if (typeof value !== 'string' || !isValidHttpUrl(value.trim())) {
        throw new MetadataValidationError('INVALID_METADATA_OVERRIDE', 'URL must start with http:// or https://, contain no credentials, and be up to 2048 characters.');
      }
      updates.url = value.trim();
    } else if (field === 'abstract') {
      if (typeof value !== 'string' || value.trim().length > OVERRIDE_LIMITS.abstract || CONTROL_CHARS.test(value)) {
        throw new MetadataValidationError('INVALID_METADATA_OVERRIDE', 'Abstract must be up to 50000 characters.');
      }
      updates.abstract = value.trim();
    }
  }
  return { updates, expectedUpdatedAt, expectedOverrideVersion };
}

exports.createPaper = async (req, res) => {
  try {
    const subjectId = getResearchSubjectId(req);
    const { doi, metadata, journal, academicClassification } = creationIdentity(req.body, subjectId);
    const {
      category, readingStatus, tags, url, abstract, notes
    } = req.body;
    const { title, authors, publicationDate } = metadata;
    const tagList = Array.isArray(tags)
      ? tags
      : (tags ? tags.split(',').map(t => t.trim()).filter(Boolean) : []);

    const validStatuses = ['to-read', 'in-progress', 'completed', 'dnf', 'dropped'];
    const finalStatus = validStatuses.includes(readingStatus) ? readingStatus : 'to-read';

    const paper = await findOrCreatePaper({ title, authors, doi, publicationDate, journal, url, abstract, academicClassification }, req, res);
    if (!paper) return;

    const existing = await UserPaper.findOne({ userId: subjectId, paperId: paper._id });
    if (existing) {
      return res.status(409).json({ error: 'This paper is already in your library.' });
    }

    const userPaper = await UserPaper.create({
      userId: subjectId,
      paperId: paper._id,
      readingStatus: finalStatus,
      category: category.trim(),
      tags: tagList,
      personalNotes: notes,
      dateStarted: finalStatus === 'in-progress' ? new Date() : undefined,
      dateRead: finalStatus === 'completed' ? new Date() : undefined
    });

    res.status(201).json(shapeEntry(userPaper, paper));
  } catch (err) {
    if (err instanceof DoiClaimError) {
      return res.status(err.status).json({ code: err.code, error: err.message });
    }
    if (err instanceof SharedDoiConflictError) {
      return res.status(409).json({ code: 'SHARED_DOI_METADATA_CONFLICT', error: 'This DOI is already associated with conflicting shared metadata. Correct or remove the DOI before saving.' });
    }
    if (err instanceof InvalidDoiError) {
      return res.status(400).json({ code: 'INVALID_DOI', error: 'Provide a valid DOI or omit it.' });
    }
    if (err instanceof InvalidPaperInputError || err instanceof InvalidManualMetadataError || err.name === 'ValidationError') {
      return res.status(400).json({ code: 'INVALID_PAPER_INPUT', error: 'Invalid paper fields or unsupported source/externalId. Check the entered metadata and personal fields.' });
    }
    if (err.code === 11000) {
      return res.status(409).json({ error: 'This paper is already in your library.' });
    }
    console.error('createPaper error:', err);
    res.status(500).json({ error: 'Could not save the paper. Please try again.' });
  }
};

function buildLibraryFacets(shapedEntries) {
  const categorySet = new Set();
  const domainMap = new Map();
  const fieldMap = new Map();
  const subfieldMap = new Map();
  let hasUnclassified = false;

  for (const p of shapedEntries) {
    if (typeof p.category === 'string' && p.category.trim()) {
      categorySet.add(p.category.trim());
    }
    const cls = p.academicClassification;
    if (!cls || (!cls.domain?.id && !cls.field?.id && !cls.subfield?.id)) {
      hasUnclassified = true;
      continue;
    }
    const domainId = cls.domain?.id || null;
    const fieldId = cls.field?.id || null;
    if (cls.domain?.id && cls.domain?.name && !domainMap.has(cls.domain.id)) {
      domainMap.set(cls.domain.id, { id: cls.domain.id, name: cls.domain.name });
    }
    if (cls.field?.id && cls.field?.name && !fieldMap.has(cls.field.id)) {
      fieldMap.set(cls.field.id, { id: cls.field.id, name: cls.field.name, domainId });
    }
    if (cls.subfield?.id && cls.subfield?.name && !subfieldMap.has(cls.subfield.id)) {
      subfieldMap.set(cls.subfield.id, { id: cls.subfield.id, name: cls.subfield.name, fieldId, domainId });
    }
  }

  const byName = (a, b) => a.name.localeCompare(b.name);
  return {
    categories: [...categorySet].sort((a, b) => a.localeCompare(b)),
    domains: [...domainMap.values()].sort(byName),
    fields: [...fieldMap.values()].sort(byName),
    subfields: [...subfieldMap.values()].sort(byName),
    hasUnclassified
  };
}

exports.getMyPapers = async (req, res) => {
  try {
    const query = req.query || {};
    const wantsPagination = query.page !== undefined || query.limit !== undefined;
    const subjectId = getResearchSubjectId(req);

    // When paginating, derive complete user-scoped filter facets before
    // applying page slices or active filter criteria so dropdowns remain
    // complete without downloading the full library to the browser.
    let facets = null;
    if (wantsPagination) {
      const allEntries = await UserPaper.find({ userId: subjectId })
        .sort({ dateAdded: -1, _id: -1 })
        .populate('paperId');
      const allShaped = allEntries
        .filter(e => e.paperId)
        .map(e => shapeEntry(e, e.paperId));
      facets = buildLibraryFacets(allShaped);
      var shaped = allShaped;
      if (typeof query.category === 'string' && query.category.trim() && query.category.trim() !== 'all') {
        const targetCategory = query.category.trim();
        shaped = shaped.filter(p => p.category === targetCategory);
      }
      if (typeof query.status === 'string' && VALID_STATUSES.includes(query.status)) {
        shaped = shaped.filter(p => p.readingStatus === query.status);
      }
    } else {
      const filter = { userId: subjectId };
      if (typeof query.category === 'string' && query.category.trim() && query.category.trim() !== 'all') {
        filter.category = query.category.trim();
      }
      if (typeof query.status === 'string' && VALID_STATUSES.includes(query.status)) {
        filter.readingStatus = query.status;
      }

      const entries = await UserPaper.find(filter)
        .sort({ dateAdded: -1, _id: -1 })
        .populate('paperId');

      var shaped = entries
        .filter(e => e.paperId)
        .map(e => shapeEntry(e, e.paperId));
    }

    const search = typeof query.q === 'string' ? query.q.trim().toLowerCase() : '';
    if (search) {
      shaped = shaped.filter(p =>
        (p.title || '').toLowerCase().includes(search) ||
        (p.author || '').toLowerCase().includes(search) ||
        (p.journal || '').toLowerCase().includes(search) ||
        (Array.isArray(p.tags) && p.tags.some(t => String(t).toLowerCase().includes(search)))
      );
    }

    if (typeof query.domain === 'string' && query.domain && query.domain !== 'all') {
      if (query.domain === 'unclassified') {
        shaped = shaped.filter(p => !p.academicClassification?.domain?.id);
      } else {
        shaped = shaped.filter(p => p.academicClassification?.domain?.id === query.domain);
      }
    }
    if (typeof query.field === 'string' && query.field && query.field !== 'all') {
      shaped = shaped.filter(p => p.academicClassification?.field?.id === query.field);
    }
    if (typeof query.subfield === 'string' && query.subfield && query.subfield !== 'all') {
      shaped = shaped.filter(p => p.academicClassification?.subfield?.id === query.subfield);
    }

    if (!wantsPagination) {
      return res.json(shaped);
    }

    const rawLimit = Number.parseInt(query.limit, 10);
    const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 100) : 24;
    const total = shaped.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const rawPage = Number.parseInt(query.page, 10);
    const page = Number.isInteger(rawPage) && rawPage > 0 ? Math.min(rawPage, totalPages) : 1;
    const offset = (page - 1) * limit;
    const items = shaped.slice(offset, offset + limit);

    return res.json({
      items,
      total,
      page,
      limit,
      totalPages,
      hasMore: page < totalPages,
      facets
    });
  } catch (err) {
    console.error('getMyPapers error:', err);
    res.status(500).json({ error: 'Could not load your library. Please try again.' });
  }
};

exports.getPaperById = async (req, res) => {
  try {
    if (typeof req.params?.id !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.id)) {
      return res.status(404).json({ error: 'Paper not found in your library.' });
    }

    const entry = await UserPaper.findOne({
      _id: req.params.id,
      userId: getResearchSubjectId(req)
    }).populate('paperId');

    if (!entry || !entry.paperId) {
      return res.status(404).json({ error: 'Paper not found in your library.' });
    }

    res.json(shapeEntry(entry, entry.paperId, { includeCanonical: true }));
  } catch (err) {
    console.error('getPaperById error:', err);
    res.status(500).json({ error: 'Could not load this paper. Please try again.' });
  }
};

exports.updatePaper = async (req, res) => {
  try {
    // The route ID identifies a personal library entry, never a shared Paper.
    if (!/^[a-fA-F0-9]{24}$/.test(req.params.id)) {
      return res.status(404).json({ error: 'Paper not found in your library.' });
    }

    const entry = await UserPaper.findOne({
      _id: req.params.id,
      userId: getResearchSubjectId(req)
    }).populate('paperId');

    if (!entry || !entry.paperId) {
      return res.status(404).json({ error: 'Paper not found in your library.' });
    }

    const editableFields = ['category', 'tags', 'readingStatus', 'notes'];
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({ error: 'An object containing personal library fields is required.' });
    }
    if (Object.keys(req.body).some(field => !editableFields.includes(field))) {
      return res.status(400).json({
        error: 'Only category, tags, readingStatus, and notes may be edited. Shared paper metadata, ownership, and other fields are read-only.'
      });
    }

    const { category, tags, readingStatus, notes } = req.body;
    const validStatuses = ['to-read', 'in-progress', 'completed', 'dnf', 'dropped'];
    if (category !== undefined && (typeof category !== 'string' || !category.trim())) {
      return res.status(400).json({ error: 'Category must be a non-empty string.' });
    }
    if (notes !== undefined && typeof notes !== 'string') {
      return res.status(400).json({ error: 'Notes must be a string.' });
    }
    if (tags !== undefined && typeof tags !== 'string' &&
        !(Array.isArray(tags) && tags.every(tag => typeof tag === 'string'))) {
      return res.status(400).json({ error: 'Tags must be a comma-separated string or an array of strings.' });
    }
    if (readingStatus !== undefined && !validStatuses.includes(readingStatus)) {
      return res.status(400).json({ error: 'Invalid reading status.' });
    }

    if (category !== undefined) entry.category = category.trim();
    if (notes !== undefined) entry.personalNotes = notes;
    if (tags !== undefined) {
      entry.tags = Array.isArray(tags)
        ? tags
        : tags.split(',').map(t => t.trim()).filter(Boolean);
    }
    if (readingStatus !== undefined && validStatuses.includes(readingStatus)) {
      const wasStatus = entry.readingStatus;
      entry.readingStatus = readingStatus;
      if (readingStatus === 'in-progress' && !entry.dateStarted) {
        entry.dateStarted = new Date();
      }
      if (readingStatus === 'completed' && wasStatus !== 'completed') {
        entry.dateRead = new Date();
      } else if (wasStatus === 'completed' && readingStatus !== 'completed') {
        entry.dateRead = undefined;
      }
    }

    await entry.save();

    res.json(shapeEntry(entry, entry.paperId, { includeCanonical: true }));
  } catch (err) {
    if (err.name === 'ValidationError') {
      return res.status(400).json({ error: 'Invalid personal library fields.' });
    }
    console.error('updatePaper error:', err);
    res.status(500).json({ error: 'Could not update the paper. Please try again.' });
  }
};

function currentOverrideVersion(entry) {
  return Number.isSafeInteger(entry?.metadataOverrideVersion) && entry.metadataOverrideVersion >= 0
    ? entry.metadataOverrideVersion
    : 0;
}

function buildAtomicOverrideFilter(entryId, subjectId, expectedOverrideVersion, expectedUpdatedAt) {
  const filter = { _id: entryId, userId: subjectId };
  if (expectedOverrideVersion !== null) {
    if (expectedOverrideVersion === 0) {
      // Match legacy records that predate metadataOverrideVersion or start at 0.
      filter.$or = [
        { metadataOverrideVersion: 0 },
        { metadataOverrideVersion: { $exists: false } }
      ];
    } else {
      filter.metadataOverrideVersion = expectedOverrideVersion;
    }
  } else if (expectedUpdatedAt) {
    filter.updatedAt = new Date(expectedUpdatedAt);
  }
  return filter;
}

exports.updatePaperMetadataOverrides = async (req, res) => {
  try {
    if (typeof req.params?.id !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.id)) {
      return res.status(404).json({ error: 'Paper not found in your library.' });
    }

    const { updates, expectedUpdatedAt, expectedOverrideVersion } = validateOverridePatch(req.body);
    const subjectId = getResearchSubjectId(req);

    const entry = await UserPaper.findOne({
      _id: req.params.id,
      userId: subjectId
    }).populate('paperId');

    if (!entry || !entry.paperId) {
      return res.status(404).json({ error: 'Paper not found in your library.' });
    }

    if (expectedOverrideVersion !== null && currentOverrideVersion(entry) !== expectedOverrideVersion) {
      return res.status(409).json({
        code: 'METADATA_EDIT_CONFLICT',
        error: 'This paper was modified in another tab or session. Refresh to review the latest version before saving.',
        latest: shapeEntry(entry, entry.paperId, { includeCanonical: true })
      });
    }

    if (expectedOverrideVersion === null && expectedUpdatedAt && entry.updatedAt &&
        new Date(entry.updatedAt).toISOString() !== new Date(expectedUpdatedAt).toISOString()) {
      return res.status(409).json({
        code: 'METADATA_EDIT_CONFLICT',
        error: 'This paper was modified in another tab or session. Refresh to review the latest version before saving.',
        latest: shapeEntry(entry, entry.paperId, { includeCanonical: true })
      });
    }

    const current = extractOverrides(entry);
    for (const [field, value] of Object.entries(updates)) {
      if (value === null) delete current[field];
      else current[field] = value;
    }
    const nextOverrides = Object.keys(current).length ? current : undefined;
    const hasConcurrencyGuard = expectedOverrideVersion !== null || Boolean(expectedUpdatedAt);

    if (typeof UserPaper.findOneAndUpdate === 'function') {
      const filter = buildAtomicOverrideFilter(
        req.params.id,
        subjectId,
        expectedOverrideVersion,
        expectedUpdatedAt
      );
      const updateOp = {
        ...(nextOverrides ? { $set: { metadataOverrides: nextOverrides } } : { $unset: { metadataOverrides: 1 } }),
        $inc: { metadataOverrideVersion: 1 }
      };
      const updated = await UserPaper.findOneAndUpdate(
        filter,
        updateOp,
        { new: true, runValidators: true }
      ).populate('paperId');
      if (!updated) {
        if (hasConcurrencyGuard) {
          const latest = await UserPaper.findOne({ _id: req.params.id, userId: subjectId }).populate('paperId');
          if (!latest || !latest.paperId) {
            return res.status(404).json({ error: 'Paper not found in your library.' });
          }
          return res.status(409).json({
            code: 'METADATA_EDIT_CONFLICT',
            error: 'This paper was modified in another tab or session. Refresh to review the latest version before saving.',
            latest: shapeEntry(latest, latest.paperId, { includeCanonical: true })
          });
        }
        return res.status(404).json({ error: 'Paper not found in your library.' });
      }
      return res.json(shapeEntry(updated, updated.paperId, { includeCanonical: true }));
    }

    entry.metadataOverrides = nextOverrides;
    entry.metadataOverrideVersion = currentOverrideVersion(entry) + 1;
    await entry.save();

    return res.json(shapeEntry(entry, entry.paperId, { includeCanonical: true }));
  } catch (err) {
    if (err instanceof MetadataValidationError) {
      return res.status(400).json({ code: err.code, error: err.message });
    }
    if (err.name === 'ValidationError') {
      return res.status(400).json({ code: 'INVALID_METADATA_OVERRIDE', error: 'Invalid paper metadata override fields.' });
    }
    console.error('updatePaperMetadataOverrides error:', err);
    res.status(500).json({ error: 'Could not update paper details. Please try again.' });
  }
};

exports.resetPaperMetadataOverrides = async (req, res) => {
  try {
    if (typeof req.params?.id !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.id)) {
      return res.status(404).json({ error: 'Paper not found in your library.' });
    }
    const rawExpected = req.body?.expectedUpdatedAt ?? req.query?.expectedUpdatedAt;
    if (rawExpected !== undefined && (typeof rawExpected !== 'string' || !Number.isFinite(Date.parse(rawExpected)))) {
      return res.status(400).json({
        code: 'INVALID_METADATA_OVERRIDE',
        error: 'expectedUpdatedAt must be a valid ISO-8601 timestamp.'
      });
    }
    const rawExpectedVersion = req.body?.expectedOverrideVersion ?? req.query?.expectedOverrideVersion;
    let expectedOverrideVersion = null;
    if (rawExpectedVersion !== undefined) {
      const parsed = typeof rawExpectedVersion === 'string' && /^\d+$/.test(rawExpectedVersion)
        ? Number(rawExpectedVersion)
        : rawExpectedVersion;
      if (!Number.isSafeInteger(parsed) || parsed < 0) {
        return res.status(400).json({
          code: 'INVALID_METADATA_OVERRIDE',
          error: 'expectedOverrideVersion must be a non-negative integer.'
        });
      }
      expectedOverrideVersion = parsed;
    }
    const subjectId = getResearchSubjectId(req);
    const entry = await UserPaper.findOne({
      _id: req.params.id,
      userId: subjectId
    }).populate('paperId');

    if (!entry || !entry.paperId) {
      return res.status(404).json({ error: 'Paper not found in your library.' });
    }

    if (expectedOverrideVersion !== null && currentOverrideVersion(entry) !== expectedOverrideVersion) {
      return res.status(409).json({
        code: 'METADATA_EDIT_CONFLICT',
        error: 'This paper was modified in another tab or session. Refresh to review the latest version before saving.',
        latest: shapeEntry(entry, entry.paperId, { includeCanonical: true })
      });
    }

    if (expectedOverrideVersion === null && rawExpected && entry.updatedAt &&
        new Date(entry.updatedAt).toISOString() !== new Date(rawExpected).toISOString()) {
      return res.status(409).json({
        code: 'METADATA_EDIT_CONFLICT',
        error: 'This paper was modified in another tab or session. Refresh to review the latest version before saving.',
        latest: shapeEntry(entry, entry.paperId, { includeCanonical: true })
      });
    }

    const hasConcurrencyGuard = expectedOverrideVersion !== null || Boolean(rawExpected);
    if (typeof UserPaper.findOneAndUpdate === 'function') {
      const filter = buildAtomicOverrideFilter(
        req.params.id,
        subjectId,
        expectedOverrideVersion,
        rawExpected
      );
      const updated = await UserPaper.findOneAndUpdate(
        filter,
        { $unset: { metadataOverrides: 1 }, $inc: { metadataOverrideVersion: 1 } },
        { new: true, runValidators: true }
      ).populate('paperId');
      if (!updated) {
        if (hasConcurrencyGuard) {
          const latest = await UserPaper.findOne({ _id: req.params.id, userId: subjectId }).populate('paperId');
          if (!latest || !latest.paperId) {
            return res.status(404).json({ error: 'Paper not found in your library.' });
          }
          return res.status(409).json({
            code: 'METADATA_EDIT_CONFLICT',
            error: 'This paper was modified in another tab or session. Refresh to review the latest version before saving.',
            latest: shapeEntry(latest, latest.paperId, { includeCanonical: true })
          });
        }
        return res.status(404).json({ error: 'Paper not found in your library.' });
      }
      return res.json(shapeEntry(updated, updated.paperId, { includeCanonical: true }));
    }

    entry.metadataOverrides = undefined;
    entry.metadataOverrideVersion = currentOverrideVersion(entry) + 1;
    await entry.save();
    return res.json(shapeEntry(entry, entry.paperId, { includeCanonical: true }));
  } catch (err) {
    console.error('resetPaperMetadataOverrides error:', err);
    res.status(500).json({ error: 'Could not reset paper details. Please try again.' });
  }
};

exports.deletePaper = async (req, res) => {
  try {
    if (typeof req.params?.id !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.id)) {
      return res.status(404).json({ error: 'Paper not found in your library.' });
    }
    const { removeLibraryPaper } = require('../services/reminderCleanup');
    const removed = await removeLibraryPaper(getResearchSubjectId(req), req.params.id);
    if (!removed) {
      return res.status(404).json({ error: 'Paper not found in your library.' });
    }
    res.json({ message: 'Removed from your library.' });
  } catch (err) {
    console.error('deletePaper error:', err);
    res.status(500).json({ error: 'Could not remove the paper. Please try again.' });
  }
};

// NEW — academic database search (OpenAlex for now). Returns normalized
// results; nothing is saved until the user picks one and confirms via
// the regular createPaper flow (spec section 8: review before saving).
exports.searchPapers = async (req, res) => {
  try {
    const q = (req.query.q || '').trim();
    if (!q) {
      return res.status(400).json({ error: 'Search query is required.' });
    }
    const rawPage = Number.parseInt(req.query.page, 10);
    const page = Number.isInteger(rawPage) && rawPage > 0 ? Math.min(rawPage, 50) : 1;
    const searchResponse = await searchAcademicPapers(q, getResearchSubjectId(req), { page });
    res.set('Cache-Control', 'no-store');
    if (Array.isArray(searchResponse)) {
      return res.json(searchResponse);
    }
    res.set('X-Search-Page', String(searchResponse.page || page));
    res.set('X-Search-Has-More', String(Boolean(searchResponse.hasMore)));
    if (Number.isInteger(searchResponse.totalCount)) {
      res.set('X-Search-Total-Count', String(searchResponse.totalCount));
    }
    return res.json(searchResponse.results || []);
  } catch (err) {
    console.error('searchPapers error:', err);
    res.status(502).json({ error: "Couldn't reach the academic database. Please try again." });
  }
};
