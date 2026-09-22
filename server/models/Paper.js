const mongoose = require('mongoose');

// A Paper is the shared academic metadata — one document per real-world
// paper, regardless of how many users have it in their library. This is
// what keeps us from duplicating the same title/abstract for every user
// who saves it (see spec section 10).
const paperSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  authors: { type: [String], required: true },
  abstract: { type: String },
  doi: { type: String, trim: true },
  publicationDate: { type: String }, // kept as free text (year or full date) since sources vary
  journal: { type: String },
  url: { type: String },
  citationCount: { type: Number },
  source: { type: String, default: 'manual' }, // 'manual' | 'openalex' | 'crossref' | 'semanticscholar' (future)
  externalId: { type: String },
  createdAt: { type: Date, default: Date.now }
});

// Speeds up the duplicate-detection lookups in paperController.js
paperSchema.index({ doi: 1 });
paperSchema.index({ title: 1 });

module.exports = mongoose.model('Paper', paperSchema);