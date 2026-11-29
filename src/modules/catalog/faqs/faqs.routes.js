const express = require('express');
const controller = require('./faqs.controller');
const { requireRole } = require('../../../middlewares/auth');

const router = express.Router();

/**
 * Route Quản trị Hỏi đáp & Chính sách (Admin)
 */
router.get('/admin/faqs', requireRole('admin'), controller.adminList);
router.get('/admin/faqs/create', requireRole('admin'), controller.showCreate);
router.post('/admin/faqs/create', requireRole('admin'), controller.create);
router.get('/admin/faqs/:id/edit', requireRole('admin'), controller.showEdit);
router.post('/admin/faqs/:id/edit', requireRole('admin'), controller.update);
router.post('/admin/faqs/:id/delete', requireRole('admin'), controller.delete);

/**
 * Route Khách hàng xem câu hỏi thường gặp
 */
router.get('/pages/faq', controller.publicFaq);

/**
 * @openapi
 * /api/faqs:
 *   get:
 *     tags: [Catalog]
 *     summary: Lấy danh sách câu hỏi thường gặp & chính sách (dùng cho Chatbot TV5)
 *     responses:
 *       200:
 *         description: Danh sách FAQ
 */
router.get('/api/faqs', controller.apiList);

module.exports = router;
