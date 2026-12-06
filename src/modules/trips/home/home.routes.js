const express = require('express');
const controller = require('./home.controller');

const router = express.Router();

/**
 * Trang chủ khách hàng (thay thế trang tạm của base)
 */
router.get('/', controller.index);

/**
 * @openapi
 * /api/locations:
 *   get:
 *     tags: [Trips]
 *     summary: Gợi ý tỉnh/thành và bến xe đang hoạt động cho ô tìm kiếm (Algolia Autocomplete)
 *     parameters:
 *       - in: query
 *         name: q
 *         schema:
 *           type: string
 *         description: Từ khóa tìm kiếm (hỗ trợ tiếng Việt có dấu và không dấu)
 *     responses:
 *       200:
 *         description: Danh sách địa điểm gợi ý
 */
router.get('/api/locations', controller.apiLocations);

module.exports = router;
