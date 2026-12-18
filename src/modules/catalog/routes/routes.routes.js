const express = require('express');
const controller = require('./routes.controller');
const { requireRole } = require('../../../middlewares/auth');

const router = express.Router();

/**
 * Route Quản trị Tuyến xe (Admin)
 */
router.get('/admin/routes', requireRole('admin'), controller.list);
router.get('/admin/routes/create', requireRole('admin'), controller.showCreate);
router.post('/admin/routes/create', requireRole('admin'), controller.create);
router.get('/admin/routes/:id/edit', requireRole('admin'), controller.showEdit);
router.post('/admin/routes/:id/edit', requireRole('admin'), controller.update);
router.post('/admin/routes/:id/delete', requireRole('admin'), controller.delete);

module.exports = router;
