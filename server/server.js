require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const multer = require('multer');
const { getDatabase } = require('./db/setup');
const { securityHeaders, createRateLimiter } = require('./middleware/security');

// Initialize Express app
const app = express();
const PORT = process.env.PORT || 3000;

app.disable('x-powered-by');
app.set('trust proxy', 1);

// Initialize database client
const db = getDatabase();

// Security & Core Middleware
app.use(securityHeaders);
const corsOptions = process.env.CORS_ORIGIN
  ? { origin: process.env.CORS_ORIGIN.split(',').map(o => o.trim()).filter(Boolean) }
  : {};
app.use(cors(corsOptions));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Rate Limiters
const apiLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 300,
  message: 'Too many API requests. Please try again in a few minutes.'
});
const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: 'Too many login attempts. Please wait 15 minutes before trying again.'
});
const complaintSubmitLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'Too many complaint submissions from this IP. Please try again later.'
});

app.use('/api', apiLimiter);
app.use('/api/admin/login', authLimiter);
app.use('/api/worker/login', authLimiter);
app.post('/api/complaints', complaintSubmitLimiter);

// Serve uploaded images (local only)
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Serve frontend (local only, Vercel handles static files via vercel.json)
app.use(express.static(path.join(__dirname, '..', 'public')));

// API Routes
const complaintsRouter = require('./routes/complaints')(db);
const adminRouter = require('./routes/admin')(db);
const workerRouter = require('./routes/worker')(db);

app.use('/api/complaints', complaintsRouter);
app.use('/api/admin', adminRouter);
app.use('/api/worker', workerRouter);

// Health check
app.get('/api/health', (req, res) => {
  res.json({ message: 'AquaCare server is running!' });
});

// Centralized API Error Handler (Multer, Upload validation, JSON syntax, fallback)
app.use('/api', (err, req, res, next) => {
  if (!err) return next();

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'Image file size must be 5 MB or less.' });
    }
    return res.status(400).json({ error: err.message || 'Invalid file upload.' });
  }

  if (err.status === 400 || err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: err.type === 'entity.parse.failed' ? 'Invalid JSON payload.' : err.message });
  }

  if (err.code === 'INVALID_FILE_TYPE') {
    return res.status(400).json({ error: err.message });
  }

  console.error('Unhandled API error:', err);
  res.status(500).json({ error: 'Internal server error.' });
});

// Serve frontend for all non-API routes (SPA-style)
app.get('{*path}', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

// Start server locally if not in serverless environment
if (require.main === module && process.env.NODE_ENV !== 'production') {
  app.listen(PORT, () => {
    console.log(`AquaCare server is running at http://localhost:${PORT}`);
  });
}

// Export for Vercel and testing
module.exports = app;
