// Idempotency middleware — uses database-level idempotency_key for duplicate prevention
function idempotency(prefix) {
  return async (req, res, next) => {
    const idempotencyKey = req.headers['idempotency-key'];
    if (idempotencyKey) {
      req.idempotencyKey = idempotencyKey;
    }
    next();
  };
}

module.exports = idempotency;
