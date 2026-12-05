const express = require('express');
const controller = require('./trip-admin.controller');
const { requireRole } = require('../../../middlewares/auth');

const router = express.Router();

// Tất cả route quản trị chuyến xe yêu cầu quyền admin
router.get('/admin/trips', requireRole('admin'), controller.list);

router.get('/admin/trips/create', requireRole('admin'), controller.showCreate);
router.post('/admin/trips/create', requireRole('admin'), controller.create);

router.get('/admin/trips/schedule', requireRole('admin'), controller.showSchedule);
router.post('/admin/trips/schedule', requireRole('admin'), controller.schedule);

router.get('/admin/trips/:id', requireRole('admin'), controller.detail);
router.get('/admin/trips/:id/edit', requireRole('admin'), controller.showEdit);
router.post('/admin/trips/:id/edit', requireRole('admin'), controller.update);
router.post('/admin/trips/:id/status', requireRole('admin'), controller.changeStatus);
router.post('/admin/trips/:id/delete', requireRole('admin'), controller.delete);

router.post('/admin/trips/:id/stops', requireRole('admin'), controller.addStop);
router.post(
  '/admin/trips/:id/stops/auto-populate',
  requireRole('admin'),
  controller.autoPopulateStops,
);
router.post('/admin/trips/:id/stops/:stopId/delete', requireRole('admin'), controller.deleteStop);

module.exports = router;
