const Paper = require('../models/Paper');
const UserPaper = require('../models/UserPaper');
const { searchAcademicPapers } = require('../services/academic/academicSearchService');
const { InvalidDoiError } = require('../services/academic/doi');
const { compareMetadata, InvalidManualMetadataError } = require('../services/academic/metadataComparison');
const { lookupCrossrefDoi } = require('../services/academic/crossrefService');
const { newDoiRateLimit } = require('../middleware/externalRateLimit');
const { creationIdentity, hasMetadataConflict, InvalidPaperInputError, SharedDoiConflictError } = require('../services/academic/paperIdentity');

class DoiClaimError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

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
    journal = candidate.journal || journal;
    url = candidate.url || url;
    abstract = candidate.abstract || abstract;
    citationCount = candidate.citationCount;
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
    citationCount,
    source,
    ...(academicClassification ? { academicClassification } : {})
  });
}

function shapeEntry(userPaper, paper) {
  return {
    id: userPaper._id,
    paperId: paper._id,
    title: paper.title,
    author: paper.authors.join(', '),
    doi: paper.doi || '',
    publicationDate: paper.publicationDate || '',
    journal: paper.journal || '',
    url: paper.url || '',
    abstract: paper.abstract || '',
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
}

exports.createPaper = async (req, res) => {
  try {
    const { doi, metadata, academicClassification } = creationIdentity(req.body, req.user._id);
    const {
      category, readingStatus, tags, url, abstract, notes
    } = req.body;
    const { title, authors, publicationDate } = metadata;
    const tagList = Array.isArray(tags)
      ? tags
      : (tags ? tags.split(',').map(t => t.trim()).filter(Boolean) : []);

    const validStatuses = ['to-read', 'in-progress', 'completed', 'dnf', 'dropped'];
    const finalStatus = validStatuses.includes(readingStatus) ? readingStatus : 'to-read';

    const paper = await findOrCreatePaper({ title, authors, doi, publicationDate, url, abstract, academicClassification }, req, res);
    if (!paper) return;

    const existing = await UserPaper.findOne({ userId: req.user._id, paperId: paper._id });
    if (existing) {
      return res.status(409).json({ error: 'This paper is already in your library.' });
    }

    const userPaper = await UserPaper.create({
      userId: req.user._id,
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

exports.getMyPapers = async (req, res) => {
  try {
    const entries = await UserPaper.find({ userId: req.user._id })
      .sort({ dateAdded: -1 })
      .populate('paperId');

    const shaped = entries
      .filter(e => e.paperId)
      .map(e => shapeEntry(e, e.paperId));

    res.json(shaped);
  } catch (err) {
    console.error('getMyPapers error:', err);
    res.status(500).json({ error: 'Could not load your library. Please try again.' });
  }
};

exports.getPaperById = async (req, res) => {
  try {
    const entry = await UserPaper.findOne({
      _id: req.params.id,
      userId: req.user._id
    }).populate('paperId');

    if (!entry || !entry.paperId) {
      return res.status(404).json({ error: 'Paper not found in your library.' });
    }

    res.json(shapeEntry(entry, entry.paperId));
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
      userId: req.user._id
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
      }
    }

    await entry.save();

    res.json(shapeEntry(entry, entry.paperId));
  } catch (err) {
    if (err.name === 'ValidationError') {
      return res.status(400).json({ error: 'Invalid personal library fields.' });
    }
    console.error('updatePaper error:', err);
    res.status(500).json({ error: 'Could not update the paper. Please try again.' });
  }
};

exports.deletePaper = async (req, res) => {
  try {
    const { removeLibraryPaper } = require('../services/reminderCleanup');
    const removed = await removeLibraryPaper(req.user._id, req.params.id);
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
    const results = await searchAcademicPapers(q, req.user._id);
    res.set('Cache-Control', 'no-store');
    res.json(results);
  } catch (err) {
    console.error('searchPapers error:', err);
    res.status(502).json({ error: "Couldn't reach the academic database. Please try again." });
  }
};
