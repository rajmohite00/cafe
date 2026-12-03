const mongoose = require('mongoose');
const { getModelProxy } = require('../utils/dbFallback');

const orderSchema = new mongoose.Schema({
  userId:          { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  customerName:    { type: String, required: true, trim: true },
  customerEmail:   { type: String, trim: true, lowercase: true },
  customerPhone:   { type: String, required: true, trim: true },
  address:         { type: String, required: true, trim: true },
  streetAddress:   { type: String, trim: true, default: '' },
  landmark:        { type: String, trim: true, default: '' },
  city:            { type: String, trim: true, default: '' },
  state:           { type: String, trim: true, default: '' },
  pincode:         { type: String, trim: true, default: '' },
  pincodeVerified: { type: Boolean, default: false },
  paymentMethod:   { type: String, enum: ['cod'], default: 'cod', required: true },
  items: [
    {
      name:     { type: String, required: true },
      quantity: { type: Number, required: true, min: 1 },
      price:    { type: Number, required: true, min: 0 },
    },
  ],
  subtotal:    { type: Number, default: 0 },
  gst:         { type: Number, default: 0 },
  deliveryFee: { type: Number, default: 40 },
  totalAmount: { type: Number, required: true, min: 0 },
  status: {
    type: String,
    enum: ['Pending', 'Preparing', 'Ready', 'Completed', 'Cancelled'],
    default: 'Pending',
  },
  adminMessage: { type: String, default: '' },
}, { timestamps: true });

const orderModel = mongoose.model('Order', orderSchema);
module.exports = getModelProxy('orders', orderModel);
