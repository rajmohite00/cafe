const express = require('express');
const router = express.Router();
const {
  register,
  login,
  adminLogin,
  getMe,
  changePassword,
  getAllUsers,
} = require('../controllers/authController');
const { protect, requireAdmin } = require('../middleware/auth');

// Brute-force protection on auth endpoints
const authAttempts = new Map();
const authRateLimit = (req, res, next) => {
  const ip = req.headers['x-forwarded-for'] || req.ip || req.socket?.remoteAddress || 'unknown';
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const maxAttempts = 30;

  const entry = authAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    authAttempts.set(ip, { count: 1, resetAt: now + windowMs });
    return next();
  }
  entry.count += 1;
  if (entry.count > maxAttempts) {
    return res.status(429).json({
      success: false,
      message: 'Too many authentication attempts. Please wait a few minutes and try again.',
    });
  }
  next();
};

router.post('/register',        authRateLimit, register);
router.post('/login',           authRateLimit, login);
router.post('/admin/login',     authRateLimit, adminLogin);
router.get('/me',               protect, getMe);
router.put('/change-password',  protect, changePassword);
router.get('/users',            protect, requireAdmin, getAllUsers);

module.exports = router;
