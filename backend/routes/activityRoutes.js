const express = require('express');
const router = express.Router();
const Activity = require('../models/Activity');
const { protect, requireAdmin } = require('../middleware/auth');
const { sanitizeString } = require('../utils/validators');
const { emitEvent } = require('../utils/eventBus');

// Get recent activities (admin only)
router.get('/', protect, requireAdmin, async (_req, res) => {
  try {
    const activities = await Activity.find().sort({ timestamp: -1 }).limit(50);
    res.status(200).json({ success: true, data: activities });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Post an activity (public page visit tracking)
router.post('/', async (req, res) => {
  try {
    const type = sanitizeString(req.body?.type || 'visit');
    const description = sanitizeString(req.body?.description || '');
    if (!description) {
      return res.status(400).json({ success: false, message: 'Description is required.' });
    }

    let ipAddress = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'Unknown';
    if (ipAddress === '::1' || ipAddress === '127.0.0.1' || ipAddress === '::ffff:127.0.0.1') {
      ipAddress = 'Local User';
    }

    const newActivity = new Activity({
      type,
      description,
      ipAddress: String(ipAddress).split(',')[0].trim(),
      timestamp: new Date(),
    });

    await newActivity.save();
    emitEvent('activities', { action: 'created' });
    res.status(201).json({ success: true, data: newActivity });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
