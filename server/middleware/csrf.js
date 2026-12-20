const { randomBytes, timingSafeEqual } = require('node:crypto');
const { ensureAuthenticated } = require('./authMiddleware');
const { getIdentityContext } = require('./identityContext');

const validToken = value => typeof value === 'string' && value.length === 64 && /^[a-f0-9]{64}$/.test(value);
const ensureCsrfAccess = (req, res, next) => getIdentityContext(req)?.provider === 'development'
  ? next() : ensureAuthenticated(req, res, next);

function csrfProtection(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  ensureCsrfAccess(req, res, () => {
    const supplied = req.headers['x-csrf-token'];
    const stored = req.session?.csrfToken;
    if (!validToken(supplied) || !validToken(stored) ||
        !timingSafeEqual(Buffer.from(supplied, 'hex'), Buffer.from(stored, 'hex'))) {
      return res.status(403).json({ code: 'CSRF_INVALID', error: 'Invalid or missing CSRF token.' });
    }
    next();
  });
}

function csrfToken(req, res) {
  res.set('Cache-Control', 'no-store');
  ensureCsrfAccess(req, res, () => {
    if (!req.session) return res.status(401).json({ error: 'You must be logged in to do that.' });
    if (!validToken(req.session.csrfToken)) req.session.csrfToken = randomBytes(32).toString('hex');
    // Persist before responding so the next request can validate the token.
    req.session.save(err => {
      if (err) return res.status(500).json({ error: 'Could not prepare the request. Please try again.' });
      res.json({ csrfToken: req.session.csrfToken });
    });
  });
}

module.exports = { csrfProtection, csrfToken };
