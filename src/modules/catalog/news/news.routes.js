const express = require('express');
const controller = require('./news.controller');
const { requireRole } = require('../../../middlewares/auth');

const router = express.Router();

/**
 * Route Quản trị Tin tức & Khuyến mãi (Admin)
 */
router.get('/admin/news', requireRole('admin'), controller.adminList);
router.get('/admin/news/create', requireRole('admin'), controller.showCreate);
router.post('/admin/news/create', requireRole('admin'), controller.create);
router.get('/admin/news/:id/edit', requireRole('admin'), controller.showEdit);
router.post('/admin/news/:id/edit', requireRole('admin'), controller.update);
router.post('/admin/news/:id/delete', requireRole('admin'), controller.delete);

/**
 * Route Khách hàng xem tin tức & ưu đãi
 */
router.get('/news', controller.publicList);
router.get('/news/:slug', controller.publicDetail);

/**
 * @openapi
 * /api/news:
 *   get:
 *     tags: [Catalog]
 *     summary: Lấy tin tức & khuyến mãi mới nhất (cho chatbot TV5)
 *     responses:
 *       200:
 *         description: Danh sách tin tức
 */
router.get('/api/news', controller.apiLatest);

module.exports = router;
