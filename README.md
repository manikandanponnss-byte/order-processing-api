# Order Processing & Payment Simulation API

A backend service for product ordering, inventory management, payment simulation, and order status tracking. Built with Node.js, Express, and PostgreSQL.

## Tech Stack

- **Runtime:** Node.js 20+
- **Framework:** Express.js
- **Database:** PostgreSQL 16
- **ORM:** Sequelize
- **Docs:** Swagger/OpenAPI

## Architecture

```
src/
├── config/          # Database and Swagger configuration
├── controllers/     # Business logic for products, orders, payments
├── middleware/       # Error handler, idempotency, request logger
├── models/          # Sequelize models (Product, Order, OrderItem, Payment)
├── routes/          # Express route definitions
├── workers/         # Async payment processing worker
├── app.js           # Express app setup
├── server.js        # Server entry point
└── seed.js          # Database seed script
```

---

## Step-by-Step Setup Guide

### Prerequisites

- Node.js 20+ installed
- PostgreSQL running locally (default port 5432)

### Step 1: Install Dependencies

```bash
cd order-processing-api
npm install
```

### Step 2: Configure Environment

```bash
cp .env.example .env
```

Open `.env` and update your PostgreSQL password:

```
DB_HOST=localhost
DB_PORT=5432
DB_NAME=order_processing
DB_USER=postgres
DB_PASSWORD=your_password_here
PORT=4000
```

### Step 3: Create the Database (Manual — One Time Only)

Connect to PostgreSQL and run:

```sql
CREATE DATABASE order_processing;
```

> **Note:** Only the database needs to be created manually. All tables are created automatically by the code when the server starts.

### Step 4: Seed Sample Data

```bash
npm run seed
```

This will:
- Auto-create all 4 tables (products, orders, order_items, payments)
- Insert 5 sample products

### Step 5: Start the Server

```bash
npm start
```

Server runs at: `http://localhost:4000`
Swagger docs at: `http://localhost:4000/api-docs`

### Docker Compose (Alternative)

```bash
docker-compose up --build -d
docker exec order_api node src/seed.js
```

---

## Database Design

### How Tables Are Created

- **Database** → You create it manually once (`CREATE DATABASE order_processing`)
- **Tables** → Created automatically by Sequelize ORM on server start (`sequelize.sync()`)
- **Seed data** → Run `npm run seed` to insert sample products

### Tables

#### products
| Column | Type | Description |
|--------|------|-------------|
| id | UUID | Primary key |
| name | VARCHAR | Product name |
| sku | VARCHAR | Unique SKU |
| description | TEXT | Product description |
| price | DECIMAL(10,2) | Price |
| stock | INTEGER | Available stock (default: 0) |

#### orders
| Column | Type | Description |
|--------|------|-------------|
| id | UUID | Primary key |
| customer_name | VARCHAR | Customer name |
| customer_email | VARCHAR | Customer email |
| status | ENUM | pending, payment_processing, paid, payment_failed, cancelled, expired |
| total_amount | DECIMAL(10,2) | Total order amount |
| idempotency_key | VARCHAR | Unique key for duplicate prevention |
| expires_at | TIMESTAMP | Order auto-expiry time (default: 30 min) |

#### order_items
| Column | Type | Description |
|--------|------|-------------|
| id | UUID | Primary key |
| order_id | UUID | FK → orders |
| product_id | UUID | FK → products |
| quantity | INTEGER | Quantity ordered |
| unit_price | DECIMAL(10,2) | Price at time of order |
| subtotal | DECIMAL(10,2) | quantity × unit_price |

#### payments
| Column | Type | Description |
|--------|------|-------------|
| id | UUID | Primary key |
| order_id | UUID | FK → orders |
| amount | DECIMAL(10,2) | Payment amount |
| payment_method | ENUM | credit_card, debit_card, upi, net_banking |
| status | ENUM | pending, processing, success, failed, timeout |
| simulation_scenario | VARCHAR | Controls mock outcome |
| failure_reason | VARCHAR | Reason if payment failed |
| transaction_ref | VARCHAR | Unique transaction reference (TXN-XXXXXXXX) |
| idempotency_key | VARCHAR | Unique key for duplicate prevention |
| attempt_number | INTEGER | Payment attempt count |
| processed_at | TIMESTAMP | When payment was processed |

---

## Order State Machine

```
pending → payment_processing → paid (terminal)
   ↓              ↓
cancelled    payment_failed → payment_processing (retry)
   (terminal)      ↓
               cancelled / expired (terminal)
```

- Paid orders cannot be paid again
- Cancelled/expired orders cannot accept payments
- Invalid state transitions return 400 errors

---

## Duplicate Request Handling

1. **Idempotency-Key header** — Send with POST requests. The key is stored in the database. Duplicate requests with the same key return the existing record instead of creating a new one.
2. **Database unique constraints** — `idempotency_key` columns on orders and payments tables prevent duplicates at DB level.

---

## Payment Simulation

Payments are processed **asynchronously** via a background worker (non-blocking). The `simulation_scenario` field controls the outcome:

| Scenario | Result |
|----------|--------|
| `success` | Payment succeeds (default) |
| `failure` | Payment declined by bank |
| `timeout` | Payment gateway timeout (extra delay) |
| `insufficient_funds` | Insufficient funds error |

After initiating payment, poll the payment status endpoint after ~3-5 seconds to see the result.

---

## Concurrency Handling

- **SELECT FOR UPDATE** — Product rows are locked during order creation to prevent overselling under concurrent requests.
- **Database transactions** — All multi-step operations (order creation, cancellation, payment) use transactions with rollback on failure.
- **Stock restoration** — Inventory is restored on payment failure, order cancellation, or order expiry.

---

## curl API Endpoints — Full Testing Guide

> **Base URL:** `http://localhost:4000`
>
> Replace `<product_id>`, `<order_id>`, `<payment_id>` with actual UUIDs from responses.

---

### 1. HEALTH CHECK

```bash
curl -X GET http://localhost:4000/api/health
```

**Response:**
```json
{
  "status": "ok",
  "timestamp": "2026-05-14T06:09:20.723Z",
  "uptime": 875.35,
  "services": {
    "database": "connected"
  }
}
```

---

### 2. PRODUCTS

#### 2.1 Create a Product

```bash
curl -X POST http://localhost:4000/api/products \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Gaming Mouse",
    "sku": "GM-006",
    "description": "High-DPI gaming mouse with RGB lighting",
    "price": 1999.00,
    "stock": 60
  }'
```

#### 2.2 List All Products

```bash
curl -X GET http://localhost:4000/api/products
```

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": "b0968935-b632-4afa-9436-18051545450e",
      "name": "Wireless Bluetooth Headphones",
      "sku": "WBH-001",
      "price": "2999.00",
      "stock": 50
    },
    {
      "id": "de90b224-24f8-48da-9c38-bdf431a9ec8c",
      "name": "USB-C Fast Charger",
      "sku": "UFC-002",
      "price": "1499.00",
      "stock": 100
    },
    {
      "id": "a3fd1bec-a3de-46f4-8ef1-9f8c63204f91",
      "name": "Mechanical Keyboard",
      "sku": "MKB-003",
      "price": "4599.00",
      "stock": 30
    },
    {
      "id": "f6a54ff3-7f20-47f9-ae5a-a7fc16d690a5",
      "name": "Laptop Stand",
      "sku": "LST-004",
      "price": "899.00",
      "stock": 75
    },
    {
      "id": "2293070c-5059-4720-80ee-d8c42a769d13",
      "name": "Portable SSD 1TB",
      "sku": "SSD-005",
      "price": "6499.00",
      "stock": 40
    }
  ]
}
```

#### 2.3 Get Single Product

```bash
curl -X GET http://localhost:4000/api/products/<product_id>
```

#### 2.4 Update Product Stock

```bash
curl -X PATCH http://localhost:4000/api/products/<product_id>/stock \
  -H "Content-Type: application/json" \
  -d '{"stock": 200}'
```

---

### 3. ORDERS

#### 3.1 Create an Order

> Use real product IDs from the "List All Products" response above.

```bash
curl -X POST http://localhost:4000/api/orders \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: my-unique-order-001" \
  -d '{
    "customer_name": "Rahul Kumar",
    "customer_email": "rahul@example.com",
    "items": [
      {
        "product_id": "b0968935-b632-4afa-9436-18051545450e",
        "quantity": 2
      },
      {
        "product_id": "f6a54ff3-7f20-47f9-ae5a-a7fc16d690a5",
        "quantity": 1
      }
    ]
  }'
```

**Response:**
```json
{
  "success": true,
  "data": {
    "id": "generated-order-uuid",
    "customer_name": "Rahul Kumar",
    "customer_email": "rahul@example.com",
    "status": "pending",
    "total_amount": "6897.00",
    "expires_at": "2026-05-14T06:34:45.292Z",
    "items": [
      {
        "product_id": "b0968935-...",
        "quantity": 2,
        "unit_price": "2999.00",
        "subtotal": "5998.00"
      },
      {
        "product_id": "f6a54ff3-...",
        "quantity": 1,
        "unit_price": "899.00",
        "subtotal": "899.00"
      }
    ]
  }
}
```

#### 3.2 Create Order — Duplicate Request (same Idempotency-Key)

```bash
curl -X POST http://localhost:4000/api/orders \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: my-unique-order-001" \
  -d '{
    "customer_name": "Rahul Kumar",
    "customer_email": "rahul@example.com",
    "items": [
      {
        "product_id": "b0968935-b632-4afa-9436-18051545450e",
        "quantity": 2
      }
    ]
  }'
```

**Response:** Returns the same order created earlier instead of creating a duplicate.

#### 3.3 Create Order — Insufficient Stock (Error)

```bash
curl -X POST http://localhost:4000/api/orders \
  -H "Content-Type: application/json" \
  -d '{
    "customer_name": "Test User",
    "customer_email": "test@example.com",
    "items": [
      {
        "product_id": "a3fd1bec-a3de-46f4-8ef1-9f8c63204f91",
        "quantity": 9999
      }
    ]
  }'
```

**Response:**
```json
{
  "success": false,
  "error": "Insufficient stock for Mechanical Keyboard. Available: 30, Requested: 9999"
}
```

#### 3.4 List All Orders

```bash
curl -X GET "http://localhost:4000/api/orders"
```

#### 3.5 List Orders — Filter by Status

```bash
curl -X GET "http://localhost:4000/api/orders?status=pending&page=1&limit=10"
```

#### 3.6 Get Order Details (with items + payment history)

```bash
curl -X GET http://localhost:4000/api/orders/<order_id>
```

#### 3.7 Cancel an Order

```bash
curl -X POST http://localhost:4000/api/orders/<order_id>/cancel
```

**Response:**
```json
{
  "success": true,
  "data": { "status": "cancelled" },
  "message": "Order cancelled and inventory restored"
}
```

---

### 4. PAYMENTS

#### 4.1 Initiate Payment — Success Scenario

```bash
curl -X POST http://localhost:4000/api/payments \
  -H "Content-Type: application/json" \
  -d '{
    "order_id": "<order_id>",
    "payment_method": "upi",
    "simulation_scenario": "success"
  }'
```

**Response (HTTP 202 — Accepted):**
```json
{
  "success": true,
  "data": {
    "id": "payment-uuid",
    "order_id": "order-uuid",
    "amount": "6897.00",
    "payment_method": "upi",
    "status": "pending",
    "simulation_scenario": "success",
    "transaction_ref": "TXN-E1506DF7",
    "attempt_number": 1
  },
  "message": "Payment initiated. Check payment status for updates."
}
```

#### 4.2 Initiate Payment — Failure Scenario

```bash
  curl -X POST http://localhost:4000/api/payments \
    -H "Content-Type: application/json" \
    -d '{
      "order_id": "<order_id>",
      "payment_method": "credit_card",
      "simulation_scenario": "failure"
    }'
```

#### 4.3 Initiate Payment — Insufficient Funds

```bash
curl -X POST http://localhost:4000/api/payments \
  -H "Content-Type: application/json" \
  -d '{
    "order_id": "<order_id>",
    "payment_method": "debit_card",
    "simulation_scenario": "insufficient_funds"
  }'
```

#### 4.4 Initiate Payment — Timeout Scenario

```bash
curl -X POST http://localhost:4000/api/payments \
  -H "Content-Type: application/json" \
  -d '{
    "order_id": "<order_id>",
    "payment_method": "net_banking",
    "simulation_scenario": "timeout"
  }'
```

#### 4.5 Check Payment Status (poll after 3-5 seconds)

```bash
curl -X GET http://localhost:4000/api/payments/<payment_id>
```

**Response (after processing):**
```json
{
  "success": true,
  "data": {
    "id": "payment-uuid",
    "status": "success",
    "failure_reason": null,
    "processed_at": "2026-05-14T06:06:24.748Z",
    "Order": {
      "status": "paid"
    }
  }
}
```

#### 4.6 Get All Payments for an Order

```bash
curl -X GET http://localhost:4000/api/payments/order/<order_id>
```

#### 4.7 Pay for Already Paid Order (Error)

```bash
curl -X POST http://localhost:4000/api/payments \
  -H "Content-Type: application/json" \
  -d '{
    "order_id": "<paid_order_id>",
    "payment_method": "upi",
    "simulation_scenario": "success"
  }'
```

**Response:**
```json
{
  "success": false,
  "error": "Order is already paid"
}
```

---

### 5. FULL WORKFLOW — Step by Step

```bash
# Step 1: List products and pick product IDs
curl -X GET http://localhost:4000/api/products

# Step 2: Create an order with selected products
curl -X POST http://localhost:4000/api/orders \
  -H "Content-Type: application/json" \
  -d '{
    "customer_name": "Priya Sharma",
    "customer_email": "priya@example.com",
    "items": [
      {"product_id": "<product_id_1>", "quantity": 1},
      {"product_id": "<product_id_2>", "quantity": 3}
    ]
  }'
# Note the order_id from response

# Step 3: Initiate payment for the order
curl -X POST http://localhost:4000/api/payments \
  -H "Content-Type: application/json" \
  -d '{
    "order_id": "<order_id>",
    "payment_method": "upi",
    "simulation_scenario": "success"
  }'
# Note the payment_id from response

# Step 4: Wait 3-5 seconds, then check payment status
curl -X GET http://localhost:4000/api/payments/<payment_id>

# Step 5: Verify order status is now "paid"
curl -X GET http://localhost:4000/api/orders/<order_id>
```

---

## Assumptions & Limitations

- No real payment gateway — all payments are simulated locally
- Authentication is not implemented (would use API keys in production)
- Single-server deployment (uses in-process setTimeout for async payment processing)
- Order expiry is checked on payment initiation, not via a scheduled cron job
- Stock is deducted on order creation and restored on payment failure / cancellation

## GitHub Repository

GitHub Repo:
https://github.com/manikandanponnss-byte/order-processing-api

## Postman Collection

The Postman collection is included in this repository.

Collection File:
`order-processing-api.postman_collection.json`

Import this file into Postman to test all APIs including:
- Products
- Orders
- Payments
- Payment simulation scenarios
- Error handling cases