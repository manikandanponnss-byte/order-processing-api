const { Product } = require('../models');

// Create a new product
async function createProduct(req, res, next) {
  try {
    const { name, sku, description, price, stock } = req.body;

    if (!name || !sku || price === undefined) {
      return res.status(400).json({
        success: false,
        error: 'name, sku, and price are required',
      });
    }

    const product = await Product.create({
      name,
      sku,
      description,
      price,
      stock: stock || 0,
    });

    res.status(201).json({
      success: true,
      data: product,
    });
  } catch (err) {
    next(err);
  }
}

// List all products
async function listProducts(req, res, next) {
  try {
    const products = await Product.findAll({
      order: [['created_at', 'DESC']],
    });

    res.json({
      success: true,
      data: products,
    });
  } catch (err) {
    next(err);
  }
}

// Get a single product by ID
async function getProduct(req, res, next) {
  try {
    const product = await Product.findByPk(req.params.id);

    if (!product) {
      return res.status(404).json({
        success: false,
        error: 'Product not found',
      });
    }

    res.json({
      success: true,
      data: product,
    });
  } catch (err) {
    next(err);
  }
}

// Update product stock
async function updateStock(req, res, next) {
  try {
    const { stock } = req.body;

    if (stock === undefined || stock < 0) {
      return res.status(400).json({
        success: false,
        error: 'Valid stock quantity is required (>= 0)',
      });
    }

    const product = await Product.findByPk(req.params.id);

    if (!product) {
      return res.status(404).json({
        success: false,
        error: 'Product not found',
      });
    }

    product.stock = stock;
    await product.save();

    res.json({
      success: true,
      data: product,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  createProduct,
  listProducts,
  getProduct,
  updateStock,
};
