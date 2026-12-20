const Reminder = require('../models/Reminder');
const UserPaper = require('../models/UserPaper');
const { getResearchSubjectId } = require('../middleware/identityContext');

const objectId = value => typeof value === 'string' && /^[a-f\d]{24}$/i.test(value);
const plainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const fieldsOnly = (body, fields) => plainObject(body) && Object.keys(body).every(key => fields.includes(key));
const notFound = res => res.status(404).json({ error: 'Reminder not found.' });
const badInput = res => res.status(400).json({ error: 'Check the reminder fields and choose a future date and time.' });
const failure = (res, action) => res.status(500).json({ error: `Could not ${action} the reminder. Please try again.` });

function details(body, { allowPastDate = false } = {}) {
  if (typeof body.scheduledFor !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(body.scheduledFor)) return null;
  const scheduledFor = new Date(body.scheduledFor);
  if (!Number.isFinite(scheduledFor.getTime()) || scheduledFor.toISOString() !== body.scheduledFor) return null;
  if (!allowPastDate && scheduledFor.getTime() <= Date.now()) return null;
  const note = body.note === undefined ? '' : body.note;
  const timeZone = body.timeZone === undefined ? '' : body.timeZone;
  if (typeof note !== 'string' || note.trim().length > 240 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(note) ||
      typeof timeZone !== 'string' || timeZone.length > 80) return null;
  if (timeZone && (!/^[A-Za-z_]+(?:\/[A-Za-z0-9_+\-]+)*$/.test(timeZone) || !validTimeZone(timeZone))) return null;
  return { scheduledFor, note: note.trim(), timeZone };
}

function validTimeZone(value) {
  try { new Intl.DateTimeFormat('en', { timeZone: value }); return true; }
  catch { return false; }
}

function dto(reminder, entry) {
  return {
    id: String(reminder._id), libraryEntryId: String(reminder.userPaper),
    paperId: String(entry.paperId._id), paperTitle: entry.paperId.title,
    scheduledFor: new Date(reminder.scheduledFor).toISOString(),
    timeZone: reminder.timeZone || '', note: reminder.note || '',
    completedAt: reminder.completedAt ? new Date(reminder.completedAt).toISOString() : null
  };
}

async function ownedEntry(user, id) {
  return UserPaper.findOne({ _id: id, userId: user }).populate('paperId');
}

exports.list = async (req, res) => {
  try {
    const subjectId = getResearchSubjectId(req);
    const includeCompleted = req.query?.includeCompleted === 'true';
    const filter = includeCompleted ? { user: subjectId } : { user: subjectId, completedAt: null };
    const reminders = await Reminder.find(filter).sort({ scheduledFor: 1 }).lean();
    const ids = reminders.map(reminder => reminder.userPaper);
    const entries = await UserPaper.find({ _id: { $in: ids }, userId: subjectId }).populate('paperId');
    const byId = new Map(entries.filter(entry => entry.paperId).map(entry => [String(entry._id), entry]));
    res.set('Cache-Control', 'no-store');
    res.json({ reminders: reminders.filter(reminder => byId.has(String(reminder.userPaper)))
      .map(reminder => dto(reminder, byId.get(String(reminder.userPaper)))) });
  } catch { failure(res, 'load'); }
};

exports.create = async (req, res) => {
  if (!fieldsOnly(req.body, ['libraryEntryId', 'scheduledFor', 'timeZone', 'note']) ||
      !objectId(req.body.libraryEntryId)) return badInput(res);
  const fields = details(req.body);
  if (!fields) return badInput(res);
  try {
    const subjectId = getResearchSubjectId(req);
    const entry = await ownedEntry(subjectId, req.body.libraryEntryId);
    if (!entry || !entry.paperId) return res.status(404).json({ error: 'Paper not found in your library.' });
    const reminder = await Reminder.create({ user: subjectId, userPaper: entry._id, ...fields });
    res.status(201).json({ reminder: dto(reminder, entry) });
  } catch { failure(res, 'save'); }
};

exports.update = async (req, res) => {
  if (!objectId(req.params.id)) return notFound(res);
  if (!fieldsOnly(req.body, ['scheduledFor', 'timeZone', 'note'])) return badInput(res);
  try {
    const subjectId = getResearchSubjectId(req);
    const reminder = await Reminder.findOne({ _id: req.params.id, user: subjectId, completedAt: null });
    if (!reminder) return notFound(res);
    const unchangedSchedule = typeof req.body.scheduledFor === 'string' &&
      new Date(reminder.scheduledFor).toISOString() === req.body.scheduledFor;
    const fields = details(req.body, { allowPastDate: unchangedSchedule });
    if (!fields) return badInput(res);
    const entry = await ownedEntry(subjectId, reminder.userPaper);
    if (!entry || !entry.paperId) return notFound(res);
    Object.assign(reminder, fields);
    await reminder.save();
    res.json({ reminder: dto(reminder, entry) });
  } catch { failure(res, 'update'); }
};

exports.complete = async (req, res) => {
  if (!objectId(req.params.id)) return notFound(res);
  if (!fieldsOnly(req.body, []) || Object.keys(req.body).length) return badInput(res);
  try {
    const subjectId = getResearchSubjectId(req);
    const reminder = await Reminder.findOneAndUpdate(
      { _id: req.params.id, user: subjectId, completedAt: null },
      { $set: { completedAt: new Date() } }, { new: true }
    );
    if (!reminder) return notFound(res);
    res.json({ id: String(reminder._id), completedAt: reminder.completedAt.toISOString() });
  } catch { failure(res, 'complete'); }
};

exports.reopen = async (req, res) => {
  if (!objectId(req.params.id)) return notFound(res);
  if (!fieldsOnly(req.body, []) || Object.keys(req.body).length) return badInput(res);
  try {
    const subjectId = getResearchSubjectId(req);
    const reminder = await Reminder.findOneAndUpdate(
      { _id: req.params.id, user: subjectId, completedAt: { $ne: null } },
      { $set: { completedAt: null } }, { new: true }
    );
    if (!reminder) return notFound(res);
    const entry = await ownedEntry(subjectId, reminder.userPaper);
    if (!entry || !entry.paperId) return notFound(res);
    res.json({ reminder: dto(reminder, entry) });
  } catch { failure(res, 'reopen'); }
};

exports.remove = async (req, res) => {
  if (!objectId(req.params.id)) return notFound(res);
  try {
    const reminder = await Reminder.findOneAndDelete({ _id: req.params.id, user: getResearchSubjectId(req) });
    if (!reminder) return notFound(res);
    res.json({ message: 'Reminder deleted.' });
  } catch { failure(res, 'delete'); }
};
