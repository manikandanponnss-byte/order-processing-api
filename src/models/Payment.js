const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const PAYMENT_STATUSES = {
  PENDING: 'pending',
  PROCESSING: 'processing',
  SUCCESS: 'success',
  FAILED: 'failed',
  TIMEOUT: 'timeout',
};

const PAYMENT_METHODS = {
  CREDIT_CARD: 'credit_card',
  DEBIT_CARD: 'debit_card',
  UPI: 'upi',
  NET_BANKING: 'net_banking',
};

// Simulated scenarios for payment
const SIMULATION_SCENARIOS = {
  SUCCESS: 'success',
  FAILURE: 'failure',
  TIMEOUT: 'timeout',
  INSUFFICIENT_FUNDS: 'insufficient_funds',
};

const Payment = sequelize.define('Payment', {
  id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true,
  },
  order_id: {
    type: DataTypes.UUID,
    allowNull: false,
  },
  amount: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: false,
  },
  payment_method: {
    type: DataTypes.ENUM(...Object.values(PAYMENT_METHODS)),
    allowNull: false,
  },
  status: {
    type: DataTypes.ENUM(...Object.values(PAYMENT_STATUSES)),
    defaultValue: PAYMENT_STATUSES.PENDING,
    allowNull: false,
  },
  simulation_scenario: {
    type: DataTypes.STRING,
    allowNull: true,
    comment: 'Controls simulated payment outcome: success, failure, timeout, insufficient_funds',
  },
  failure_reason: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  transaction_ref: {
    type: DataTypes.STRING,
    allowNull: true,
    unique: true,
  },
  idempotency_key: {
    type: DataTypes.STRING,
    allowNull: true,
    unique: true,
  },
  attempt_number: {
    type: DataTypes.INTEGER,
    defaultValue: 1,
  },
  processed_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
}, {
  tableName: 'payments',
  timestamps: true,
  underscored: true,
});

Payment.PAYMENT_STATUSES = PAYMENT_STATUSES;
Payment.PAYMENT_METHODS = PAYMENT_METHODS;
Payment.SIMULATION_SCENARIOS = SIMULATION_SCENARIOS;

module.exports = Payment;
