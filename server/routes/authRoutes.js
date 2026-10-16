const express = require('express');
const passport = require('passport');
const router = express.Router();
const { csrfToken } = require('../middleware/csrf');
const { ensureAuthenticated } = require('../middleware/authMiddleware');
const { publicUser, updateProfile } = require('../controllers/profileController');

router.get('/csrf-token', csrfToken);
// The central /api CSRF middleware runs before this authenticated update route.
router.put('/profile', ensureAuthenticated, updateProfile);

// Step 1: user clicks "Sign in with Google" -> hits this -> redirects to Google
router.get('/google',
  passport.authenticate('google', { scope: ['profile', 'email'] })
);

// Step 2: Google redirects back here after the user approves
router.get('/google/callback',
  (req, res, next) => {
    // A callback must not be interpreted as a new authorization request.
    if (typeof req.query.code !== 'string' || !req.query.code) {
      return res.redirect('/?error=auth_failed');
    }
    next();
  },
  passport.authenticate('google', { failureRedirect: '/?error=auth_failed' }),
  (req, res) => {
    // Successful login -> send them to the dashboard
    res.redirect('/dashboard.html');
  },
  (err, req, res, next) => {
    // State-store, provider, and persistence errors stay inside this route.
    res.redirect('/?error=auth_failed');
  }
);

// Logout
router.post('/logout', (req, res, next) => {
  req.logout((err) => {
    if (err) return next(err);
    req.session.destroy((err) => {
      if (err) return next(err);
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
      user: publicUser(req.user)
    });
  } else {
    res.json({ isAuthenticated: false });
  }
});

module.exports = router;

