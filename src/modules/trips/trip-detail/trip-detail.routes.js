const express = require('express');
const controller = require('./trip-detail.controller');

const router = express.Router();

/**
 * Trang chi tiết chuyến xe (SSR)
 */
router.get('/trips/:id', controller.detail);

module.exports = router;
