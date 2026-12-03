const jwt = require('jsonwebtoken');
const User = require('../models/User');

const JWT_SECRET = process.env.JWT_SECRET || 'rajscafe-super-secret-jwt-key-2024-production';

async function attachUserFromToken(token) {
  const decoded = jwt.verify(token, JWT_SECRET);
  const user = await User.findById(decoded.id).select('-password');
  if (!user) return null;
  return user;
}

const protect = async (req, res, next) => {
  const auth = req.headers.authorization;
  const queryToken = req.query && typeof req.query.token === 'string' ? req.query.token : null;
  const rawToken = auth && auth.startsWith('Bearer ') ? auth.split(' ')[1] : queryToken;

  if (!rawToken) {
    return res.status(401).json({ success: false, message: 'Authentication required. Please sign in.' });
  }

  try {
    const user = await attachUserFromToken(rawToken);
    if (!user) {
      return res.status(401).json({ success: false, message: 'Account no longer exists. Please sign in again.' });
    }
    req.userId = String(user._id);
    req.userRole = user.role || 'customer';
    req.user = user;
    next();
  } catch {
    return res.status(401).json({ success: false, message: 'Invalid or expired session. Please sign in again.' });
  }
};

const optionalAuth = async (req, _res, next) => {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    try {
      const user = await attachUserFromToken(auth.split(' ')[1]);
      if (user) {
        req.userId = String(user._id);
        req.userRole = user.role || 'customer';
        req.user = user;
      }
    } catch {
      // ignore invalid optional token
    }
  }
  next();
};

const requireAdmin = (req, res, next) => {
  if (!req.userId || req.userRole !== 'admin') {
    return res.status(403).json({ success: false, message: 'Forbidden: Admin access required.' });
  }
  next();
};

module.exports = {
  protect,
  optionalAuth,
  requireAdmin,
  JWT_SECRET,
};
