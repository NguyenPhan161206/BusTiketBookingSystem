const express = require('express');
const controller = require('./buses.controller');
const { requireRole } = require('../../../middlewares/auth');

const router = express.Router();

/**
 * Route Quản trị Xe khách (Admin)
 */
router.get('/admin/buses', requireRole('admin'), controller.list);
router.get('/admin/buses/create', requireRole('admin'), controller.showCreate);
router.post('/admin/buses/create', requireRole('admin'), controller.create);
router.get('/admin/buses/:id/edit', requireRole('admin'), controller.showEdit);
router.post('/admin/buses/:id/edit', requireRole('admin'), controller.update);
router.post('/admin/buses/:id/delete', requireRole('admin'), controller.delete);

/**
 * @openapi
 * /api/buses:
 *   get:
 *     tags: [Catalog]
 *     summary: Lấy danh sách xe khách đang hoạt động (dùng cho TV3 gán xe vào chuyến)
 *     responses:
 *       200:
 *         description: Danh sách xe
 */
router.get('/api/buses', controller.apiList);

module.exports = router;
