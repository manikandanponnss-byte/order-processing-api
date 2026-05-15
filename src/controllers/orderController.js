  const { Order, OrderItem, Product, Payment, sequelize } = require('../models');
  const { Op, Transaction } = require('sequelize');

  // Create a new order
  async function createOrder(req, res, next) {
    const transaction = await sequelize.transaction();

    try {
      const { customer_name, customer_email, items, idempotency_key } = req.body;

      // Validate input
      if (!customer_name || !customer_email || !items || !Array.isArray(items) || items.length === 0) {
        await transaction.rollback();
        return res.status(400).json({
          success: false,
          error: 'customer_name, customer_email, and items (non-empty array) are required',
        });
      }

      // Check for duplicate order using idempotency key
      const effectiveIdempotencyKey = idempotency_key || req.idempotencyKey;
      if (effectiveIdempotencyKey) {
        const existingOrder = await Order.findOne({
          where: { idempotency_key: effectiveIdempotencyKey },
          include: [{ model: OrderItem, as: 'items', include: [{ model: Product, as: 'product' }] }],
          transaction,
        });

        if (existingOrder) {
          await transaction.rollback();
          return res.status(200).json({
            success: true,
            data: existingOrder,
            message: 'Order already exists (duplicate request)',
          });
        }
      }

      // Validate and lock products (SELECT FOR UPDATE to handle concurrency)
      const productIds = items.map((item) => item.product_id);
      const products = await Product.findAll({
        where: { id: { [Op.in]: productIds } },
        lock: Transaction.LOCK.UPDATE,
        transaction,
      });

      const productMap = new Map(products.map((p) => [p.id, p]));

      // Validate all products exist and have sufficient stock
      let totalAmount = 0;
      const orderItems = [];

      for (const item of items) {
        const product = productMap.get(item.product_id);

        if (!product) {
          await transaction.rollback();
          return res.status(400).json({
            success: false,
            error: `Product not found: ${item.product_id}`,
          });
        }

        if (!item.quantity || item.quantity < 1) {
          await transaction.rollback();
          return res.status(400).json({
            success: false,
            error: `Invalid quantity for product: ${product.name}`,
          });
        }

        if (product.stock < item.quantity) {
          await transaction.rollback();
          return res.status(400).json({
            success: false,
            error: `Insufficient stock for ${product.name}. Available: ${product.stock}, Requested: ${item.quantity}`,
          });
        }

        const subtotal = parseFloat(product.price) * item.quantity;
        totalAmount += subtotal;

        orderItems.push({
          product_id: product.id,
          quantity: item.quantity,
          unit_price: product.price,
          subtotal,
        });
      }

      // Calculate expiry time
      const expiryMinutes = parseInt(process.env.ORDER_EXPIRY_MINUTES) || 30;
      const expiresAt = new Date(Date.now() + expiryMinutes * 60 * 1000);

      // Create order
      const order = await Order.create(
        {
          customer_name,
          customer_email,
          total_amount: totalAmount,
          status: Order.ORDER_STATUSES.PENDING,
          idempotency_key: effectiveIdempotencyKey || null,
          expires_at: expiresAt,
        },
        { transaction }
      );

      // Create order items and deduct stock
      for (const item of orderItems) {
        await OrderItem.create(
          { ...item, order_id: order.id },
          { transaction }
        );

        const product = productMap.get(item.product_id);
        product.stock -= item.quantity;
        await product.save({ transaction });
      }

      await transaction.commit();

      // Fetch the complete order with items
      const completeOrder = await Order.findByPk(order.id, {
        include: [{ model: OrderItem, as: 'items', include: [{ model: Product, as: 'product' }] }],
      });

      res.status(201).json({
        success: true,
        data: completeOrder,
      });
    } catch (err) {
      await transaction.rollback();
      next(err);
    }
  }

  // Get order by ID
  async function getOrder(req, res, next) {
    try {
      const order = await Order.findByPk(req.params.id, {
        include: [
          { model: OrderItem, as: 'items', include: [{ model: Product, as: 'product' }] },
          { model: Payment, as: 'payments', order: [['created_at', 'DESC']] },
        ],
      });

      if (!order) {
        return res.status(404).json({
          success: false,
          error: 'Order not found',
        });
      }

      res.json({
        success: true,
        data: order,
      });
    } catch (err) {
      next(err);
    }
  }

  // List all orders
  async function listOrders(req, res, next) {
    try {
      const { status, page = 1, limit = 20 } = req.query;
      const where = {};

      if (status) {
        where.status = status;
      }

      const offset = (parseInt(page) - 1) * parseInt(limit);

      const { count, rows } = await Order.findAndCountAll({
        where,
        include: [{ model: OrderItem, as: 'items' }],
        order: [['created_at', 'DESC']],
        limit: parseInt(limit),
        offset,
      });

      res.json({
        success: true,
        data: rows,
        pagination: {
          total: count,
          page: parseInt(page),
          limit: parseInt(limit),
          pages: Math.ceil(count / parseInt(limit)),
        },
      });
    } catch (err) {
      next(err);
    }
  }

  // Cancel an order
  async function cancelOrder(req, res, next) {
  const transaction = await sequelize.transaction();

  try {
    const order = await Order.findByPk(req.params.id, {
      lock: transaction.LOCK.UPDATE,
      transaction,
    });

    if (!order) {
      await transaction.rollback();
      return res.status(404).json({
        success: false,
        error: 'Order not found',
      });
    }

    const validTransitions = Order.VALID_TRANSITIONS[order.status];

    if (
      !validTransitions ||
      !validTransitions.includes(Order.ORDER_STATUSES.CANCELLED)
    ) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        error: `Cannot cancel order in '${order.status}' status`,
      });
    }

    const orderItems = await OrderItem.findAll({
      where: { order_id: order.id },
      transaction,
    });

    for (const item of orderItems) {
      await Product.increment(
        { stock: item.quantity },
        {
          where: { id: item.product_id },
          transaction,
        }
      );
    }

    order.status = Order.ORDER_STATUSES.CANCELLED;
    await order.save({ transaction });

    await transaction.commit();

    res.json({
      success: true,
      data: order,
      message: 'Order cancelled and inventory restored',
    });
  } catch (err) {
    await transaction.rollback();
    next(err);
  }
}
  

  module.exports = {
    createOrder,
    getOrder,
    listOrders,
    cancelOrder,
  };
