const mongoose = require('mongoose');
const { getModelProxy } = require('../utils/dbFallback');

const activitySchema = new mongoose.Schema({
  type: {
    type: String,
    required: true,
  },
  description: {
    type: String,
    required: true,
  },
  ipAddress: {
    type: String,
    default: 'Unknown',
  },
  timestamp: {
    type: Date,
    default: Date.now,
  },
}, { timestamps: true });

const activityModel = mongoose.model('Activity', activitySchema);
module.exports = getModelProxy('activities', activityModel);
