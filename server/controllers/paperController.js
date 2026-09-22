const Paper = require('../models/Paper');
const UserPaper = require('../models/UserPaper');
const { searchAcademicPapers } = require('../services/academic/academicSearchService');

function normalizeTitle(title) {
  return title.trim().toLowerCase().replace(/\s+/g, ' ');
}

async function findOrCreatePaper({ title, authors, doi, publicationDate, journal, url, abstract, citationCount }) {
  let paper = null;

  if (doi) {
    paper = await Paper.findOne({ doi: doi.trim() });
  }
  if (!paper) {
    const normalized = normalizeTitle(title);
    paper = await Paper.findOne({ title: new RegExp(`^${normalized}$`, 'i') });
  }
  if (paper) return paper;

  paper = await Paper.create({
    title: title.trim(),
    authors,
    doi: doi ? doi.trim() : undefined,
    publicationDate,
    journal,
    url,
    abstract,
    citationCount,
    source: 'manual'
  });
  return paper;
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
    const {
      title, author, publicationDate, category, readingStatus,
      doi, tags, url, abstract, notes
    } = req.body;

    if (!title || !author || !category || !readingStatus) {
      return res.status(400).json({ error: 'Title, author, category, and reading status are required.' });
    }

    const authors = author.split(',').map(a => a.trim()).filter(Boolean);
    const tagList = Array.isArray(tags)
      ? tags
      : (tags ? tags.split(',').map(t => t.trim()).filter(Boolean) : []);

    const validStatuses = ['to-read', 'in-progress', 'completed', 'dnf', 'dropped'];
    const finalStatus = validStatuses.includes(readingStatus) ? readingStatus : 'to-read';

    const paper = await findOrCreatePaper({ title, authors, doi, publicationDate, url, abstract });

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
    const entry = await UserPaper.findOneAndDelete({
      _id: req.params.id,
      userId: req.user._id
    });
    if (!entry) {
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
    const results = await searchAcademicPapers(q);
    res.json(results);
  } catch (err) {
    console.error('searchPapers error:', err);
    res.status(502).json({ error: "Couldn't reach the academic database. Please try again." });
  }
};