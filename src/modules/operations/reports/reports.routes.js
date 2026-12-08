const express = require('express');
const createError = require('http-errors');
const db = require('../../../db/knex');
const { requireRole } = require('../../../middlewares/auth');
const { dateRange } = require('../date-range');

const router = express.Router();

const zero = { collected: 0, refunded: 0, sold: 0, capacity: 0, occupied: 0, unknown: 0 };
function addTotals(target, row) {
  for (const key of Object.keys(zero)) target[key] += Number(row[key] || 0);
}
function formatTotals(row) {
  return {
    ...row,
    net: row.collected - row.refunded,
    occupancy: row.capacity
      ? ((row.occupied * 100) / row.capacity).toFixed(1).replace('.', ',') + '%'
      : '—',
  };
}

router.get('/admin/reports', requireRole('admin'), async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const filters = dateRange(req.query);
  const routeId = req.query.routeId || '';
  if (
    routeId &&
    (typeof routeId !== 'string' || !/^\d{1,10}$/.test(routeId) || Number(routeId) > 2147483647)
  ) {
    throw createError(422, 'Tuyến xe không hợp lệ.');
  }
  const { rows } = await db.raw(
    `
    WITH payments AS (
      SELECT to_char(p.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS day, t.route_id,
        SUM(CASE WHEN p.kind = 'charge' THEN p.amount ELSE 0 END) AS collected,
        SUM(CASE WHEN p.kind = 'refund' THEN p.amount ELSE 0 END) AS refunded,
        SUM(CASE WHEN p.kind = 'charge' THEN (SELECT count(*) FROM booking_seats s WHERE s.booking_id = b.id) ELSE 0 END) AS sold
      FROM booking_payments p JOIN bookings b ON b.id = p.booking_id JOIN trips t ON t.id = b.trip_id
      WHERE p.created_at >= :start AND p.created_at < :end AND (CAST(:route AS integer) IS NULL OR t.route_id = :route)
      GROUP BY 1, t.route_id
    ), occupancy AS (
      SELECT to_char(t.departure_time AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS day, t.route_id,
        SUM(t.seat_capacity_at_publish) AS capacity,
        SUM(CASE WHEN t.seat_capacity_at_publish > 0 THEN (
          SELECT count(*) FROM booking_seats s JOIN bookings b ON b.id = s.booking_id
          WHERE b.trip_id = t.id AND b.status = 'paid'
        ) ELSE 0 END) AS occupied,
        count(*) FILTER (WHERE t.seat_capacity_at_publish IS NULL) AS unknown
      FROM trips t
      WHERE t.departure_time >= :start AND t.departure_time < :end AND (CAST(:route AS integer) IS NULL OR t.route_id = :route)
        AND t.status IN ('active','departed','completed')
      GROUP BY 1, t.route_id
    )
    SELECT COALESCE(p.day, o.day) AS day, r.name AS route_name, r.id AS route_id,
      p.collected, p.refunded, p.sold, o.capacity, o.occupied, o.unknown
    FROM payments p FULL OUTER JOIN occupancy o USING (day, route_id)
    JOIN routes r ON r.id = COALESCE(p.route_id, o.route_id)
    ORDER BY day DESC, r.name
  `,
    { start: filters.start, end: filters.end, route: routeId || null },
  );

  const total = { ...zero };
  const byRoute = new Map();
  const byDate = new Map();
  for (const row of rows) {
    if (!byRoute.has(row.route_id)) byRoute.set(row.route_id, { ...zero, name: row.route_name });
    if (!byDate.has(row.day)) byDate.set(row.day, { ...zero, name: row.day });
    addTotals(byRoute.get(row.route_id), row);
    addTotals(byDate.get(row.day), row);
    addTotals(total, row);
  }
  const routes = await db('routes').select('id', 'name').orderBy('name');
  const report = {
    total: formatTotals(total),
    byRoute: [...byRoute.values()].map(formatTotals),
    byDate: [...byDate.values()].map(formatTotals),
  };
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
