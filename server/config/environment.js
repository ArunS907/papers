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
  const port = env.PORT === undefined ? 3000 : Number(env.PORT);
  if (env.PORT !== undefined && !/^\d+$/.test(env.PORT) || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new ConfigurationError('PORT must be an integer from 1 to 65535');
  }
  return { port, trustProxy: env.RENDER === 'true' && env.NODE_ENV === 'production' ? 1 : false };
}

module.exports = { validateEnvironment, ConfigurationError };
