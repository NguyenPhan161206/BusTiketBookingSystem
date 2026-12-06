/**
 * Module: catalog
 * Phụ trách: Thành viên 2 - Danh mục vận hành và nội dung
 * Đầy đủ 100% các tính năng theo phân công đề tài:
 * 1. stations: Bến xe
 * 2. routes: Tuyến xe
 * 3. seat-layouts: Sơ đồ ghế
 * 4. buses: Xe khách
 * 5. pickup-points: Điểm đón / trả
 * 6. news: Tin tức & Khuyến mãi (Admin & Khách)
 * 7. faqs: Hỏi đáp & Chính sách (Admin & Khách)
 * 8. static-pages: Trang tĩnh với Tailwind CSS (/pages/*)
 */
const express = require('express');
const { requireRole } = require('../../middlewares/auth');

const router = express.Router();

// 1. Quản lý Bến xe
router.use(require('./stations/stations.routes'));

// 2. Quản lý Tuyến xe
router.use(require('./routes/routes.routes'));

// 3. Quản lý Sơ đồ ghế
router.use(require('./seat-layouts/seat-layouts.routes'));

// 4. Quản lý Xe khách
router.use(require('./buses/buses.routes'));

// 5. Quản lý Điểm đón / trả
router.use(require('./pickup-points/pickup-points.routes'));

// 6. Quản lý Tin tức & Khuyến mãi
router.use(require('./news/news.routes'));

// 7. Quản lý Hỏi đáp & Chính sách (FAQ)
router.use(require('./faqs/faqs.routes'));

// 8. Trang tĩnh (Tailwind CSS)
router.use(require('./static-pages/static-pages.routes'));

// Fallback: khi vào /admin thì chuyển hướng vào /admin/stations
router.get('/admin', requireRole('admin'), (_req, res) => {
  res.redirect('/admin/stations');
});

module.exports = router;
