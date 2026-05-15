const { Payment, Order, OrderItem, Product, sequelize } = require('../models');
const { v4: uuidv4 } = require('uuid');
const paymentWorker = require('../workers/paymentWorker');

// Initiate payment for an order
async function initiatePayment(req, res, next) {
  try {
    const { order_id, payment_method, simulation_scenario, idempotency_key } = req.body;

    if (!order_id || !payment_method) {
      return res.status(400).json({
        success: false,
        error: 'order_id and payment_method are required',
      });
    }

    // Validate payment method
    const validMethods = Object.values(Payment.PAYMENT_METHODS);
    if (!validMethods.includes(payment_method)) {
      return res.status(400).json({
        success: false,
        error: `Invalid payment method. Valid options: ${validMethods.join(', ')}`,
      });
    }

    // Check for duplicate payment using idempotency key
    const effectiveKey = idempotency_key || req.idempotencyKey;
    if (effectiveKey) {
      const existingPayment = await Payment.findOne({
        where: { idempotency_key: effectiveKey },
      });

      if (existingPayment) {
        return res.status(200).json({
          success: true,
          data: existingPayment,
          message: 'Payment already initiated (duplicate request)',
        });
      }
    }

    // Get order and validate
    const order = await Order.findByPk(order_id);

    if (!order) {
      return res.status(404).json({
        success: false,
        error: 'Order not found',
      });
    }

    // Check if order can accept payment
    if (order.status === Order.ORDER_STATUSES.PAID) {
      return res.status(400).json({
        success: false,
        error: 'Order is already paid',
      });
    }

    if (order.status === Order.ORDER_STATUSES.CANCELLED) {
      return res.status(400).json({
        success: false,
        error: 'Cannot pay for a cancelled order',
      });
    }

    if (order.status === Order.ORDER_STATUSES.EXPIRED) {
      return res.status(400).json({
        success: false,
        error: 'Order has expired',
      });
    }

    if (order.status === Order.ORDER_STATUSES.PAYMENT_PROCESSING) {
      return res.status(400).json({
        success: false,
        error: 'A payment is already being processed for this order',
      });
    }

    // Check for order expiry
    if (order.expires_at && new Date() > new Date(order.expires_at)) {
      order.status = Order.ORDER_STATUSES.EXPIRED;
      await order.save();

      // Restore inventory
      await restoreInventory(order_id);

      return res.status(400).json({
        success: false,
        error: 'Order has expired',
      });
    }

    // Count previous attempts
    const attemptCount = await Payment.count({ where: { order_id } });

    // Create payment record
    const payment = await Payment.create({
      order_id,
      amount: order.total_amount,
      payment_method,
      status: Payment.PAYMENT_STATUSES.PENDING,
      simulation_scenario: simulation_scenario || 'success',
      transaction_ref: `TXN-${uuidv4().slice(0, 8).toUpperCase()}`,
      idempotency_key: effectiveKey || null,
      attempt_number: attemptCount + 1,
    });

    // Update order status to payment_processing
    order.status = Order.ORDER_STATUSES.PAYMENT_PROCESSING;
    await order.save();

    // Process payment asynchronously via worker
    paymentWorker.processPayment(payment.id);

    res.status(202).json({
      success: true,
      data: payment,
      message: 'Payment initiated. Check payment status for updates.',
    });
  } catch (err) {
    next(err);
  }
}

// Get payment status
async function getPaymentStatus(req, res, next) {
  try {
    const payment = await Payment.findByPk(req.params.id, {
      include: [{ model: Order, as: 'Order' }],
    });

    if (!payment) {
      return res.status(404).json({
        success: false,
        error: 'Payment not found',
      });
    }

    res.json({
      success: true,
      data: payment,
    });
  } catch (err) {
    next(err);
  }
}

// Get all payments for an order
async function getOrderPayments(req, res, next) {
  try {
    const payments = await Payment.findAll({
      where: { order_id: req.params.orderId },
      order: [['created_at', 'DESC']],
    });

    res.json({
      success: true,
      data: payments,
    });
  } catch (err) {
    next(err);
  }
}

// Helper to restore inventory when order expires
async function restoreInventory(orderId) {
  const transaction = await sequelize.transaction();
  try {
    const items = await OrderItem.findAll({ where: { order_id: orderId }, transaction });
    for (const item of items) {
      await Product.increment('stock', {
        by: item.quantity,
        where: { id: item.product_id },
        transaction,
      });
    }
    await transaction.commit();
  } catch (err) {
    await transaction.rollback();
    console.error('Failed to restore inventory:', err.message);
  }
}

module.exports = {
  initiatePayment,
  getPaymentStatus,
  getOrderPayments,
};
