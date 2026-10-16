const mongoose = require('mongoose');

const reminderSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  userPaper: { type: mongoose.Schema.Types.ObjectId, ref: 'UserPaper', required: true },
  scheduledFor: { type: Date, required: true, validate: value => value instanceof Date && Number.isFinite(value.getTime()) },
  timeZone: { type: String, trim: true, maxlength: 80 },
  note: { type: String, trim: true, maxlength: 240, default: '' },
  completedAt: { type: Date, default: null }
}, { timestamps: true });

reminderSchema.index({ user: 1, completedAt: 1, scheduledFor: 1 });

module.exports = mongoose.model('Reminder', reminderSchema);
