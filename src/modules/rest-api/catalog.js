const createError = require('http-errors');
const db = require('../../db/knex');
const Route = require('../catalog/routes/routes.model');
const { requireRole } = require('../../middlewares/auth');
const { ok } = require('../../utils/apiResponse');
const {
  choice,
  string,
  integer,
  optionalId,
  pagination,
  invalid,
  databaseError,
} = require('./input');

async function writeRoute(body, id) {
  return db.transaction(async (trx) => {
    const current = id ? await trx('routes').where({ id }).forUpdate().first() : {};
    if (!current) throw createError(404, 'Không tìm thấy tuyến xe.');
    const data = { ...current, ...body };
    const origin = integer(data.origin_station_id, 'origin_station_id');
    const destination = integer(data.destination_station_id, 'destination_station_id');
    if (origin === destination) invalid('destination_station_id');
    const stations = await trx('stations')
      .whereIn('id', [origin, destination])
      .orderBy('id')
      .forUpdate();
    if (stations.length !== 2) throw createError(404, 'Không tìm thấy bến xe.');
    const duplicate = await Route.findByEndpoints(origin, destination, trx);
    if (duplicate && duplicate.id !== id) throw createError(409, 'Tuyến giữa hai bến đã tồn tại.');
    const province = (stationId) => stations.find((station) => station.id === stationId).province;
    const row = {
      name: string(data.name, 'name', 150) || province(origin) + ' - ' + province(destination),
      origin_station_id: origin,
      destination_station_id: destination,
      distance_km: integer(data.distance_km === '' ? 0 : (data.distance_km ?? 0), 'distance_km', 0),
      duration_minutes: integer(
        data.duration_minutes === '' ? 0 : (data.duration_minutes ?? 0),
        'duration_minutes',
        0,
      ),
      base_price: integer(data.base_price, 'base_price', 0),
      status: choice(data.status, 'status', ['active', 'inactive'], 'active'),
    };
    return id ? Route.update(id, row, trx) : Route.create(row, trx);
  });
}

module.exports = function catalogRoutes(router) {
  const admin = requireRole('admin');
  router.get('/api/routes', async (req, res) => {
    const query = req.query;
    if (!Object.keys(query).length) return ok(res, await Route.getAllActive());
    const operator = req.session.user?.role === 'admin';
    const status = choice(query.status, 'status', ['active', 'inactive', 'all'], 'active');
    if (status !== 'active' && !operator) throw createError(403, 'Cần quyền quản trị tuyến.');
    const result = await Route.list({
      ...pagination(query),
      q: string(query.q, 'q', 150),
      originId: optionalId(query.originId, 'originId'),
      destinationId: optionalId(query.destinationId, 'destinationId'),
      status: status === 'all' ? '' : status,
      sort: choice(query.sort, 'sort', ['id', 'name', 'price'], 'id'),
    });
    return ok(res, { items: result.data, pagination: result.pagination });
  });
  router.get('/api/routes/:id', async (req, res) => {
    const route = await Route.findById(integer(req.params.id, 'id'));
    if (!route || (route.status !== 'active' && req.session.user?.role !== 'admin')) {
      throw createError(404, 'Không tìm thấy tuyến xe.');
    }
    return ok(res, route);
  });
  router.post('/api/routes', admin, async (req, res) => {
    const route = await writeRoute(req.body || {});
    return ok(res, route, 'Đã thêm tuyến xe.', 201);
  });
  router.put('/api/routes/:id', admin, async (req, res) =>
    ok(res, await writeRoute(req.body || {}, integer(req.params.id, 'id')), 'Đã cập nhật tuyến.'),
  );
  router.delete('/api/routes/:id', admin, async (req, res) => {
    const id = integer(req.params.id, 'id');
    try {
      if (!(await Route.delete(id))) throw createError(404, 'Không tìm thấy tuyến xe.');
      return ok(res, { id }, 'Đã xóa tuyến.');
    } catch (error) {
      databaseError(error);
    }
  });
};
