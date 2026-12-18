const createError = require('http-errors');
const Trip = require('../trips/trips/trips.model');
const TripService = require('../trips/trips/trips.service');
const { apiSearch } = require('../trips/search/search.controller');
const { apiDetail } = require('../trips/trip-detail/trip-detail.controller');
const { toDateTimeLocalInput, parseLocalDateTimeInput } = require('../trips/utils/trip-formatters');
const { parseDay } = require('../operations/date-range');
const { requireRole } = require('../../middlewares/auth');
const { ok } = require('../../utils/apiResponse');
const { invalid, choice, integer, optionalId, string, boolean, pagination } = require('./input');

const admin = requireRole('admin');
const states = ['draft', 'active', 'departed', 'completed', 'cancelled'];

function optionalDate(value) {
  if (value !== undefined && value !== '') parseDay(value);
  return value;
}

function localTime(value, current, field, required = false) {
  if (value === undefined && current) {
    const timestamp = new Date(current);
    return (
      toDateTimeLocalInput(timestamp) + ':' + String(timestamp.getUTCSeconds()).padStart(2, '0')
    );
  }
  const input = string(value, field, 19, required);
  if (input) {
    parseDay(input.slice(0, 10));
    const parsed = parseLocalDateTimeInput(input);
    if (!parsed || toDateTimeLocalInput(parsed) !== input.slice(0, 16)) invalid(field);
  }
  return input;
}

function tripInput(body, current = {}) {
  return {
    route_id: integer(body.route_id ?? current.route_id, 'route_id'),
    bus_id: optionalId(body.bus_id === null ? '' : (body.bus_id ?? current.bus_id ?? ''), 'bus_id'),
    departure_time: localTime(body.departure_time, current.departure_time, 'departure_time', true),
    arrival_time: localTime(body.arrival_time, current.arrival_time, 'arrival_time'),
    price: integer(body.price ?? current.price, 'price'),
    notes: string(body.notes ?? current.notes ?? '', 'notes', 1000),
  };
}

module.exports = function tripRoutes(router) {
  router.get('/api/trips/search', async (req, res) => {
    const query = req.query;
    pagination(query, 8);
    if (query.scope === 'admin') {
      return admin(req, res, async () => {
        const result = await Trip.adminList({
          ...pagination(query, 12),
          routeId: optionalId(query.routeId, 'routeId'),
          busId: optionalId(query.busId, 'busId'),
          status: choice(query.status, 'status', states, ''),
          dateFrom: optionalDate(query.dateFrom),
          dateTo: optionalDate(query.dateTo),
          q: string(query.q, 'q', 150),
        });
        return ok(res, { trips: result.data, pagination: result.pagination });
      });
    }
    if (query.scope !== undefined) invalid('scope');
    choice(query.view, 'view', ['cards'], '');
    optionalDate(query.date);
    string(query.from, 'from', 150);
    string(query.to, 'to', 150);
    const bounds = {};
    for (const key of ['minSeats', 'minPrice', 'maxPrice']) {
      if (query[key] !== undefined && query[key] !== '') bounds[key] = integer(query[key], key, 0);
    }
    if (bounds.minPrice > bounds.maxPrice) invalid('maxPrice');
    choice(query.sort, 'sort', ['time_asc', 'time_desc', 'price_asc', 'price_desc'], 'time_asc');
    choice(query.timeSlot, 'timeSlot', ['early_morning', 'morning', 'afternoon', 'evening'], '');
    choice(query.busType, 'busType', ['sleeper', 'limousine', 'seat'], '');
    return apiSearch(req, res);
  });
  router.get('/api/trips/:id', apiDetail);
  router.post('/api/trips', admin, async (req, res) => {
    const body = req.body || {};
    const status = choice(body.status, 'status', ['draft', 'active'], 'draft');
    const trip = await TripService.createTrip({
      ...tripInput(body),
      auto_populate_stops:
        body.auto_populate_stops === undefined
          ? true
          : boolean(body.auto_populate_stops, 'auto_populate_stops'),
      publish_now:
        body.publish_now === undefined
          ? status === 'active'
          : boolean(body.publish_now, 'publish_now'),
    });
    return ok(res, trip, 'Đã tạo chuyến xe.', 201);
  });
  router.put('/api/trips/:id', admin, async (req, res) => {
    const id = integer(req.params.id, 'id');
    const body = req.body || {};
    const current = await Trip.findById(id);
    if (!current) throw createError(404, 'Không tìm thấy chuyến xe.');
    if (body.status !== undefined) {
      const status = choice(body.status, 'status', states);
      if (Object.keys(body).length !== 1) invalid('status');
      if (status !== current.status) {
        try {
          await TripService.transitionStatus(id, status);
        } catch (error) {
          if (error.status === 422) error.status = error.statusCode = 409;
          throw error;
        }
      }
    } else {
      await TripService.updateTrip(id, tripInput(body, current));
    }
    return ok(res, await Trip.findById(id), 'Đã cập nhật chuyến xe.');
  });
  router.delete('/api/trips/:id', admin, async (req, res) => {
    const id = integer(req.params.id, 'id');
    try {
      await TripService.deleteTrip(id);
    } catch (error) {
      if (error.status === 422) error.status = error.statusCode = 409;
      throw error;
    }
    return ok(res, { id }, 'Đã xóa chuyến xe.');
  });
};
