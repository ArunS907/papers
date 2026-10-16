const UserPaper = require('../models/UserPaper');
const Reminder = require('../models/Reminder');

async function removeLibraryPaper(user, id) {
  const session = await UserPaper.db.startSession();
  let removed = false;
  try {
    await session.withTransaction(async () => {
      const entry = await UserPaper.findOneAndDelete({ _id: id, userId: user }).session(session);
      if (!entry) return;
      await Reminder.deleteMany({ user, userPaper: entry._id }).session(session);
      removed = true;
    });
    return removed;
  } finally {
    await session.endSession();
  }
}

module.exports = { removeLibraryPaper };
