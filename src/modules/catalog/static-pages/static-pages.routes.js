const express = require('express');
const { cancellationPolicy, seatHoldPolicy, checkInPolicy } = require('./ticket-terms');

const router = express.Router();

/**
 * Các trang tĩnh sử dụng layout 'static' và Tailwind CSS
 */
router.get('/pages/about', (_req, res) => {
  res.render('catalog/static-pages/about', { layout: 'static', title: 'Giới thiệu' });
});

router.get('/pages/contact', (_req, res) => {
  res.render('catalog/static-pages/contact', { layout: 'static', title: 'Liên hệ & Hỗ trợ' });
});

router.get('/pages/terms', (_req, res) => {
  res.render('catalog/static-pages/terms', {
    layout: 'static',
    title: 'Điều khoản sử dụng',
    cancellationPolicy,
    seatHoldPolicy,
    checkInPolicy,
  });
});

router.get('/pages/privacy', (_req, res) => {
  res.render('catalog/static-pages/privacy', { layout: 'static', title: 'Chính sách bảo mật' });
});

module.exports = router;
