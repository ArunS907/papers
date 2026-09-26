require('dotenv').config();
const express = require('express');
const path = require('path');
const cors = require('cors');
const session = require('express-session');
const connectDB = require('./server/config/db');
const passport = require('./server/config/passport');
const { csrfProtection } = require('./server/middleware/csrf');

const app = express();
const PORT = process.env.PORT || 3000;

// Connect to MongoDB
connectDB();

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Session middleware (required for Passport/Google login)
app.use(session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 1000 * 60 * 60 * 24 * 7 // 1 week
  }
}));

// Passport (must be initialized after sessions)
app.use(passport.initialize());
app.use(passport.session());
app.use('/api', csrfProtection);

// Serve frontend files
app.use(express.static(path.join(__dirname, "public")));

// Routes — all registered before app.listen()
app.use('/api/auth', require('./server/routes/authRoutes'));
app.use('/api/papers', require('./server/routes/paperRoutes'));
app.use('/api/categories', require('./server/routes/categoryRoutes'));

// Health check
app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "CogniShelf backend is running."
  });
});

// Start server
app.listen(PORT, () => {
  console.log(`CogniShelf server running at http://localhost:${PORT}`);
});