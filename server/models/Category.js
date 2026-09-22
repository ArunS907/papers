const mongoose = require('mongoose');

// Stores the icon chosen for each category name, scoped per user — this is
// what makes "Astrophysics" always show the same icon everywhere, without
// needing a fixed master list of categories.
const categorySchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  name: { type: String, required: true, trim: true },
  icon: { type: String, default: 'bookmark' }
});

categorySchema.index({ userId: 1, name: 1 }, { unique: true });

module.exports = mongoose.model('Category', categorySchema);