const mongoose = require('mongoose');

// A UserPaper is one user's relationship to one Paper: their reading
// status, category, tags, and notes. This is the "your library" data —
// the Paper document itself never changes per user.
const metadataOverridesSchema = new mongoose.Schema({
  title: { type: String, trim: true, maxlength: 2000 },
  authors: { type: [String], default: undefined },
  publicationDate: { type: String, trim: true, maxlength: 64 },
  journal: { type: String, trim: true, maxlength: 1000 },
  url: { type: String, trim: true, maxlength: 2048 },
  abstract: { type: String, trim: true, maxlength: 50000 }
}, { _id: false });

const userPaperSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  paperId: { type: mongoose.Schema.Types.ObjectId, ref: 'Paper', required: true },
  readingStatus: {
    type: String,
    enum: ['to-read', 'in-progress', 'completed', 'dnf', 'dropped'],
    default: 'to-read'
  },
  category: { type: String, required: true, trim: true },
  tags: { type: [String], default: [] },
  dateAdded: { type: Date, default: Date.now },
  dateStarted: { type: Date },
  dateRead: { type: Date },
  personalNotes: { type: String },
  pdfReference: { type: String },
  metadataOverrides: { type: metadataOverridesSchema, default: undefined },
  metadataOverrideVersion: { type: Number, default: 0, min: 0 }
}, { timestamps: true });

// A user can't shelve the exact same paper twice
userPaperSchema.index({ userId: 1, paperId: 1 }, { unique: true });

module.exports = mongoose.model('UserPaper', userPaperSchema);