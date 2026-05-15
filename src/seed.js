require('dotenv').config();
const { sequelize, Product } = require('./models');

const sampleProducts = [
  {
    name: 'Wireless Bluetooth Headphones',
    sku: 'WBH-001',
    description: 'Premium noise-cancelling wireless headphones with 30hr battery life',
    price: 2999.00,
    stock: 50,
  },
  {
    name: 'USB-C Fast Charger',
    sku: 'UFC-002',
    description: '65W GaN USB-C fast charger compatible with laptops and phones',
    price: 1499.00,
    stock: 100,
  },
  {
    name: 'Mechanical Keyboard',
    sku: 'MKB-003',
    description: 'RGB mechanical keyboard with Cherry MX Blue switches',
    price: 4599.00,
    stock: 30,
  },
  {
    name: 'Laptop Stand',
    sku: 'LST-004',
    description: 'Adjustable aluminum laptop stand for ergonomic setup',
    price: 899.00,
    stock: 75,
  },
  {
    name: 'Portable SSD 1TB',
    sku: 'SSD-005',
    description: 'USB 3.2 Gen 2 portable SSD with 1050MB/s read speed',
    price: 6499.00,
    stock: 40,
  },
];

async function seed() {
  try {
    await sequelize.authenticate();
    await sequelize.sync({ force: true });
    console.log('Database reset and synced.');

    const products = await Product.bulkCreate(sampleProducts);
    console.log(`Seeded ${products.length} products:`);
    products.forEach((p) => {
      console.log(`  - ${p.name} (${p.sku}) — ₹${p.price} — Stock: ${p.stock}`);
    });

    console.log('\nSeed completed successfully!');
    process.exit(0);
  } catch (err) {
    console.error('Seed failed:', err.message);
    process.exit(1);
  }
}

seed();
