const { Payment, Order, OrderItem, Product, sequelize } = require('../models');
const { Transaction } = require('sequelize');

const PROCESSING_DELAY = parseInt(process.env.PAYMENT_PROCESSING_DELAY) || 3000;

// Simulates payment processing asynchronously
async function processPayment(paymentId) {
  console.log(`[PaymentWorker] Processing payment ${paymentId}...`);

  // Simulate async delay (mimics real payment gateway latency)
  await delay(PROCESSING_DELAY);

  const transaction = await sequelize.transaction();

  try {
    const payment = await Payment.findByPk(paymentId, {
      lock: Transaction.LOCK.UPDATE,
      transaction,
    });

    if (!payment) {
      await transaction.rollback();
      console.error(`[PaymentWorker] Payment ${paymentId} not found`);
      return;
    }

    // Skip if already processed
    if (payment.status !== Payment.PAYMENT_STATUSES.PENDING) {
      await transaction.rollback();
      console.log(`[PaymentWorker] Payment ${paymentId} already processed (${payment.status})`);
      return;
    }

    payment.status = Payment.PAYMENT_STATUSES.PROCESSING;
    await payment.save({ transaction });

    const order = await Order.findByPk(payment.order_id, {
      lock: Transaction.LOCK.UPDATE,
      transaction,
    });

    if (!order) {
      await transaction.rollback();
      console.error(`[PaymentWorker] Order not found for payment ${paymentId}`);
      return;
    }

    // Simulate payment based on scenario
    const scenario = payment.simulation_scenario || 'success';
    let result;

    switch (scenario) {
      case 'success':
        result = { status: Payment.PAYMENT_STATUSES.SUCCESS, reason: null };
        break;

      case 'failure':
        result = { status: Payment.PAYMENT_STATUSES.FAILED, reason: 'Payment declined by bank' };
        break;

      case 'timeout':
        // Simulate additional timeout delay
        await delay(2000);
        result = { status: Payment.PAYMENT_STATUSES.TIMEOUT, reason: 'Payment gateway timeout' };
        break;

      case 'insufficient_funds':
        result = { status: Payment.PAYMENT_STATUSES.FAILED, reason: 'Insufficient funds' };
        break;

      default:
        result = { status: Payment.PAYMENT_STATUSES.SUCCESS, reason: null };
    }

    // Update payment
    payment.status = result.status;
    payment.failure_reason = result.reason;
    payment.processed_at = new Date();
    await payment.save({ transaction });

    // Update order status based on payment result
    if (result.status === Payment.PAYMENT_STATUSES.SUCCESS) {
      order.status = Order.ORDER_STATUSES.PAID;
    } else {
      order.status = Order.ORDER_STATUSES.PAYMENT_FAILED;

      // Restore inventory on payment failure
      const items = await OrderItem.findAll({
        where: { order_id: order.id },
        transaction,
      });

      for (const item of items) {
        await Product.increment('stock', {
          by: item.quantity,
          where: { id: item.product_id },
          transaction,
        });
      }
    }

    await order.save({ transaction });
    await transaction.commit();

    console.log(
      `[PaymentWorker] Payment ${paymentId} processed: ${result.status}${result.reason ? ` (${result.reason})` : ''}`
    );
  } catch (err) {
    await transaction.rollback();
    console.error(`[PaymentWorker] Error processing payment ${paymentId}:`, err.message);
  }
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

module.exports = { processPayment };
