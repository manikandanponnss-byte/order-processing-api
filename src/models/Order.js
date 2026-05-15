const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const ORDER_STATUSES = {
  PENDING: 'pending',
  PAYMENT_PROCESSING: 'payment_processing',
  PAID: 'paid',
  PAYMENT_FAILED: 'payment_failed',
  CANCELLED: 'cancelled',
  EXPIRED: 'expired',
};

// Valid state transitions
const VALID_TRANSITIONS = {
  [ORDER_STATUSES.PENDING]: [ORDER_STATUSES.PAYMENT_PROCESSING, ORDER_STATUSES.CANCELLED, ORDER_STATUSES.EXPIRED],
  [ORDER_STATUSES.PAYMENT_PROCESSING]: [ORDER_STATUSES.PAID, ORDER_STATUSES.PAYMENT_FAILED],
  [ORDER_STATUSES.PAID]: [], // terminal state
  [ORDER_STATUSES.PAYMENT_FAILED]: [ORDER_STATUSES.PAYMENT_PROCESSING, ORDER_STATUSES.CANCELLED, ORDER_STATUSES.EXPIRED],
  [ORDER_STATUSES.CANCELLED]: [], // terminal state
  [ORDER_STATUSES.EXPIRED]: [], // terminal state
};

const Order = sequelize.define('Order', {
  id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true,
  },
  customer_name: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  customer_email: {
    type: DataTypes.STRING,
    allowNull: false,
    validate: {
      isEmail: true,
    },
  },
  status: {
    type: DataTypes.ENUM(...Object.values(ORDER_STATUSES)),
    defaultValue: ORDER_STATUSES.PENDING,
    allowNull: false,
  },
  total_amount: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: false,
    defaultValue: 0,
  },
  idempotency_key: {
    type: DataTypes.STRING,
    allowNull: true,
    unique: true,
  },
  expires_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
}, {
  tableName: 'orders',
  timestamps: true,
  underscored: true,
});

Order.ORDER_STATUSES = ORDER_STATUSES;
Order.VALID_TRANSITIONS = VALID_TRANSITIONS;

module.exports = Order;
