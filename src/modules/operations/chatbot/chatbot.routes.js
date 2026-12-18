const express = require('express');
const { requireAuth } = require('../../../middlewares/auth');
const controller = require('./chatbot.controller');

const router = express.Router();

router.use(['/assistant', '/api/chatbot'], (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

router.get('/assistant', (_req, res) => res.redirect('/?assistant=1'));
router.get('/assistant/booking', requireAuth, (_req, res) => res.redirect('/?assistant=booking'));

/**
 * @openapi
 * /api/chatbot/trips:
 *   post:
 *     tags: [Chatbot]
 *     summary: Tìm chuyến theo điểm đi, điểm đến và ngày
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [from, to]
 *             properties:
 *               from: { type: string }
 *               to: { type: string }
 *               date: { type: string, format: date }
 *     responses:
 *       200: { description: Danh sách chuyến phù hợp }
 *       422: { description: Dữ liệu tìm kiếm không hợp lệ }
 */
router.post('/api/chatbot/trips', controller.trips);

/**
 * @openapi
 * /api/chatbot/policy:
 *   post:
 *     tags: [Chatbot]
 *     summary: Tra cứu chính sách và FAQ
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [question]
 *             properties:
 *               question: { type: string, maxLength: 200 }
 *     responses:
 *       200: { description: Kết quả và đường dẫn đối chiếu }
 *       422: { description: Câu hỏi không hợp lệ }
 */
router.post('/api/chatbot/policy', controller.policy);

/**
 * @openapi
 * /api/chatbot/booking:
 *   post:
 *     tags: [Chatbot]
 *     summary: Tìm vé trong tài khoản đang đăng nhập
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [code]
 *             properties:
 *               code: { type: string, minLength: 24, maxLength: 24 }
 *     responses:
 *       200: { description: Chuyến và liên kết chi tiết vé }
 *       401: { description: Chưa đăng nhập }
 *       404: { description: Đơn không có trong tài khoản }
 *       422: { description: Mã đặt chỗ không hợp lệ }
 */
router.post('/api/chatbot/booking', requireAuth, controller.booking);

/**
 * @openapi
 * /api/chatbot/message:
 *   post:
 *     tags: [Chatbot]
 *     summary: Nhận diện tác vụ từ câu tiếng Việt trong demo local
 *     parameters:
 *       - in: header
 *         name: X-CSRF-Token
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [message]
 *             properties:
 *               message: { type: string, minLength: 1, maxLength: 300 }
 *     responses:
 *       200: { description: Kết quả hoặc thông tin chuyển sang biểu mẫu }
 *       403: { description: CSRF không hợp lệ }
 *       422: { description: Tin nhắn không hợp lệ }
 *       429: { description: Hết hạn mức }
 *       502: { description: Gemini lỗi hoặc trả dữ liệu sai }
 *       503: { description: Gemini chưa bật cho demo local hoặc đang quá tải }
 *       504: { description: Gemini quá thời gian chờ }
 */
router.post('/api/chatbot/message', controller.message);

module.exports = router;
