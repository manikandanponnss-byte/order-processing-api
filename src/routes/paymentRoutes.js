const express = require('express');
const router = express.Router();
const paymentController = require('../controllers/paymentController');
const idempotency = require('../middleware/idempotency');

/**
 * @swagger
 * /api/payments:
 *   post:
 *     summary: Initiate payment for an order (processed asynchronously)
 *     tags: [Payments]
 *     parameters:
 *       - in: header
 *         name: Idempotency-Key
 *         schema: { type: string }
 *         description: Unique key to prevent duplicate payments
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [order_id, payment_method]
 *             properties:
 *               order_id: { type: string }
 *               payment_method:
 *                 type: string
 *                 enum: [credit_card, debit_card, upi, net_banking]
 *               simulation_scenario:
 *                 type: string
 *                 enum: [success, failure, timeout, insufficient_funds]
 *                 description: Controls mock payment outcome (default is success)
 *     responses:
 *       202:
 *         description: Payment initiated (processing asynchronously)
 */
router.post('/', idempotency('payment'), paymentController.initiatePayment);

/**
 * @swagger
 * /api/payments/{id}:
 *   get:
 *     summary: Get payment status
 *     tags: [Payments]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Payment details
 */
router.get('/:id', paymentController.getPaymentStatus);

/**
 * @swagger
 * /api/payments/order/{orderId}:
 *   get:
 *     summary: Get all payments for an order
 *     tags: [Payments]
 *     parameters:
 *       - in: path
 *         name: orderId
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: List of payments
 */
router.get('/order/:orderId', paymentController.getOrderPayments);

module.exports = router;
