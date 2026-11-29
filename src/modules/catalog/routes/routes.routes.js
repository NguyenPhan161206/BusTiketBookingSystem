const express = require('express');
const controller = require('./routes.controller');
const { requireRole } = require('../../../middlewares/auth');

const router = express.Router();

/**
 * Route Quản trị Tuyến xe (Admin)
 */
router.get('/admin/routes', requireRole('admin'), controller.list);
router.get('/admin/routes/create', requireRole('admin'), controller.showCreate);
router.post('/admin/routes/create', requireRole('admin'), controller.create);
router.get('/admin/routes/:id/edit', requireRole('admin'), controller.showEdit);
router.post('/admin/routes/:id/edit', requireRole('admin'), controller.update);
router.post('/admin/routes/:id/delete', requireRole('admin'), controller.delete);

/**
 * @openapi
 * /api/routes:
 *   get:
 *     tags: [Catalog]
 *     summary: Lấy danh sách tuyến xe đang hoạt động (kèm bến xuất phát và kết thúc)
 *     responses:
 *       200:
 *         description: Danh sách tuyến xe
 */
router.get('/api/routes', controller.apiList);

module.exports = router;
