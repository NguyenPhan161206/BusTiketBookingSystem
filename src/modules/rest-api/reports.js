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
  const { rows } = await db.raw('SELECT * FROM fn_report_customers(?, ?, ?, ?)', [
    start,
    end,
    routeId || null,
    limit,
  ]);
  return rows.map((row) => ({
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
