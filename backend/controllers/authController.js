const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Order = require('../models/Order');
const Activity = require('../models/Activity');
const { JWT_SECRET } = require('../middleware/auth');
const { normalizeAndValidatePhone, validateEmail } = require('../utils/validators');
const { emitEvent } = require('../utils/eventBus');

const JWT_EXPIRE = '30d';

const signToken = (user) =>
  jwt.sign({ id: String(user._id), role: user.role || 'customer' }, JWT_SECRET, { expiresIn: JWT_EXPIRE });

const formatUser = (user) => ({
  id: String(user._id),
  name: user.name,
  email: user.email,
  phone: user.phone,
  role: user.role || 'customer',
  createdAt: user.createdAt,
  lastLoginAt: user.lastLoginAt || null,
});

// Ensure at least one admin account exists in the active datastore
exports.ensureAdminUser = async () => {
  try {
    const adminEmail = (process.env.ADMIN_EMAIL || 'admin@rajscafe.in').trim().toLowerCase();
    const adminPassword = process.env.ADMIN_PASSWORD || 'RajsCafe@2026';
    const adminName = process.env.ADMIN_NAME || 'Rajesh Sharma';

    const existingAdmin = await User.findOne({ role: 'admin' });
    if (existingAdmin) return;

    const existingByEmail = await User.findOne({ email: adminEmail });
    if (existingByEmail) {
      existingByEmail.role = 'admin';
      await existingByEmail.save();
      console.log(`✅ Promoted configured admin user: ${adminEmail}`);
      return;
    }

    await User.create({
      name: adminName,
      email: adminEmail,
      phone: '9876543210',
      password: adminPassword,
      role: 'admin',
    });
    console.log(`✅ Default admin account ready: ${adminEmail}`);
  } catch (err) {
    console.error('⚠️ Admin seed check failed:', err.message);
  }
};

// POST /api/auth/register
exports.register = async (req, res) => {
  try {
    const { name, email, phone, password } = req.body;

    if (!name || typeof name !== 'string' || name.trim().length < 2) {
      return res.status(400).json({ success: false, message: 'Full name must be at least 2 characters.' });
    }

    const emailCheck = validateEmail(email);
    if (!emailCheck.valid) {
      return res.status(400).json({ success: false, message: emailCheck.error });
    }

    const phoneCheck = normalizeAndValidatePhone(phone);
    if (!phoneCheck.valid) {
      return res.status(400).json({ success: false, message: phoneCheck.error });
    }

    if (!password || typeof password !== 'string' || password.length < 6) {
      return res.status(400).json({ success: false, message: 'Password must be at least 6 characters.' });
    }

    const existing = await User.findOne({ email: emailCheck.email });
    if (existing) {
      return res.status(409).json({ success: false, message: 'Email already registered. Please login.' });
    }

    // Never allow client to set role during public registration
    const user = await User.create({
      name: name.trim(),
      email: emailCheck.email,
      phone: phoneCheck.phone,
      password,
      role: 'customer',
      lastLoginAt: new Date(),
    });

    const token = signToken(user);

    await Activity.create({
      type: 'user',
      description: `New customer registered: ${user.name} (${user.phone})`,
      ipAddress: req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'Website',
    }).catch(() => {});
    emitEvent('users', { action: 'register', userId: String(user._id) });
    emitEvent('activities', { action: 'created' });

    res.status(201).json({
      success: true,
      token,
      user: formatUser(user),
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// POST /api/auth/login
exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;
    const emailCheck = validateEmail(email);
    if (!emailCheck.valid || !password) {
      return res.status(400).json({ success: false, message: 'Valid email and password are required.' });
    }

    const user = await User.findOne({ email: emailCheck.email });
    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    user.lastLoginAt = new Date();
    await user.save();

    const token = signToken(user);
    res.json({
      success: true,
      token,
      user: formatUser(user),
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// POST /api/auth/admin/login
exports.adminLogin = async (req, res) => {
  try {
    await exports.ensureAdminUser();

    const { email, password } = req.body;
    const emailCheck = validateEmail(email);
    if (!emailCheck.valid || !password) {
      return res.status(400).json({ success: false, message: 'Valid admin email and password are required.' });
    }

    const user = await User.findOne({ email: emailCheck.email });
    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    if (user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Access denied. Admin privileges required.' });
    }

    user.lastLoginAt = new Date();
    await user.save();

    await Activity.create({
      type: 'security',
      description: `Admin signed in: ${user.email}`,
      ipAddress: req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'Admin Panel',
    }).catch(() => {});
    emitEvent('activities', { action: 'admin_login' });

    const token = signToken(user);
    res.json({
      success: true,
      token,
      user: formatUser(user),
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET /api/auth/me  (protected)
exports.getMe = async (req, res) => {
  try {
    const user = await User.findById(req.userId).select('-password');
    if (!user) return res.status(404).json({ success: false, message: 'User not found.' });
    res.json({ success: true, user: formatUser(user) });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// PUT /api/auth/change-password  (protected)
exports.changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword || newPassword.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Current password and a new password (min 6 characters) are required.',
      });
    }

    const user = await User.findById(req.userId);
    if (!user) return res.status(404).json({ success: false, message: 'User not found.' });

    const ok = await user.comparePassword(currentPassword);
    if (!ok) {
      return res.status(401).json({ success: false, message: 'Current password is incorrect.' });
    }

    user.password = newPassword;
    await user.save();

    await Activity.create({
      type: 'security',
      description: `Password changed for ${user.email}`,
      ipAddress: req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'Account',
    }).catch(() => {});

    res.json({ success: true, message: 'Password updated successfully.' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET /api/auth/users (protected + admin)
exports.getAllUsers = async (_req, res) => {
  try {
    const [users, orders] = await Promise.all([
      User.find({}).select('-password').sort({ createdAt: -1 }),
      Order.find({}).sort({ createdAt: -1 }),
    ]);

    const orderStats = new Map();
    for (const o of orders) {
      const uid = o.userId ? String(o.userId) : null;
      if (!uid) continue;
      const cur = orderStats.get(uid) || { count: 0, spent: 0 };
      cur.count += 1;
      if (o.status !== 'Cancelled') cur.spent += Number(o.totalAmount || 0);
      orderStats.set(uid, cur);
    }

    const enriched = users.map((u) => {
      const stats = orderStats.get(String(u._id)) || { count: 0, spent: 0 };
      return {
        ...formatUser(u),
        orderCount: stats.count,
        totalSpent: stats.spent,
      };
    });

    res.json({ success: true, data: enriched });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
