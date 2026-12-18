const express = require('express');
const controller = require('./search.controller');

const router = express.Router();

/**
 * Trang kết quả tìm kiếm chuyến xe (SSR)
 */
router.get('/trips', controller.index);

module.exports = router;
