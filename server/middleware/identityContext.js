const { Types } = require('mongoose');
const {
  APPROVED_AT_AUDIENCE,
  ParentAssertionError,
  createParentAssertionVerifier
} = require('../services/identity/parentAssertionVerifier');

const identityKey = Symbol('papers.identityContext');
const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const UNTRUSTED_IDENTITY_HEADERS = Object.freeze([
  'x-user-id',
  'x-owner-id',
  'x-identity-provider',
  'x-forwarded-user',
  'x-authenticated-user',
  'x-parent-sub'
]);

function stripUntrustedIdentityHeaders(req) {
  if (!req || !req.headers || typeof req.headers !== 'object') return;
  for (const h of UNTRUSTED_IDENTITY_HEADERS) {
    delete req.headers[h];
  }
}

function validSubjectId(value) {
  return value instanceof Types.ObjectId ||
    typeof value === 'string' && /^[a-fA-F0-9]{24}$/.test(value);
}

function validParentSubjectId(value) {
  return typeof value === 'string' && UUID_V4_RE.test(value);
}

function setIdentity(req, provider, subjectId, extra = null) {
  const value = extra ? Object.freeze({ provider, subjectId, ...extra }) : Object.freeze({ provider, subjectId });
  Object.defineProperty(req, identityKey, {
    value,
    enumerable: false,
    writable: false,
    configurable: false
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

function createParentIdentityResolver(config = {}) {
  const verifier =
    config.parentVerifier ||
    (config.parentIssuer && config.parentClientId && typeof config.parentJwksProvider === 'function'
      ? createParentAssertionVerifier({
          expectedIssuer: config.parentIssuer,
          expectedClientId: config.parentClientId,
          jwksProvider: config.parentJwksProvider,
          revocationEvaluator: config.parentRevocationEvaluator,
          nowFn: config.parentNowFn
        })
      : null);

  if (!verifier) {
    throw new Error('Parent identity provider adapter is not implemented; fail-closed');
  }

  return function resolveParentIdentity(req, res, next) {
    // Never consult browser session, Passport, cookies, or ambient identity headers in Parent mode.
    stripUntrustedIdentityHeaders(req);
    const authHeader = req?.headers?.authorization || req?.headers?.Authorization;
    if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
      return next();
    }
    try {
      const verified = verifier.verifyAtAssertion(authHeader, {
        expectedAudience: APPROVED_AT_AUDIENCE
      });
      setIdentity(req, 'parent', verified.subjectId, {
        issuer: verified.issuer,
        audience: verified.audience,
        clientId: verified.clientId,
        jti: verified.jti,
        authContext: 'parent-assertion',
        accountStatus: verified.accountStatus,
        entitlements: verified.entitlements,
        verified: true,
        issuedAt: verified.issuedAt,
        expiresAt: verified.expiresAt
      });
      return next();
    } catch (err) {
      if (err instanceof ParentAssertionError && err.status === 503) {
        return res.status(503).json({
          success: false,
          code: err.code || 'IDENTITY_UNAVAILABLE',
          message: 'Parent identity verification is currently unavailable.'
        });
      }
      // Leave identity unset so protected routes fail closed with 401.
      return next();
    }
  };
}

function createIdentityResolver(config = {}) {
  const { identityProvider, developmentIdentityUserId } = config;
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
    return createParentIdentityResolver(config);
  }
  throw new Error('Valid identity provider configuration is required');
}

function getIdentityContext(req) {
  return req?.[identityKey];
}

function getResearchSubjectId(req) {
  const identity = getIdentityContext(req);
  if (!identity) {
    throw new Error('Authenticated Papers identity context is required');
  }
  if (identity.provider === 'parent') {
    if (identity.verified !== true || !validParentSubjectId(identity.subjectId)) {
      throw new Error('Verified Parent identity context is required');
    }
    return identity.subjectId;
  }
  if (!['passport', 'development'].includes(identity.provider) || !validSubjectId(identity.subjectId)) {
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
  UNTRUSTED_IDENTITY_HEADERS,
  stripUntrustedIdentityHeaders,
  resolvePassportIdentity,
  createParentIdentityResolver,
  createIdentityResolver,
  requireResearchIdentity,
  getIdentityContext,
  getResearchSubjectId
};
