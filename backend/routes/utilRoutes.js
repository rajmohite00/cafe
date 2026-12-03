const express = require('express');
const router = express.Router();
const { validatePincode } = require('../utils/validators');

const pinCache = new Map();

// GET /api/utils/pincode/:pin — Real Indian Postal PIN Code verification & city/state lookup
router.get('/pincode/:pin', async (req, res) => {
  const check = validatePincode(req.params.pin);
  if (!check.valid) {
    return res.status(400).json({ success: false, message: check.error });
  }

  const pin = check.pincode;
  const cached = pinCache.get(pin);
  if (cached && Date.now() - cached.ts < 24 * 60 * 60 * 1000) {
    return res.json(cached.payload);
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);

    const response = await fetch(`https://api.postalpincode.in/pincode/${pin}`, {
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!response.ok) {
      throw new Error(`Postal API HTTP ${response.status}`);
    }

    const json = await response.json();
    const record = Array.isArray(json) ? json[0] : null;

    if (!record || record.Status !== 'Success' || !Array.isArray(record.PostOffice) || record.PostOffice.length === 0) {
      return res.status(400).json({
        success: false,
        verified: false,
        pincode: pin,
        message: 'Invalid PIN code. No Indian post office found for this PIN code.',
      });
    }

    const primary = record.PostOffice[0];
    const payload = {
      success: true,
      verified: true,
      pincode: pin,
      city: primary.District || primary.Block || primary.Division || '',
      state: primary.State || '',
      region: primary.Region || '',
      locality: primary.Name || '',
      postOffices: record.PostOffice.slice(0, 6).map((po) => ({
        name: po.Name,
        branchType: po.BranchType,
        deliveryStatus: po.DeliveryStatus,
        district: po.District,
        state: po.State,
      })),
    };

    pinCache.set(pin, { ts: Date.now(), payload });
    return res.json(payload);
  } catch (err) {
    // Graceful fallback if external Postal API is offline/blocked, while still enforcing valid 6-digit format
    return res.json({
      success: true,
      verified: false,
      fallback: true,
      pincode: pin,
      message: 'PIN format valid (live postal lookup temporarily unavailable).',
    });
  }
});

module.exports = router;
