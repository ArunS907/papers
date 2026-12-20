const { MongoStore } = require('connect-mongo');

const SEVEN_DAYS_MS = 1000 * 60 * 60 * 24 * 7;

async function sessionOptions(connection, env = process.env) {
  if (!env.SESSION_SECRET) throw new Error('Session secret is required');
  const store = MongoStore.create({
    client: connection.getClient(),
    dbName: connection.name,
    collectionName: 'sessions',
    ttl: SEVEN_DAYS_MS / 1000,
    autoRemove: 'native'
  });
  // Share Mongoose's pool; do not call store.close() independently because it
  // would close the application's MongoClient. Await TTL setup before listening.
  await store.collectionP;
  return {
    store,
    secret: env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.NODE_ENV === 'production',
      maxAge: SEVEN_DAYS_MS
    }
  };
}

module.exports = sessionOptions;
