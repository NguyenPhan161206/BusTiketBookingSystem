const express = require('express');
const db = require('../../../db/knex');
const { requireRole } = require('../../../middlewares/auth');
const { loadReport } = require('./reports.service');

const router = express.Router();

router.get('/admin/reports', requireRole('admin'), async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const routeId = req.query.routeId || '';
  const { filters, report } = await loadReport(req.query);
  const routes = await db('routes').select('id', 'name').orderBy('name');
  if (req.accepts(['html', 'json']) === 'json') return res.json(report);
  res.render('operations/reports/index', {
    layout: 'admin',
    title: 'Tổng quan vận hành',
    ...report,
    filters,
    routes: routes.map((route) => ({ ...route, selected: String(route.id) === routeId })),
  });
});

module.exports = router;
