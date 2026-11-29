const express = require('express');
const controller = require('./pickup-points.controller');
const { requireRole } = require('../../../middlewares/auth');

const router = express.Router();

/**
 * Route Quản trị Điểm đón / trả (Admin)
 */
router.get('/admin/pickup-points', requireRole('admin'), controller.list);
router.get('/admin/pickup-points/create', requireRole('admin'), controller.showCreate);
router.post('/admin/pickup-points/create', requireRole('admin'), controller.create);
router.get('/admin/pickup-points/:id/edit', requireRole('admin'), controller.showEdit);
router.post('/admin/pickup-points/:id/edit', requireRole('admin'), controller.update);
router.post('/admin/pickup-points/:id/delete', requireRole('admin'), controller.delete);

/**
 * @openapi
 * /api/stations/{id}/points:
 *   get:
 *     tags: [Catalog]
 *     summary: Lấy danh sách điểm đón / trả của một bến xe (dùng khi khách đặt vé - TV4)
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Danh sách điểm đón/trả
 */
router.get('/api/stations/:id/points', controller.apiByStation);

module.exports = router;
