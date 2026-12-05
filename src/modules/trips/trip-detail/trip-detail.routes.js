const express = require('express');
const controller = require('./trip-detail.controller');

const router = express.Router();

/**
 * Trang chi tiết chuyến xe (SSR)
 */
router.get('/trips/:id', controller.detail);

/**
 * @openapi
 * /api/trips/{id}:
 *   get:
 *     tags: [Trips]
 *     summary: Lấy chi tiết chuyến xe, danh sách điểm đón/trả và sơ đồ ghế (cho TV4/TV5)
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Chi tiết chuyến xe
 *       404:
 *         description: Không tìm thấy chuyến xe
 */
router.get('/api/trips/:id', controller.apiDetail);

module.exports = router;
