/**
 * Module: trips
 * Phụ trách: Thành viên 3 - Lịch chạy và tìm kiếm chuyến
 * Bao gồm:
 * 1. home: Trang chủ (/) & API gợi ý địa điểm (/api/locations)
 * 2. search: Tìm kiếm chuyến (/trips) & API tìm kiếm AJAX (/api/trips/search)
 * 3. trip-detail: Chi tiết chuyến (/trips/:id) & API chi tiết (/api/trips/:id)
 * 4. trip-admin: Quản lý chuyến, điểm dừng, lập lịch & vòng đời (/admin/trips/*)
 */
const express = require('express');

const router = express.Router();

router.use(require('./home/home.routes'));
router.use(require('./search/search.routes'));
router.use(require('./trip-detail/trip-detail.routes'));
router.use(require('./trip-admin/trip-admin.routes'));

module.exports = router;
