require('dotenv').config();
const express = require('express');
const path = require('path');
const helmet = require('helmet');
const session = require('express-session');
const sessionOptions = require('./server/config/session');
const connectDB = require('./server/config/db');
const { validateEnvironment, ConfigurationError } = require('./server/config/environment');
const { csrfProtection } = require('./server/middleware/csrf');
const { createIdentityResolver } = require('./server/middleware/identityContext');

const app = express();

async function start() {
  const configuration = validateEnvironment();
  const { port, trustProxy, identityProvider } = configuration;
  // Render/Vercel terminate HTTPS at ingress; do not trust forwarded headers locally.
  app.set('trust proxy', trustProxy);
  const passport = identityProvider === 'passport' ? require('./server/config/passport') : null;
  // Do not accept requests until the database and (in standalone mode) persistent session store exist.
  const connection = identityProvider === 'parent'
    ? await require('./server/config/storageAdapter').createStorageAdapter({ identityProvider, connect: connectDB }).connect()
    : await connectDB();
  const sessions = identityProvider === 'parent' ? null : await sessionOptions(connection);

  // Middleware
  app.use(helmet({
    contentSecurityPolicy: {
      reportOnly: true,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", "https://cdn.jsdelivr.net"],
        fontSrc: ["'self'", "https://fonts.gstatic.com", "https://cdn.jsdelivr.net"],
        imgSrc: ["'self'", "data:", "https://*.googleusercontent.com"],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        frameAncestors: ["'self'"],
        formAction: ["'self'"],
      },
    },
  }));
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // Session middleware (required for Passport/Google login; never mounted in parent mode)
  if (sessions) {
    app.use(session(sessions));
  }

  // Passport (must be initialized after sessions)
  if (passport) {
    app.use(passport.initialize());
    app.use(passport.session());
  }
  app.use(createIdentityResolver(configuration));
  app.use('/api', csrfProtection);

  // Serve frontend files
  app.use(express.static(path.join(__dirname, "public")));

  // Routes — all registered before app.listen()
  app.use('/api/auth', require('./server/routes/authRoutes'));
  app.use('/api/papers', require('./server/routes/paperRoutes'));
  app.use('/api/reminders', require('./server/routes/reminderRoutes'));
  app.use('/api/categories', require('./server/routes/categoryRoutes'));

  // Health check (liveness — unconditional 200)
  app.get("/api/health", (req, res) => {
    res.json({
      success: true,
      message: "CogniShelf backend is running."
    });
  });

  // Readiness check — requires active MongoDB connection (readyState === 1)
  app.get("/api/health/ready", (req, res) => {
    if (connection && connection.readyState === 1) {
      return res.status(200).json({
        success: true,
        status: "ready"
      });
    }
    return res.status(503).json({
      success: false,
      status: "unavailable"
    });
  });

  // Central error handler — never expose stack traces, internal messages, or secrets
  app.use((err, req, res, next) => {
    if (res.headersSent) {
      return next(err);
    }
    const rawStatus = err && (err.status || err.statusCode);
    const status = Number.isInteger(rawStatus) ? rawStatus : 500;
    if (status >= 400 && status < 500) {
      const clientMessages = {
        400: 'Invalid request payload.',
        413: 'Request payload is too large.'
      };
      return res.status(status).json({
        success: false,
        message: clientMessages[status] || 'Request could not be processed.'
      });
    }
    return res.status(500).json({
      success: false,
      message: 'An unexpected internal error occurred.'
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
