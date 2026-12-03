const Order = require('../models/Order');
const Activity = require('../models/Activity');
const { normalizeAndValidatePhone, validateEmail, validatePincode } = require('../utils/validators');
const { emitEvent } = require('../utils/eventBus');

const VALID_STATUSES = ['Pending', 'Preparing', 'Ready', 'Completed', 'Cancelled'];

// @desc    Create a new order (COD only, strict validation, server-side total calculation)
// @route   POST /api/orders
exports.createOrder = async (req, res) => {
  try {
    const {
      customerName,
      customerEmail,
      customerPhone,
      address,
      streetAddress,
      landmark,
      city,
      state,
      pincode,
      pincodeVerified,
      paymentMethod,
      items,
    } = req.body;

    if (!customerName || typeof customerName !== 'string' || customerName.trim().length < 2) {
      return res.status(400).json({ success: false, message: 'Customer full name is required (min 2 characters).' });
    }

    const phoneCheck = normalizeAndValidatePhone(customerPhone);
    if (!phoneCheck.valid) {
      return res.status(400).json({ success: false, message: phoneCheck.error });
    }

    if (customerEmail) {
      const emailCheck = validateEmail(customerEmail);
      if (!emailCheck.valid) {
        return res.status(400).json({ success: false, message: emailCheck.error });
      }
    }

    const pinCheck = validatePincode(pincode);
    if (!pinCheck.valid) {
      return res.status(400).json({ success: false, message: pinCheck.error });
    }

    if (!city || typeof city !== 'string' || city.trim().length < 2) {
      return res.status(400).json({ success: false, message: 'Delivery city is required.' });
    }

    const street = (streetAddress || address || '').trim();
    if (street.length < 5) {
      return res.status(400).json({ success: false, message: 'Please enter a complete delivery street address.' });
    }

    if (paymentMethod !== 'cod') {
      return res.status(400).json({
        success: false,
        message: 'Only Cash on Delivery (COD) is available right now. Other payment methods are coming soon.',
      });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: 'Order must contain at least one item.' });
    }

    const sanitizedItems = [];
    for (const item of items) {
      const qty = Number(item.quantity);
      const price = Number(item.price);
      if (!item.name || !Number.isFinite(qty) || qty < 1 || qty > 50 || !Number.isFinite(price) || price < 0) {
        return res.status(400).json({ success: false, message: 'Invalid order item details.' });
      }
      sanitizedItems.push({
        name: String(item.name).trim(),
        quantity: Math.floor(qty),
        price,
      });
    }

    const subtotal = sanitizedItems.reduce((sum, i) => sum + i.price * i.quantity, 0);
    const gst = Math.round(subtotal * 0.05);
    const deliveryFee = subtotal > 0 ? 40 : 0;
    const totalAmount = subtotal + gst + deliveryFee;

    const fullAddress = streetAddress
      ? `${street}${landmark ? `, Near ${landmark.trim()}` : ''}, ${city.trim()}${state ? `, ${state.trim()}` : ''} - ${pinCheck.pincode}`
      : address.trim();

    const newOrder = new Order({
      userId: req.userId,
      customerName: customerName.trim(),
      customerEmail: customerEmail ? customerEmail.trim().toLowerCase() : (req.user?.email || ''),
      customerPhone: phoneCheck.phone,
      address: fullAddress,
      streetAddress: street,
      landmark: landmark ? landmark.trim() : '',
      city: city.trim(),
      state: state ? state.trim() : '',
      pincode: pinCheck.pincode,
      pincodeVerified: Boolean(pincodeVerified),
      paymentMethod: 'cod',
      items: sanitizedItems,
      subtotal,
      gst,
      deliveryFee,
      totalAmount,
      status: 'Pending',
    });

    const savedOrder = await newOrder.save();

    await Activity.create({
      type: 'order',
      description: `New COD order placed by ${savedOrder.customerName} (${savedOrder.phone || savedOrder.customerPhone}) for ₹${totalAmount}`,
      ipAddress: req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'Website',
    }).catch(() => {});

    emitEvent('orders', { action: 'created', orderId: String(savedOrder._id) });
    emitEvent('activities', { action: 'created' });

    res.status(201).json({ success: true, data: savedOrder });
  } catch (error) {
    console.error('Error creating order:', error);
    res.status(500).json({ success: false, message: error.message || 'Server Error' });
  }
};

// @desc    Get all orders for admin panel
// @route   GET /api/orders
exports.getAllOrders = async (_req, res) => {
  try {
    const orders = await Order.find().sort({ createdAt: -1 });
    res.status(200).json({ success: true, data: orders });
  } catch (error) {
    console.error('Error fetching orders:', error);
    res.status(500).json({ success: false, message: 'Server Error' });
  }
};

// @desc    Update order status / admin message (admin only)
// @route   PUT /api/orders/:id
exports.updateOrderStatus = async (req, res) => {
  try {
    const { status, adminMessage } = req.body;
    const updateData = {};

    if (status !== undefined) {
      if (!VALID_STATUSES.includes(status)) {
        return res.status(400).json({ success: false, message: `Invalid order status: ${status}` });
      }
      updateData.status = status;
    }
    if (adminMessage !== undefined) {
      updateData.adminMessage = String(adminMessage).trim();
    }

    if (Object.keys(updateData).length === 0) {
      return res.status(400).json({ success: false, message: 'No update fields provided.' });
    }

    const order = await Order.findByIdAndUpdate(
      req.params.id,
      updateData,
      { new: true, runValidators: true }
    );

    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    await Activity.create({
      type: 'order',
      description: `Order #${String(order._id).slice(-6).toUpperCase()} updated to ${order.status}`,
      ipAddress: 'Admin Panel',
    }).catch(() => {});

    emitEvent('orders', { action: 'updated', orderId: String(order._id), status: order.status });
    emitEvent('activities', { action: 'created' });

    res.status(200).json({ success: true, data: order });
  } catch (error) {
    console.error('Error updating order:', error);
    res.status(500).json({ success: false, message: 'Server Error' });
  }
};

// @desc    Get single order (owner or admin)
// @route   GET /api/orders/:id
exports.getOrderById = async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ success: false, message: 'Order not found' });

    if (req.userRole !== 'admin' && String(order.userId) !== String(req.userId)) {
      return res.status(403).json({ success: false, message: 'Forbidden: You cannot view this order.' });
    }

    res.status(200).json({ success: true, data: order });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Server Error' });
  }
};

// @desc   Get orders for a specific user (owner or admin)
// @route  GET /api/orders/user/:userId
exports.getUserOrders = async (req, res) => {
  try {
    const { userId } = req.params;
    if (req.userRole !== 'admin' && String(req.userId) !== String(userId)) {
      return res.status(403).json({ success: false, message: 'Forbidden: Access denied.' });
    }

    let orders = await Order.find({ userId }).sort({ createdAt: -1 });
    if (!orders || orders.length === 0) {
      const allOrders = await Order.find({}).sort({ createdAt: -1 });
      orders = allOrders.filter((o) => String(o.userId) === String(userId));
    }

    res.status(200).json({ success: true, data: orders });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Server Error' });
  }
};
