const express = require('express');
const accountRoutes = require('./accounts');
const catalogRoutes = require('./catalog');
const tripRoutes = require('./trips');
const bookingRoutes = require('./bookings');
const reportRoutes = require('./reports');

const router = express.Router();
router.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
accountRoutes(router);
catalogRoutes(router);
tripRoutes(router);
bookingRoutes(router);
reportRoutes(router);
router.use('/api', (error, _req, _res, next) => {
  if (error.status === 422) error.status = error.statusCode = 400;
  next(error);
});

module.exports = router;
