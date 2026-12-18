const router = require('express').Router();
const createError = require('http-errors');
const { requireRole } = require('../../../middlewares/auth');
const controller = require('./bookings-api.controller');

const customer = requireRole('customer');
const customerOrAdmin = requireRole('customer', 'admin');

/**
 * @openapi
 * components:
 *   securitySchemes:
 *     bookingSession:
 *       type: apiKey
 *       in: cookie
 *       name: bts.sid
 *       description: Cookie được cấp sau khi đăng nhập tại /auth/login.
 *   parameters:
 *     BookingCode:
 *       in: path
 *       name: code
 *       required: true
 *       schema: { type: string, pattern: '^[A-Fa-f0-9]{24}$' }
 *     BookingCsrf:
 *       in: header
 *       name: X-CSRF-Token
 *       required: true
 *       description: Sau khi đăng nhập, lấy token từ thẻ meta csrf-token ở trang web.
 *       schema: { type: string }
 * /api/bookings:
 *   get:
 *     tags: [Bookings]
 *     summary: '#16 Danh sách đơn đặt vé'
 *     description: Khách xem đơn của mình. Quản trị viên xem mọi đơn.
 *     security: [{ bookingSession: [] }]
 *     parameters:
 *       - { in: query, name: code, description: Tiền tố mã đơn, schema: { type: string } }
 *       - { in: query, name: status, schema: { type: string, enum: [pending, expired, paid, cancelled] } }
 *       - { in: query, name: tripId, schema: { type: integer, minimum: 1 } }
 *       - { in: query, name: day, description: Ngày khởi hành theo giờ Việt Nam, schema: { type: string, format: date } }
 *       - { in: query, name: page, schema: { type: integer, minimum: 1, default: 1 } }
 *       - { in: query, name: perPage, schema: { type: integer, minimum: 1, maximum: 100, default: 20 } }
 *     responses:
 *       '200': { description: Danh sách đơn và thông tin phân trang }
 *       '400': { description: Bộ lọc hoặc tham số phân trang không hợp lệ }
 *       '401': { description: Chưa đăng nhập }
 *       '403': { description: Không có quyền }
 *   post:
 *     tags: [Bookings]
 *     summary: '#18 Giữ ghế và tạo đơn chờ thanh toán'
 *     description: Khách giữ từ 1 đến 8 ghế trong tối đa 10 phút.
 *     security: [{ bookingSession: [] }]
 *     parameters:
 *       - { $ref: '#/components/parameters/BookingCsrf' }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [tripId, seatCodes]
 *             properties:
 *               tripId: { type: integer, minimum: 1, example: 1 }
 *               seatCodes:
 *                 type: array
 *                 minItems: 1
 *                 maxItems: 8
 *                 uniqueItems: true
 *                 items: { type: string, maxLength: 50 }
 *                 example: [A01, A02]
 *     responses:
 *       '201': { description: Đã giữ ghế }
 *       '400': { description: Dữ liệu không hợp lệ }
 *       '401': { description: Chưa đăng nhập }
 *       '403': { description: Không có quyền hoặc CSRF không hợp lệ }
 *       '404': { description: Không tìm thấy chuyến }
 *       '409': { description: Ghế không còn trống hoặc chuyến không nhận đặt vé }
 * /api/bookings/{code}:
 *   parameters:
 *     - { $ref: '#/components/parameters/BookingCode' }
 *   get:
 *     tags: [Bookings]
 *     summary: '#17 Chi tiết đơn đặt vé'
 *     description: Chủ đơn hoặc quản trị viên xem đơn, ghế, thanh toán và mã vé còn hiệu lực.
 *     security: [{ bookingSession: [] }]
 *     responses:
 *       '200': { description: Chi tiết đơn đặt vé }
 *       '401': { description: Chưa đăng nhập }
 *       '403': { description: Không có quyền }
 *       '404': { description: Không tìm thấy đơn trong phạm vi truy cập }
 *   put:
 *     tags: [Bookings]
 *     summary: '#19 Lưu thông tin và thanh toán giả lập'
 *     description: Chủ đơn nhập thông tin hành khách theo thứ tự ghế đã giữ. Gửi lại yêu cầu không ghi thêm giao dịch.
 *     security: [{ bookingSession: [] }]
 *     parameters:
 *       - { $ref: '#/components/parameters/BookingCsrf' }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [contactName, contactEmail, contactPhone, pickupStopId, dropoffStopId, passengerNames]
 *             properties:
 *               contactName: { type: string, maxLength: 120, example: Nguyễn Văn An }
 *               contactEmail: { type: string, format: email, example: an@example.test }
 *               contactPhone: { type: string, example: '0901234567' }
 *               pickupStopId: { type: integer, minimum: 1 }
 *               dropoffStopId: { type: integer, minimum: 1 }
 *               passengerNames:
 *                 type: array
 *                 minItems: 1
 *                 maxItems: 8
 *                 items: { type: string, maxLength: 120 }
 *                 example: [Nguyễn Văn An, Trần Thị Bình]
 *     responses:
 *       '200': { description: Đã thanh toán và cấp mã vé }
 *       '400': { description: Dữ liệu không hợp lệ }
 *       '401': { description: Chưa đăng nhập }
 *       '403': { description: Không có quyền hoặc CSRF không hợp lệ }
 *       '404': { description: Không tìm thấy đơn trong phạm vi truy cập }
 *       '409': { description: Đơn hết hạn hoặc chuyến không nhận thanh toán }
 *   delete:
 *     tags: [Bookings]
 *     summary: '#20 Hủy đơn đặt vé'
 *     description: Chủ đơn hoặc quản trị viên có thể hủy. Vé đã thanh toán cần còn ít nhất 24 giờ trước giờ khởi hành.
 *     security: [{ bookingSession: [] }]
 *     parameters:
 *       - { $ref: '#/components/parameters/BookingCsrf' }
 *     responses:
 *       '200': { description: Đơn đã hủy. Đơn đã thanh toán có giao dịch hoàn tiền }
 *       '401': { description: Chưa đăng nhập }
 *       '403': { description: Không có quyền hoặc CSRF không hợp lệ }
 *       '404': { description: Không tìm thấy đơn trong phạm vi truy cập }
 *       '409': { description: Đơn không đáp ứng chính sách hủy }
 */
router.get('/api/bookings', customerOrAdmin, controller.list);
router.post('/api/bookings', customer, controller.hold);
router.get('/api/bookings/:code', customerOrAdmin, controller.detail);
router.put('/api/bookings/:code', customer, controller.checkout);
router.delete('/api/bookings/:code', customerOrAdmin, controller.cancel);

router.use('/api/bookings', (error, _req, _res, next) => {
  next(error.status === 422 ? createError(400, error.message) : error);
});

module.exports = router;
