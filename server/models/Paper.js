const mongoose = require('mongoose');
const { validClassification } = require('../services/academic/academicClassification');

const taxonomySchema = new mongoose.Schema({
  id: { type: String, required: true, maxlength: 100 },
  name: { type: String, required: true, maxlength: 200 }
}, { _id: false });
const topicSchema = new mongoose.Schema({
  id: { type: String, required: true, maxlength: 100 },
  name: { type: String, required: true, maxlength: 200 },
  score: { type: Number, min: 0, max: 1, validate: Number.isFinite }
}, { _id: false });
const classificationSchema = new mongoose.Schema({
  provider: { type: String, enum: ['openalex'], required: true },
  method: { type: String, enum: ['work'], required: true },
  sourceId: { type: String, required: true, maxlength: 100 },
  domain: { type: taxonomySchema, required: true },
  field: { type: taxonomySchema, required: true },
  subfield: { type: taxonomySchema, required: true },
  primaryTopic: { type: topicSchema, required: true },
  topics: { type: [topicSchema], default: [], validate: value => value.length <= 3 }
}, { _id: false });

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
  academicClassification: { type: classificationSchema, default: undefined,
    validate: value => value == null || validClassification(value.toObject()) },
  createdAt: { type: Date, default: Date.now }
});

// Speeds up the duplicate-detection lookups in paperController.js
paperSchema.index({ doi: 1 });
paperSchema.index({ title: 1 });

module.exports = mongoose.model('Paper', paperSchema);
