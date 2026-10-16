const User = require('../models/User');

function publicUser(user) {
  return { name: user.name, email: user.email, profileImage: user.profileImage, bio: user.bio || '' };
}

async function updateProfile(req, res) {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some(key => !['name', 'bio'].includes(key)) ||
      typeof body.name !== 'string' || typeof body.bio !== 'string') {
    return res.status(400).json({ error: 'Only display name and bio may be updated.' });
  }
  const name = body.name.trim(), bio = body.bio.trim();
  if (!name || name.length > 80 || bio.length > 200 || /[<>\u0000-\u001f\u007f]/.test(name) || /[<>\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(bio)) {
    return res.status(400).json({ error: 'Use a name of 1–80 characters and a bio of up to 200 characters, as plain text.' });
  }
  try {
    // Identity comes only from Passport, never the body, URL, or query string.
    const user = await User.findByIdAndUpdate(req.user._id, { $set: { name, bio } }, { new: true, runValidators: true });
    if (!user) return res.status(404).json({ error: 'Your account could not be found.' });
    res.set('Cache-Control', 'no-store');
    res.json({ user: publicUser(user) });
  } catch {
    res.status(500).json({ error: 'Could not save your profile. Please try again.' });
  }
}

module.exports = { publicUser, updateProfile };
