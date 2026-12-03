const express = require('express');
const router = express.Router();
const {
  MenuItem,
  Reservation,
  Contact,
  BlogPost,
  SiteSetting,
  Subscriber,
} = require('../models/Dynamic');
const Activity = require('../models/Activity');
const { protect, optionalAuth, requireAdmin } = require('../middleware/auth');
const { normalizeAndValidatePhone, validateEmail, sanitizeObject } = require('../utils/validators');
const { emitEvent } = require('../utils/eventBus');

const models = {
  menu:         MenuItem,
  reservations: Reservation,
  contacts:     Contact,
  posts:        BlogPost,
  subscribers:  Subscriber,
};

const PUBLIC_GET_RESOURCES = new Set(['menu', 'posts']);
const PUBLIC_POST_RESOURCES = new Set(['reservations', 'contacts', 'subscribers']);

const sanitizeMiddleware = (req, _res, next) => {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeObject(req.body);
  }
  next();
};

const requestCounts = new Map();
const rateLimit = (req, res, next) => {
  const ip = req.headers['x-forwarded-for'] || req.ip || req.socket?.remoteAddress || 'unknown';
  const now = Date.now();
  const windowMs = 60 * 1000;
  const maxRequests = 120;

  const data = requestCounts.get(ip);
  if (!data || now > data.resetTime) {
    requestCounts.set(ip, { count: 1, resetTime: now + windowMs });
  } else {
    data.count += 1;
    if (data.count > maxRequests) {
      return res.status(429).json({
        success: false,
        message: 'Too many requests. Please try again later.',
      });
    }
  }
  next();
};

router.use(rateLimit);
router.use(sanitizeMiddleware);

// ── Singleton Settings (hours / seo / design) ──────────────────────────────
router.get('/settings/:key', async (req, res) => {
  try {
    const { key } = req.params;
    if (!/^[a-zA-Z0-9_-]+$/.test(key)) {
      return res.status(400).json({ success: false, message: 'Invalid setting key format' });
    }
    const setting = await SiteSetting.findOne({ key });
    res.json({ success: true, data: setting });
  } catch (error) {
    console.error('Settings GET error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch setting' });
  }
});

router.put('/settings/:key', protect, requireAdmin, async (req, res) => {
  try {
    const { key } = req.params;
    const { value } = req.body;
    if (!/^[a-zA-Z0-9_-]+$/.test(key)) {
      return res.status(400).json({ success: false, message: 'Invalid setting key format' });
    }
    if (value === undefined || value === null) {
      return res.status(400).json({ success: false, message: 'Setting value is required' });
    }

    const setting = await SiteSetting.findOneAndUpdate(
      { key },
      { key, value, updatedAt: new Date() },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );

    emitEvent('settings', { key });
    res.json({ success: true, data: setting });
  } catch (error) {
    console.error('Settings PUT error:', error);
    res.status(500).json({ success: false, message: 'Failed to update setting' });
  }
});

// ── Generic CRUD ───────────────────────────────────────────────────────────
router.get('/:resource', optionalAuth, async (req, res) => {
  try {
    const { resource } = req.params;
    const Model = models[resource];
    if (!Model) {
      return res.status(404).json({ success: false, message: 'Resource not found' });
    }

    // Protect private resources (reservations, contacts, subscribers)
    if (!PUBLIC_GET_RESOURCES.has(resource)) {
      if (!req.userId) {
        return res.status(401).json({ success: false, message: 'Authentication required.' });
      }
      if (req.userRole !== 'admin') {
        return res.status(403).json({ success: false, message: 'Forbidden: Admin access required.' });
      }
    }

    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 200);
    const skip = (page - 1) * limit;

    const filter = resource === 'posts' && req.userRole !== 'admin' ? { status: 'published' } : {};

    const [data, total] = await Promise.all([
      Model.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Model.countDocuments(filter),
    ]);

    res.status(200).json({
      success: true,
      data,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error(`GET /${req.params.resource} error:`, error);
    res.status(500).json({ success: false, message: 'Failed to fetch data' });
  }
});

router.post('/:resource', optionalAuth, async (req, res) => {
  try {
    const { resource } = req.params;
    const Model = models[resource];
    if (!Model) {
      return res.status(404).json({ success: false, message: 'Resource not found' });
    }

    // Menu & Blog Posts require Admin
    if (!PUBLIC_POST_RESOURCES.has(resource)) {
      if (!req.userId) {
        return res.status(401).json({ success: false, message: 'Authentication required.' });
      }
      if (req.userRole !== 'admin') {
        return res.status(403).json({ success: false, message: 'Forbidden: Admin access required.' });
      }
    }

    const payload = { ...req.body };
    delete payload._id;
    delete payload.id;

    if (resource === 'menu') {
      const price = Number(payload.price);
      if (!payload.name || typeof payload.name !== 'string' || !Number.isFinite(price) || price < 0) {
        return res.status(400).json({
          success: false,
          message: 'Dish name and a valid non-negative price are required.',
        });
      }
      payload.price = price;
      payload.visible = payload.visible !== false;
    }

    if (resource === 'reservations') {
      const { name, email, phone, date, time, guests } = payload;
      if (!name || String(name).trim().length < 2 || !date || !time || !guests) {
        return res.status(400).json({
          success: false,
          message: 'Name, date, time, and guests are required for reservations.',
        });
      }
      const emailCheck = validateEmail(email);
      if (!emailCheck.valid) {
        return res.status(400).json({ success: false, message: emailCheck.error });
      }
      const phoneCheck = normalizeAndValidatePhone(phone);
      if (!phoneCheck.valid) {
        return res.status(400).json({ success: false, message: phoneCheck.error });
      }
      const guestCount = Number(guests);
      if (!Number.isFinite(guestCount) || guestCount < 1 || guestCount > 30) {
        return res.status(400).json({ success: false, message: 'Guests must be between 1 and 30.' });
      }

      payload.name = String(name).trim();
      payload.email = emailCheck.email;
      payload.phone = phoneCheck.phone;
      payload.guests = Math.floor(guestCount);
      // Only admin can create pre-confirmed reservations
      if (req.userRole !== 'admin') {
        payload.status = 'pending';
      } else if (!['pending', 'confirmed', 'cancelled'].includes(payload.status)) {
        payload.status = 'pending';
      }
    }

    if (resource === 'contacts') {
      const { name, email, message } = payload;
      if (!name || String(name).trim().length < 2 || !message || String(message).trim().length < 3) {
        return res.status(400).json({
          success: false,
          message: 'Name and message are required.',
        });
      }
      const emailCheck = validateEmail(email);
      if (!emailCheck.valid) {
        return res.status(400).json({ success: false, message: emailCheck.error });
      }
      payload.name = String(name).trim();
      payload.email = emailCheck.email;
      payload.subject = payload.subject ? String(payload.subject).trim() : 'General Inquiry';
      payload.message = String(message).trim();
      payload.status = 'unread';
    }

    if (resource === 'subscribers') {
      const emailCheck = validateEmail(payload.email);
      if (!emailCheck.valid) {
        return res.status(400).json({ success: false, message: emailCheck.error });
      }
      const existing = await Subscriber.findOne({ email: emailCheck.email });
      if (existing) {
        return res.status(200).json({ success: true, data: existing, message: 'Already subscribed!' });
      }
      payload.email = emailCheck.email;
      payload.status = 'active';
    }

    const newItem = new Model({
      ...payload,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await newItem.save();

    if (resource === 'reservations') {
      await Activity.create({
        type: 'reservation',
        description: `New table reservation by ${payload.name} (${payload.guests} guests on ${payload.date} at ${payload.time})`,
        ipAddress: req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'Website',
      }).catch(() => {});
      emitEvent('activities', { action: 'created' });
    } else if (resource === 'contacts') {
      await Activity.create({
        type: 'contact',
        description: `New contact message from ${payload.name}: ${payload.subject}`,
        ipAddress: req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'Website',
      }).catch(() => {});
      emitEvent('activities', { action: 'created' });
    }

    emitEvent(resource, { action: 'created', id: String(newItem._id) });
    res.status(201).json({ success: true, data: newItem });
  } catch (error) {
    console.error(`POST /${req.params.resource} error:`, error);
    if (error.name === 'ValidationError') {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: Object.values(error.errors).map((e) => e.message),
      });
    }
    res.status(500).json({ success: false, message: 'Failed to create item' });
  }
});

router.put('/:resource/:id', protect, requireAdmin, async (req, res) => {
  try {
    const { resource, id } = req.params;
    const Model = models[resource];
    if (!Model) {
      return res.status(404).json({ success: false, message: 'Resource not found' });
    }
    if (!/^[0-9a-fA-F]{24}$/.test(id)) {
      return res.status(400).json({ success: false, message: 'Invalid ID format' });
    }

    // Strip immutable/internal fields to prevent MongoDB immutable _id errors
    const updatePayload = { ...req.body };
    delete updatePayload._id;
    delete updatePayload.id;
    delete updatePayload.__v;
    delete updatePayload.createdAt;

    if (resource === 'menu' && updatePayload.price !== undefined) {
      const price = Number(updatePayload.price);
      if (!Number.isFinite(price) || price < 0) {
        return res.status(400).json({ success: false, message: 'Valid non-negative price is required.' });
      }
      updatePayload.price = price;
    }

    const updated = await Model.findByIdAndUpdate(
      id,
      { ...updatePayload, updatedAt: new Date() },
      { new: true, runValidators: true }
    );

    if (!updated) {
      return res.status(404).json({ success: false, message: 'Item not found' });
    }

    emitEvent(resource, { action: 'updated', id });
    res.status(200).json({ success: true, data: updated });
  } catch (error) {
    console.error(`PUT /${req.params.resource}/${req.params.id} error:`, error);
    if (error.name === 'ValidationError') {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: Object.values(error.errors).map((e) => e.message),
      });
    }
    res.status(500).json({ success: false, message: 'Failed to update item' });
  }
});

router.delete('/:resource/:id', protect, requireAdmin, async (req, res) => {
  try {
    const { resource, id } = req.params;
    const Model = models[resource];
    if (!Model) {
      return res.status(404).json({ success: false, message: 'Resource not found' });
    }
    if (!/^[0-9a-fA-F]{24}$/.test(id)) {
      return res.status(400).json({ success: false, message: 'Invalid ID format' });
    }

    const deleted = await Model.findByIdAndDelete(id);
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Item not found' });
    }

    emitEvent(resource, { action: 'deleted', id });
    res.status(200).json({
      success: true,
      message: 'Item deleted successfully',
      data: deleted,
    });
  } catch (error) {
    console.error(`DELETE /${req.params.resource}/${req.params.id} error:`, error);
    res.status(500).json({ success: false, message: 'Failed to delete item' });
  }
});

module.exports = router;
