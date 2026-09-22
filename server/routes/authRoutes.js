const express = require('express');
const passport = require('passport');
const router = express.Router();

// Step 1: user clicks "Sign in with Google" -> hits this -> redirects to Google
router.get('/google',
  passport.authenticate('google', { scope: ['profile', 'email'] })
);

// Step 2: Google redirects back here after the user approves
router.get('/google/callback',
  passport.authenticate('google', { failureRedirect: '/?error=auth_failed' }),
  (req, res) => {
    // Successful login -> send them to the dashboard
    res.redirect('/dashboard.html');
  }
);

// Logout
router.post('/logout', (req, res, next) => {
  req.logout((err) => {
    if (err) return next(err);
    req.session.destroy(() => {
      res.clearCookie('connect.sid');
      res.json({ message: 'Logged out successfully' });
    });
  });
});

// Lets frontend JS ask "am I logged in, and as who?"
router.get('/me', (req, res) => {
  if (req.isAuthenticated()) {
    res.json({
      isAuthenticated: true,
      user: {
        name: req.user.name,
        email: req.user.email,
        profileImage: req.user.profileImage
      }
    });
  } else {
    res.json({ isAuthenticated: false });
  }
});

module.exports = router;

