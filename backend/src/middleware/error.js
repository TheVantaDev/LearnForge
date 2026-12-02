function notFound(_req, res) {
  res.status(404).json({ error: 'Route not found' });
}

/* eslint-disable no-unused-vars */
function errorHandler(err, _req, res, _next) {
  console.error('❌ Unhandled error:', err.message);

  const status =
    err.status || err.statusCode || (err.code === '23505' ? 409 : 500);

  res.status(status).json({
    error:
      status === 500
        ? 'Internal server error'
        : err.message || 'Request failed',
  });
}
/* eslint-enable no-unused-vars */

module.exports = { notFound, errorHandler };
