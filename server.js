require('dotenv').config();
const express = require('express');
const path = require('path');
const cors = require('cors');
const session = require('express-session');
const sessionOptions = require('./server/config/session');
const connectDB = require('./server/config/db');
const { validateEnvironment, ConfigurationError } = require('./server/config/environment');
const { csrfProtection } = require('./server/middleware/csrf');

const app = express();

async function start() {
  const { port, trustProxy } = validateEnvironment();
  // Render/Vercel terminate HTTPS at ingress; do not trust forwarded headers locally.
  app.set('trust proxy', trustProxy);
  const passport = require('./server/config/passport');
  // Do not accept requests until the database and persistent session store exist.
  const connection = await connectDB();
  const sessions = await sessionOptions(connection);

  // Middleware
  app.use(cors());
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // Session middleware (required for Passport/Google login)
  app.use(session(sessions));

  // Passport (must be initialized after sessions)
  app.use(passport.initialize());
  app.use(passport.session());
  app.use('/api', csrfProtection);

  // Serve frontend files
  app.use(express.static(path.join(__dirname, "public")));

  // Routes — all registered before app.listen()
  app.use('/api/auth', require('./server/routes/authRoutes'));
  app.use('/api/papers', require('./server/routes/paperRoutes'));
  app.use('/api/reminders', require('./server/routes/reminderRoutes'));
  app.use('/api/categories', require('./server/routes/categoryRoutes'));

  // Health check
  app.get("/api/health", (req, res) => {
    res.json({
      success: true,
      message: "CogniShelf backend is running."
    });
  });

  // Start server
  app.listen(port, '0.0.0.0', () => {
    console.log(`CogniShelf server listening on port ${port}`);
  });
}

start().catch(err => {
  console.error(err instanceof ConfigurationError ? err.message : 'Startup failed: database or session initialization could not complete.');
  process.exit(1);
});
