class ConfigurationError extends Error {}

function validateEnvironment(env = process.env) {
  const required = ['MONGODB_URI', 'SESSION_SECRET', 'IDENTITY_PROVIDER'];
  const missing = required.filter(key => typeof env[key] !== 'string' || !env[key].trim());
  if (missing.length) throw new ConfigurationError(`Missing required environment variables: ${missing.join(', ')}`);
  if (env.CLASSIFICATION_HANDOFF_SECRET !== undefined && (typeof env.CLASSIFICATION_HANDOFF_SECRET !== 'string' || !env.CLASSIFICATION_HANDOFF_SECRET.trim())) {
    throw new ConfigurationError('Invalid CLASSIFICATION_HANDOFF_SECRET configuration');
  }
  if (!/^mongodb(?:\+srv)?:\/\/\S+$/.test(env.MONGODB_URI)) {
    throw new ConfigurationError('Invalid MONGODB_URI configuration');
  }
  if (env.RENDER === 'true' && env.NODE_ENV !== 'production') {
    throw new ConfigurationError('NODE_ENV must be production on Render');
  }
  if (env.VERCEL === '1' && env.NODE_ENV !== 'production') {
    throw new ConfigurationError('NODE_ENV must be production on Vercel');
  }
  if (!['passport', 'development', 'parent'].includes(env.IDENTITY_PROVIDER)) {
    throw new ConfigurationError('Invalid IDENTITY_PROVIDER configuration');
  }
  let developmentIdentityUserId;
  let parentIssuer;
  let parentClientId;
  let parentJwksProvider;
  if (env.IDENTITY_PROVIDER === 'passport') {
    if (typeof env.DEVELOPMENT_IDENTITY_USER_ID === 'string' && env.DEVELOPMENT_IDENTITY_USER_ID.trim()) {
      throw new ConfigurationError('DEVELOPMENT_IDENTITY_USER_ID must be unset in passport mode');
    }
    const google = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'];
    const missingGoogle = google.filter(key => typeof env[key] !== 'string' || !env[key].trim());
    if (missingGoogle.length) throw new ConfigurationError(`Missing required environment variables: ${missingGoogle.join(', ')}`);
  } else if (env.IDENTITY_PROVIDER === 'parent') {
    if (typeof env.DEVELOPMENT_IDENTITY_USER_ID === 'string' && env.DEVELOPMENT_IDENTITY_USER_ID.trim()) {
      throw new ConfigurationError('DEVELOPMENT_IDENTITY_USER_ID must be unset in parent mode');
    }
    if (['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'].some(key => typeof env[key] === 'string' && env[key].trim())) {
      throw new ConfigurationError('Google OAuth credentials must be unset in parent identity mode');
    }
    const parentReq = ['PARENT_ISSUER_URL', 'PARENT_GATEWAY_CLIENT_ID', 'PARENT_JWKS_JSON'];
    const missingParent = parentReq.filter(key => typeof env[key] !== 'string' || !env[key].trim());
    if (missingParent.length) {
      throw new ConfigurationError(`Missing required environment variables: ${missingParent.join(', ')}`);
    }
    let parsedJwks;
    try {
      parsedJwks = JSON.parse(env.PARENT_JWKS_JSON);
    } catch {
      throw new ConfigurationError('Invalid PARENT_JWKS_JSON configuration');
    }
    if (!parsedJwks || typeof parsedJwks !== 'object' || !Array.isArray(parsedJwks.keys) || parsedJwks.keys.length === 0) {
      throw new ConfigurationError('Invalid PARENT_JWKS_JSON configuration');
    }
    let issuerUrl;
    try {
      issuerUrl = new URL(env.PARENT_ISSUER_URL.trim());
    } catch {
      throw new ConfigurationError('Invalid PARENT_ISSUER_URL configuration');
    }
    if (!['http:', 'https:'].includes(issuerUrl.protocol)) {
      throw new ConfigurationError('Invalid PARENT_ISSUER_URL configuration');
    }
    parentIssuer = env.PARENT_ISSUER_URL.trim();
    parentClientId = env.PARENT_GATEWAY_CLIENT_ID.trim();
    const frozenJwks = Object.freeze(parsedJwks);
    parentJwksProvider = () => frozenJwks;
  } else {
    if (['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'].some(key => typeof env[key] === 'string' && env[key].trim())) {
      throw new ConfigurationError('Google OAuth credentials must be unset in development identity mode');
    }
    if (!['development', 'test'].includes(env.NODE_ENV)) {
      throw new ConfigurationError('NODE_ENV must be development or test for development identity');
    }
    const hostedMarkers = [
      'RENDER', 'VERCEL', 'VERCEL_ENV', 'NETLIFY', 'DEPLOY_PRIME_URL',
      'AWS_LAMBDA_FUNCTION_NAME', 'AWS_EXECUTION_ENV', 'K_SERVICE', 'DYNO',
      'RAILWAY_ENVIRONMENT', 'FLY_APP_NAME', 'WEBSITE_INSTANCE_ID'
    ];
    const present = hostedMarkers.filter(key => Object.prototype.hasOwnProperty.call(env, key));
    if (present.length) {
      throw new ConfigurationError(`Development identity is disabled when hosted environment markers are present: ${present.join(', ')}`);
    }
    if (typeof env.DEVELOPMENT_IDENTITY_USER_ID !== 'string' || !env.DEVELOPMENT_IDENTITY_USER_ID.trim()) {
      throw new ConfigurationError('Missing required environment variables: DEVELOPMENT_IDENTITY_USER_ID');
    }
    if (!/^[a-fA-F0-9]{24}$/.test(env.DEVELOPMENT_IDENTITY_USER_ID)) {
      throw new ConfigurationError('Invalid DEVELOPMENT_IDENTITY_USER_ID configuration');
    }
    developmentIdentityUserId = env.DEVELOPMENT_IDENTITY_USER_ID;
  }
  const port = env.PORT === undefined ? 3000 : Number(env.PORT);
  if (env.PORT !== undefined && !/^\d+$/.test(env.PORT) || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new ConfigurationError('PORT must be an integer from 1 to 65535');
  }
  const hosted = env.RENDER === 'true' || env.VERCEL === '1';
  const result = {
    port,
    trustProxy: hosted && env.NODE_ENV === 'production' ? 1 : false,
    identityProvider: env.IDENTITY_PROVIDER,
    developmentIdentityUserId
  };
  if (env.IDENTITY_PROVIDER === 'parent') {
    result.parentIssuer = parentIssuer;
    result.parentClientId = parentClientId;
    result.parentJwksProvider = parentJwksProvider;
  }
  return result;
}

module.exports = { validateEnvironment, ConfigurationError };
