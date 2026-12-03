const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const mongoose = require('mongoose');

dotenv.config();

const app = express();

// ── MongoDB connection with Vercel serverless promise caching ───────────────
let connectionPromise = null;
let warnedNoUri = false;
let lastDbError = null;

const connectDB = async () => {
  if (mongoose.connection.readyState === 1) {
    lastDbError = null;
    return true;
  }

  const MONGODB_URI = process.env.MONGODB_URI;
  if (!MONGODB_URI) {
    lastDbError = 'MONGODB_URI is not set';
    if (!warnedNoUri) {
      console.warn('⚠️  MONGODB_URI not set — using local JSON datastore');
      warnedNoUri = true;
    }
    return false;
  }

  if (!connectionPromise) {
    connectionPromise = mongoose
      .connect(MONGODB_URI, {
        serverSelectionTimeoutMS: 10000,
        socketTimeoutMS: 45000,
        bufferCommands: true,
      })
      .then(async () => {
        lastDbError = null;
        console.log('✅ MongoDB Connected');
        const { ensureAdminUser } = require('./controllers/authController');
        await ensureAdminUser();
        return true;
      })
      .catch((err) => {
        lastDbError = err.message;
        console.error('❌ MongoDB Connection Error:', err.message);
        connectionPromise = null;
        return false;
      });
  }

  return connectionPromise;
};

// Connect immediately on startup (or seed local fallback admin if offline)
connectDB().then(async (connected) => {
  if (!connected && !process.env.VERCEL) {
    const { ensureAdminUser } = require('./controllers/authController');
    await ensureAdminUser();
  }
});

// ── CORS ───────────────────────────────────────────────────────────────────
const corsOptions = {
  origin: function (origin, callback) {
    if (!origin) return callback(null, true);
    const envOrigins = process.env.CORS_ORIGIN
      ? process.env.CORS_ORIGIN.split(',').map((s) => s.trim())
      : [];
    const hardcoded = [
      'http://localhost:3000',
      'http://localhost:3001',
      'https://rajs-cafe.vercel.app',
      'https://rajs-cafe-admin.vercel.app',
    ];
    if (
      hardcoded.includes(origin) ||
      envOrigins.includes(origin) ||
      origin.endsWith('.vercel.app') ||
      origin.startsWith('http://localhost:') ||
      origin.startsWith('http://127.0.0.1:')
    ) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true,
};

// ── Middleware ─────────────────────────────────────────────────────────────
app.use(cors(corsOptions));
app.options('*', cors(corsOptions));
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));

// Security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Sanitize query/body against NoSQL injection
const { sanitizeObject } = require('./utils/validators');
app.use((req, _res, next) => {
  if (req.body && typeof req.body === 'object') req.body = sanitizeObject(req.body);
  if (req.query && typeof req.query === 'object') req.query = sanitizeObject(req.query);
  next();
});

// ── DB-independent routes (health & PIN lookup) ────────────────────────────
const utilRoutes = require('./routes/utilRoutes');
app.use('/api/utils', utilRoutes);

app.get('/api/health', async (_req, res) => {
  await connectDB();
  res.status(200).json({
    status: 'OK',
    message: 'Backend is running correctly.',
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'development',
    mongodb: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    ...(lastDbError ? { dbError: lastDbError } : {}),
  });
});

app.get('/', (_req, res) => {
  res.status(200).json({
    name: "Raj's Cafe API",
    version: '2.0.0',
    status: 'running',
    endpoints: ['/api/health', '/api/orders', '/api/data', '/api/auth', '/api/activities', '/api/utils', '/api/events'],
  });
});

// Ensure DB is connected before DB-backed API requests
const requireDB = async (_req, res, next) => {
  const connected = await connectDB();
  if (!connected && process.env.VERCEL && process.env.MONGODB_URI) {
    return res.status(503).json({
      success: false,
      message: 'Database connection unavailable. Please check MONGODB_URI on the server.',
      ...(lastDbError ? { error: lastDbError } : {}),
    });
  }
  next();
};

// ── DB-backed Routes ───────────────────────────────────────────────────────
const orderRoutes    = require('./routes/orderRoutes');
const activityRoutes = require('./routes/activityRoutes');
const authRoutes     = require('./routes/authRoutes');
const dynamicRoutes  = require('./routes/dynamicRoutes');
const { protect, requireAdmin } = require('./middleware/auth');
const { addClient } = require('./utils/eventBus');

app.use('/api/auth',       requireDB, authRoutes);
app.use('/api/orders',     requireDB, orderRoutes);
app.use('/api/activities', requireDB, activityRoutes);
app.use('/api/data',       requireDB, dynamicRoutes);

// Real-time Server-Sent Events stream for authenticated admins
app.get('/api/events', requireDB, protect, requireAdmin, (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, timestamp: new Date().toISOString() })}\n\n`);
  addClient(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(`: ping\n\n`);
    } catch {
      clearInterval(heartbeat);
    }
  }, 20000);

  req.on('close', () => clearInterval(heartbeat));
});

// Admin full database JSON backup export
app.get('/api/backup', requireDB, protect, requireAdmin, async (_req, res) => {
  try {
    const User = require('./models/User');
    const Order = require('./models/Order');
    const Activity = require('./models/Activity');
    const {
      MenuItem,
      Reservation,
      Contact,
      BlogPost,
      SiteSetting,
      Subscriber,
    } = require('./models/Dynamic');

    const [users, orders, activities, menu, reservations, contacts, posts, settings, subscribers] =
      await Promise.all([
        User.find({}).select('-password').lean(),
        Order.find({}).sort({ createdAt: -1 }).lean(),
        Activity.find({}).sort({ timestamp: -1 }).limit(200).lean(),
        MenuItem.find({}).lean(),
        Reservation.find({}).lean(),
        Contact.find({}).lean(),
        BlogPost.find({}).lean(),
        SiteSetting.find({}).lean(),
        Subscriber.find({}).lean(),
      ]);

    res.status(200).json({
      success: true,
      exportedAt: new Date().toISOString(),
      data: { users, orders, activities, menu, reservations, contacts, posts, settings, subscribers },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Backup export failed' });
  }
});

app.use((err, _req, res, _next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({
    success: false,
    message: process.env.NODE_ENV === 'development' ? err.message : 'Internal server error',
  });
});

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Route ${req.method} ${req.path} not found`,
  });
});

const PORT = process.env.PORT || 5000;
if (process.env.NODE_ENV !== 'production') {
  app.listen(PORT, () => {
    console.log(`🚀 Server running on http://localhost:${PORT}`);
    console.log(`📍 API: http://localhost:${PORT}/api`);
  });
}

module.exports = app;
