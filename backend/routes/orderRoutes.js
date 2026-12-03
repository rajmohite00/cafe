const express = require('express');
const router = express.Router();
const {
  createOrder,
  getAllOrders,
  updateOrderStatus,
  getOrderById,
  getUserOrders,
} = require('../controllers/orderController');
const { protect, requireAdmin } = require('../middleware/auth');

router.route('/')
  .post(protect, createOrder)
  .get(protect, requireAdmin, getAllOrders);

router.get('/user/:userId', protect, getUserOrders);

router.route('/:id')
  .get(protect, getOrderById)
  .put(protect, requireAdmin, updateOrderStatus);

module.exports = router;
