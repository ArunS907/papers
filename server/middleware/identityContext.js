const { Types } = require('mongoose');

const identityKey = Symbol('papers.identityContext');

function validSubjectId(value) {
  return value instanceof Types.ObjectId ||
    typeof value === 'string' && /^[a-fA-F0-9]{24}$/.test(value);
}

function setIdentity(req, provider, subjectId) {
  Object.defineProperty(req, identityKey, {
    value: Object.freeze({ provider, subjectId }), enumerable: false,
    writable: false, configurable: false
  });
}

function resolvePassportIdentity(req, res, next) {
  if (typeof req.isAuthenticated === 'function' && req.isAuthenticated() && validSubjectId(req.user?._id)) {
    setIdentity(req, 'passport', req.user._id);
  }
  next();
}

const IDENTITY_CONTRACT = Object.freeze({
  version: '1.0.0-draft',
  standaloneProviders: Object.freeze(['passport', 'development']),
  deferredProviders: Object.freeze(['parent']),
  requiredClaims: Object.freeze(['provider', 'subjectId']),
  parentRequiredClaims: Object.freeze([
    'provider',
    'subjectId',
    'issuer',
    'authContext',
    'accountStatus',
    'entitlements',
    'verified',
    'issuedAt',
    'expiresAt'
  ]),
  requiredEntitlement: 'papers:access'
});

function createIdentityResolver({ identityProvider, developmentIdentityUserId } = {}) {
  if (identityProvider === 'passport') return resolvePassportIdentity;
  if (identityProvider === 'development' && typeof developmentIdentityUserId === 'string' &&
      /^[a-fA-F0-9]{24}$/.test(developmentIdentityUserId)) {
    const subjectId = new Types.ObjectId(developmentIdentityUserId);
    return function resolveDevelopmentIdentity(req, res, next) {
      setIdentity(req, 'development', subjectId);
      next();
    };
  }
  if (identityProvider === 'parent') {
    throw new Error('Parent identity provider adapter is not implemented; fail-closed');
  }
  throw new Error('Valid identity provider configuration is required');
}

function getIdentityContext(req) {
  return req?.[identityKey];
}

function getResearchSubjectId(req) {
  const identity = getIdentityContext(req);
  if (!identity || !['passport', 'development'].includes(identity.provider) || !validSubjectId(identity.subjectId)) {
    throw new Error('Authenticated Papers identity context is required');
  }
  return identity.subjectId;
}

function requireResearchIdentity(req, res, next) {
  try {
    getResearchSubjectId(req);
    next();
  } catch {
    res.status(401).json({ error: 'You must be logged in to do that.' });
  }
}

module.exports = {
  IDENTITY_CONTRACT,
  resolvePassportIdentity,
  createIdentityResolver,
  requireResearchIdentity,
  getIdentityContext,
  getResearchSubjectId
};
