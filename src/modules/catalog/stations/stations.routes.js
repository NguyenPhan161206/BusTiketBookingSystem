const express = require('express');
const controller = require('./stations.controller');
const { requireRole } = require('../../../middlewares/auth');

const router = express.Router();

/**
 * Route Quản trị Bến xe (Yêu cầu quyền admin)
 */
router.get('/admin/stations', requireRole('admin'), controller.list);
router.get('/admin/stations/create', requireRole('admin'), controller.showCreate);
router.post('/admin/stations/create', requireRole('admin'), controller.create);
router.get('/admin/stations/:id/edit', requireRole('admin'), controller.showEdit);
router.post('/admin/stations/:id/edit', requireRole('admin'), controller.update);
router.post('/admin/stations/:id/delete', requireRole('admin'), controller.delete);

/**
 * @openapi
 * /api/stations:
 *   get:
 *     tags: [Catalog]
 *     summary: Lấy danh sách bến xe đang hoạt động (dùng cho tìm chuyến & autocomplete)
 *     responses:
 *       200:
 *         description: Danh sách bến xe
 */
router.get('/api/stations', controller.apiList);

module.exports = router;
