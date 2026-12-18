const createError = require('http-errors');
const db = require('../../db/knex');
const service = require('../bookings/booking.service');
const { listBookings, statuses } = require('../operations/booking-admin/booking-list');
const { requireRole } = require('../../middlewares/auth');
const { ok } = require('../../utils/apiResponse');
const { invalid, integer, choice, string, pagination } = require('./input');

async function detail(code, user) {
  const bundle = await service.getBooking(code, user.id, { admin: user.role === 'admin' });
  const { booking, seats, trip, canCancel, canContinue } = bundle;
  const payments = await db('booking_payments')
    .where({ booking_id: booking.id })
    .select('kind', 'amount', 'created_at')
    .orderBy('id');
  const {
    code: bookingCode,
    status,
    trip_id,
    total_amount,
    hold_expires_at,
    departure_time,
    contact_name,
    contact_email,
    contact_phone,
    pickup_stop_id,
    dropoff_stop_id,
  } = booking;
  return {
    code: bookingCode,
    status,
    trip_id,
    total_amount: Number(total_amount),
    hold_expires_at,
    departure_time,
    contact_name,
    contact_email,
    contact_phone,
    pickup_stop_id,
    dropoff_stop_id,
    tripStatus: trip.status,
    canCancel,
    canContinue,
    payments: payments.map((payment) => ({ ...payment, amount: Number(payment.amount) })),
    seats: seats.map(({ id, seat_code, passenger_name, ticket_token, checked_in_at }) => ({
      id,
      seat_code,
      passenger_name,
      ticket_token,
      checked_in_at,
    })),
  };
}

module.exports = function bookingRoutes(router) {
  const readers = requireRole('customer', 'admin');
  const customer = requireRole('customer');
  router.get('/api/bookings', readers, async (req, res) => {
    const query = req.query;
    pagination(query, 20);
    choice(query.status, 'status', Object.keys(statuses), '');
    string(query.code, 'code', 24);
    const user = req.session.user;
    const result = await listBookings(query, user.role === 'admin' ? undefined : user.id);
    const items = result.bookings.map((row) => ({ ...row, total_amount: Number(row.total_amount) }));
    return ok(res, { items, pagination: result.pagination });
  });
  router.get('/api/bookings/:code', readers, async (req, res) =>
    ok(res, await detail(req.params.code, req.session.user)),
  );
  router.post('/api/bookings', customer, async (req, res) => {
    const tripId = integer(req.body?.tripId, 'tripId');
    if (!Array.isArray(req.body?.seatCodes)) invalid('seatCodes');
    const user = req.session.user;
    const booking = await service.holdSeats(tripId, req.body.seatCodes, user.id);
    return ok(res, await detail(booking.code, user), 'Đã giữ ghế.', 201);
  });
  router.put('/api/bookings/:code', customer, async (req, res) => {
    const user = req.session.user;
    const code = req.params.code;
    const action = choice(req.body?.action, 'action', ['checkout', 'pay']);
    if (action === 'checkout') {
      await service.saveCheckout(code, user.id, req.body);
    } else {
      const outcome = choice(req.body?.outcome, 'outcome', ['success', 'failure']);
      if (!(await service.pay(code, user.id, outcome))) {
        throw createError(409, 'Thanh toán giả lập thất bại. Có thể thử lại trước khi hết hạn.');
      }
    }
    return ok(
      res,
      await detail(code, user),
      action === 'checkout' ? 'Đã lưu thông tin.' : 'Đã thanh toán.',
    );
  });
  router.delete('/api/bookings/:code', readers, async (req, res) => {
    const user = req.session.user;
    await service.cancel(req.params.code, user.id, { admin: user.role === 'admin' });
    return ok(res, await detail(req.params.code, user), 'Đã hủy đặt vé.');
  });
};
