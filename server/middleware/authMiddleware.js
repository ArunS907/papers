const { getIdentityContext } = require('./identityContext');

function ensureAuthenticated(req, res, next) {
  if (typeof req.isAuthenticated === 'function' && req.isAuthenticated()) {
    return next();
  }
  res.status(401).json({ error: 'You must be logged in to do that.' });
}

function ensureResearchAuthenticated(req, res, next) {
  const identity = getIdentityContext(req);
  const passportAuthenticated = identity?.provider === 'passport' &&
    typeof req.isAuthenticated === 'function' && req.isAuthenticated();
  const parentAuthenticated = identity?.provider === 'parent' && identity?.verified === true;
  if (passportAuthenticated || identity?.provider === 'development' || parentAuthenticated) return next();
  res.status(401).json({ error: 'You must be logged in to do that.' });
}

module.exports = { ensureAuthenticated, ensureResearchAuthenticated };
