const express = require('express');
const router = express.Router();
const { csrfToken } = require('../middleware/csrf');
const { ensureAuthenticated } = require('../middleware/authMiddleware');
const { publicUser, updateProfile } = require('../controllers/profileController');
const { getIdentityContext } = require('../middleware/identityContext');
// Startup validation guarantees an explicit mode. Defaulting only inside isolated
// module tests preserves their historical Passport fixture without affecting runtime.
const configuredProvider = typeof process === 'object' ? process.env.IDENTITY_PROVIDER : undefined;
const passport = configuredProvider === 'development' || configuredProvider === 'parent' ? null : require('passport');

router.get('/csrf-token', csrfToken);
// The central /api CSRF middleware runs before this authenticated update route.
router.put('/profile', ensureAuthenticated, updateProfile);

// Step 1: user clicks "Sign in with Google" -> hits this -> redirects to Google
const passportUnavailable = (req, res) => res.status(401).json({ error: 'Google authentication is not available in this mode.' });
router.get('/google', passport ? passport.authenticate('google', { scope: ['profile', 'email'] }) : passportUnavailable);

// Step 2: Google redirects back here after the user approves
router.get('/google/callback',
  (req, res, next) => {
    // A callback must not be interpreted as a new authorization request.
    if (typeof req.query.code !== 'string' || !req.query.code) {
      return res.redirect('/?error=auth_failed');
    }
    next();
  },
  passport ? passport.authenticate('google', { failureRedirect: '/?error=auth_failed' }) : passportUnavailable,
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
router.post('/logout', ensureAuthenticated, (req, res, next) => {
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
  if (typeof req.isAuthenticated === 'function' && req.isAuthenticated()) {
    res.json({
      isAuthenticated: true,
      user: publicUser(req.user)
    });
  } else if (getIdentityContext(req)?.provider === 'development') {
    res.json({
      isAuthenticated: true,
      accountAuthenticated: false,
      identityProvider: 'development',
      user: { name: 'Local development', email: '', profileImage: '', bio: '' }
    });
  } else if (getIdentityContext(req)?.provider === 'parent') {
    res.json({
      isAuthenticated: false,
      accountAuthenticated: false,
      identityProvider: 'parent'
    });
  } else {
    res.json({ isAuthenticated: false });
  }
});

module.exports = router;

