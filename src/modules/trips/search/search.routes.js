const express = require('express');
const controller = require('./search.controller');

const router = express.Router();

/**
 * Trang kết quả tìm kiếm chuyến xe (SSR)
 */
router.get('/trips', controller.index);

/**
 * @openapi
 * /api/trips/search:
 *   get:
 *     tags: [Trips]
 *     summary: Tìm kiếm, lọc và sắp xếp chuyến xe đang mở bán (trả JSON cho AJAX)
 *     parameters:
 *       - in: query
 *         name: from
 *         schema:
 *           type: string
 *         description: Điểm đi (tỉnh/thành hoặc tên bến xe)
 *       - in: query
 *         name: to
 *         schema:
 *           type: string
 *         description: Điểm đến (tỉnh/thành hoặc tên bến xe)
 *       - in: query
 *         name: date
 *         schema:
 *           type: string
 *         description: Ngày khởi hành (YYYY-MM-DD)
 *       - in: query
 *         name: timeSlot
 *         schema:
 *           type: string
 *           enum: [early_morning, morning, afternoon, evening]
 *       - in: query
 *         name: busType
 *         schema:
 *           type: string
 *           enum: [sleeper, limousine, seat]
 *       - in: query
 *         name: minPrice
 *         schema:
 *           type: integer
 *       - in: query
 *         name: maxPrice
 *         schema:
 *           type: integer
 *       - in: query
 *         name: minSeats
 *         schema:
 *           type: integer
 *       - in: query
 *         name: sort
 *         schema:
 *           type: string
 *           enum: [time_asc, time_desc, price_asc, price_desc]
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Danh sách chuyến xe phù hợp kèm thông tin phân trang
 */
router.get('/api/trips/search', controller.apiSearch);

module.exports = router;
