class ConfigurationError extends Error {}

function validateEnvironment(env = process.env) {
  const required = ['MONGODB_URI', 'SESSION_SECRET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'];
  const missing = required.filter(key => typeof env[key] !== 'string' || !env[key].trim());
  if (missing.length) throw new ConfigurationError(`Missing required environment variables: ${missing.join(', ')}`);
  if (!/^mongodb(?:\+srv)?:\/\/\S+$/.test(env.MONGODB_URI)) {
    throw new ConfigurationError('Invalid MONGODB_URI configuration');
  }
  if (env.RENDER === 'true' && env.NODE_ENV !== 'production') {
    throw new ConfigurationError('NODE_ENV must be production on Render');
  }
  if (env.VERCEL === '1' && env.NODE_ENV !== 'production') {
    throw new ConfigurationError('NODE_ENV must be production on Vercel');
  }
  const port = env.PORT === undefined ? 3000 : Number(env.PORT);
  if (env.PORT !== undefined && !/^\d+$/.test(env.PORT) || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new ConfigurationError('PORT must be an integer from 1 to 65535');
  }
  const hosted = env.RENDER === 'true' || env.VERCEL === '1';
  return { port, trustProxy: hosted && env.NODE_ENV === 'production' ? 1 : false };
}

module.exports = { validateEnvironment, ConfigurationError };
