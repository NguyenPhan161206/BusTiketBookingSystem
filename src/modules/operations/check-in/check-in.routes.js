const express = require('express');
const createError = require('http-errors');
const { requireRole } = require('../../../middlewares/auth');
const Trip = require('../../trips/trips/trips.model');
const service = require('./check-in.service');
const db = require('../../../db/knex');

const router = express.Router();
const tripPath = (id) => '/staff/trips/' + id;
const bookingPath = (id, code) => tripPath(id) + '/bookings/' + code;
const statusLabels = {
  pending: 'Chờ thanh toán',
  paid: 'Đã thanh toán',
  cancelled: 'Đã hủy',
  expired: 'Đã hết hạn',
};

function noStore(_req, res, next) {
  res.set('Cache-Control', 'no-store');
  next();
}

router.use('/staff', noStore, requireRole('staff'));

router.get('/staff', async (req, res) => {
  const trips = await service.listTrips(req.session.user.id);
  res.render('operations/check-in/trips', { title: 'Soát vé', trips });
});

router.param('tripId', async (req, _res, next, value) => {
  req.staffTrip = await service.assignedTrip(service.parseId(value), req.session.user.id);
  next();
});

router.get('/staff/trips/:tripId', async (req, res) => {
  const trip = req.staffTrip;
  const code = req.query.code;
  if (code === undefined) {
    const overview = await service.tripOverview(trip);
    return res.render('operations/check-in/trip', {
      title: 'Soát vé theo chuyến',
      trip,
      ...overview,
    });
  }

  try {
    const { booking } = await service.bookingDetail(trip, code);
    return res.redirect(303, bookingPath(trip.id, booking.code));
  } catch (error) {
    if (![404, 422].includes(error.status)) throw error;
    const overview = await service.tripOverview(trip);
    return res.status(error.status).render('operations/check-in/trip', {
      title: 'Soát vé theo chuyến',
      trip,
      ...overview,
      lookupError: error.message,
    });
  }
});

router.get('/staff/trips/:tripId/bookings/:code', async (req, res) => {
  const trip = req.staffTrip;
  const detail = await service.bookingDetail(trip, req.params.code);
  res.render('operations/check-in/booking', {
    title: 'Chi tiết vé hành khách',
    trip,
    ...detail,
    statusLabel: statusLabels[detail.booking.status],
  });
});

router.post('/staff/trips/:tripId/ticket', async (req, res) => {
  const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  if (!/^[A-Za-z0-9_-]{32}$/.test(token)) throw createError(422, 'Mã vé điện tử không hợp lệ.');
  const seat = await db('booking_seats')
    .join('bookings', 'bookings.id', 'booking_seats.booking_id')
    .where({
      'bookings.trip_id': req.staffTrip.id,
      'bookings.status': 'paid',
      'booking_seats.ticket_token': token,
    })
    .first('bookings.code', 'booking_seats.id');
  if (!seat) throw createError(404, 'Không tìm thấy vé hợp lệ trên chuyến này.');
  res.redirect(303, bookingPath(req.staffTrip.id, seat.code) + '#passenger-' + seat.id);
});

router.post('/staff/trips/:tripId/seats/:seatId/check-in', async (req, res) => {
  const { code, alreadyCheckedIn } = await service.checkIn(
    req.staffTrip.id,
    req.session.user.id,
    req.params.seatId,
    req.body?.sourceCode,
  );
  req.flash(
    'success',
    alreadyCheckedIn ? 'Hành khách đã được soát vé trước đó.' : 'Đã soát vé cho hành khách.',
  );
  res.redirect(303, bookingPath(req.staffTrip.id, code));
});

router.post('/staff/trips/:tripId/seats/:seatId/preview', async (req, res) => {
  const trip = req.staffTrip;
  const preview = await service.previewMove(trip, req.params.seatId, req.body || {});
  res.render('operations/check-in/confirm', { title: 'Xác nhận đổi ghế', trip, ...preview });
});

router.post('/staff/trips/:tripId/seats/:seatId/move', async (req, res) => {
  const code = await service.moveSeat(
    req.staffTrip.id,
    req.session.user.id,
    req.params.seatId,
    req.body || {},
  );
  req.flash('success', 'Đã cập nhật ghế của hành khách.');
  res.redirect(303, bookingPath(req.staffTrip.id, code));
});

router.get('/admin/trips/:id/staff', noStore, requireRole('admin'), async (req, res) => {
  const tripId = service.parseId(req.params.id);
  const trip = await Trip.findById(tripId);
  if (!trip) throw createError(404, 'Không tìm thấy chuyến xe.');
  const staff = await service.listStaff(tripId);
  res.render('operations/check-in/assignment', {
    title: 'Nhân viên phụ trách',
    layout: 'admin',
    trip,
    ...staff,
  });
});

router.post('/admin/trips/:id/staff', noStore, requireRole('admin'), async (req, res) => {
  const tripId = service.parseId(req.params.id);
  const { action, userId } = req.body || {};
  if (!['add', 'remove'].includes(action))
    throw createError(422, 'Chọn thao tác phân công hợp lệ.');
  await service.assignStaff(tripId, userId, action === 'remove');
  req.flash('success', 'Đã cập nhật phân công.');
  res.redirect(303, '/admin/trips/' + tripId + '/staff');
});

module.exports = router;
