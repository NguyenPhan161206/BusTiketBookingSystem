const db = require('../../db/knex');
const { dateRange } = require('../operations/date-range');
const { loadReport } = require('../operations/reports/reports.service');
const { requireRole } = require('../../middlewares/auth');
const { ok } = require('../../utils/apiResponse');
const { optionalId, integer } = require('./input');

function selectSummary(fields, report) {
  function select(row) {
    const data = Object.fromEntries(fields.map((field) => [field, row[field]]));
    if (row.name !== undefined) data.name = row.name;
    return data;
  }
  return {
    total: select(report.total),
    byRoute: report.byRoute.map(select),
    byDate: report.byDate.map(select),
  };
}

async function customerSummary({ start, end, routeId, limit }) {
  const payments = db('booking_payments as payment')
    .where('payment.created_at', '>=', start)
    .where('payment.created_at', '<', end)
    .groupBy('payment.booking_id')
    .select('payment.booking_id')
    .select(db.raw("SUM(CASE WHEN kind = 'charge' THEN amount ELSE -amount END) AS net"))
    .select(db.raw("BOOL_OR(kind = 'charge') AS purchased"));
  const seats = db('booking_seats')
    .groupBy('booking_id')
    .select('booking_id')
    .count({ seat_count: '*' });
  const query = db('bookings as booking')
    .join('users as customer', 'customer.id', 'booking.user_id')
    .join('trips as trip', 'trip.id', 'booking.trip_id')
    .join(payments.as('payments'), 'payments.booking_id', 'booking.id')
    .leftJoin(seats.as('seats'), 'seats.booking_id', 'booking.id')
    .select('customer.id', 'customer.full_name')
    .select(db.raw('COUNT(*) FILTER (WHERE payments.purchased) AS orders'))
    .select(db.raw('COALESCE(SUM(seats.seat_count) FILTER (WHERE payments.purchased), 0) AS seats'))
    .select(db.raw('SUM(payments.net) AS net'))
    .groupBy('customer.id', 'customer.full_name')
    .orderBy('net', 'desc')
    .orderBy('customer.id')
    .limit(limit);
  if (routeId) query.where('trip.route_id', routeId);
  return (await query).map((row) => ({
    ...row,
    orders: Number(row.orders),
    seats: Number(row.seats),
    net: Number(row.net),
  }));
}

module.exports = function reportRoutes(router) {
  const admin = requireRole('admin');
  for (const [reportName, fields] of [
    ['revenue', ['collected', 'refunded', 'net', 'sold']],
    ['occupancy', ['capacity', 'occupied', 'occupancy', 'unknown']],
  ]) {
    router.get('/api/reports/' + reportName, admin, async (req, res) => {
      const routeId = optionalId(req.query.routeId, 'routeId');
      const { filters, report } = await loadReport({
        ...req.query,
        routeId: routeId && String(routeId),
      });
      return ok(res, {
        from: filters.from,
        to: filters.to,
        routeId: routeId ?? null,
        ...selectSummary(fields, report),
      });
    });
  }
  router.get('/api/reports/customers', admin, async (req, res) => {
    const filters = dateRange(req.query);
    const routeId = optionalId(req.query.routeId, 'routeId');
    const limit = req.query.limit === undefined ? 10 : integer(req.query.limit, 'limit', 1, 100);
    const items = await customerSummary({ ...filters, routeId, limit });
    return ok(res, { from: filters.from, to: filters.to, routeId: routeId ?? null, items });
  });
};
