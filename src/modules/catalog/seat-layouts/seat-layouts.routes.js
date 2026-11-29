const express = require('express');
const controller = require('./seat-layouts.controller');
const { requireRole } = require('../../../middlewares/auth');

const router = express.Router();

/**
 * Route Quản trị Sơ đồ ghế (Admin)
 */
router.get('/admin/seat-layouts', requireRole('admin'), controller.list);
router.get('/admin/seat-layouts/create', requireRole('admin'), controller.showCreate);
router.post('/admin/seat-layouts/create', requireRole('admin'), controller.create);
router.get('/admin/seat-layouts/:id', requireRole('admin'), controller.showDetail);
router.post('/admin/seat-layouts/:id/delete', requireRole('admin'), controller.delete);

/**
 * @openapi
 * /api/seat-layouts/{id}:
 *   get:
 *     tags: [Catalog]
 *     summary: Lấy chi tiết ma trận sơ đồ ghế (dùng cho tính năng chọn ghế của TV4)
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Chi tiết sơ đồ ghế và danh sách vị trí ghế
 */
router.get('/api/seat-layouts/:id', controller.apiDetail);

module.exports = router;
