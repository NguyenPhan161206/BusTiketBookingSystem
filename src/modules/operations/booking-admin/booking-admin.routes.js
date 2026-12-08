const express = require('express');
const createError = require('http-errors');
const db = require('../../../db/knex');
const { requireRole } = require('../../../middlewares/auth');
const { parsePageParams, paginate } = require('../../../utils/paginate');
const { parseDay } = require('../date-range');
const { cancel } = require('../../bookings/booking.service');
const { canCancel } = require('../../bookings/cancellation-policy');
const { issueForBooking } = require('../e-tickets/tickets.service');

const router = express.Router();
const statuses = {
  pending: 'Chờ thanh toán',
  paid: 'Đã thanh toán',
  cancelled: 'Đã hủy',
  expired: 'Đã hết hạn',
};
const mailStatus = {
  pending: 'Đang chờ',
  sending: 'Đang gửi',
  sent: 'Đã gửi',
  failed: 'Gửi thất bại',
  skipped: 'Đã bỏ qua',
};
const validCode = /^[A-F0-9]{24}$/;

router.use(
  '/admin/bookings',
  (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  },
  requireRole('admin'),
);

router.get('/admin/bookings', async (req, res) => {
  const { page, perPage } = parsePageParams(req.query, 20);
  const code = String(req.query.code || '')
    .trim()
    .toUpperCase()
    .slice(0, 24);
  const status = Object.hasOwn(statuses, req.query.status) ? req.query.status : '';
  const tripId = String(req.query.tripId || '');
  if (tripId && (!/^\d{1,10}$/.test(tripId) || Number(tripId) > 2147483647)) {
    throw createError(422, 'Mã chuyến không hợp lệ.');
  }
  const day = req.query.day || '';
  const now = new Date();
  const query = db('bookings')
    .select(
      'code',
      'trip_id',
      'trip_name',
      'departure_time',
      'contact_name',
      'status',
      'hold_expires_at',
      'total_amount',
    )
    .orderBy('created_at', 'desc')
    .orderBy('id', 'desc');
  if (code) query.where('code', 'like', code.replace(/[^A-F0-9]/g, '') + '%').whereNotNull('code');
  if (code && !/^[A-F0-9]+$/.test(code)) throw createError(422, 'Mã đặt chỗ không hợp lệ.');
  if (tripId) query.where('trip_id', tripId);
  if (status === 'expired') {
    query.where((expired) =>
      expired
        .where('status', 'expired')
        .orWhere((pending) =>
          pending.where('status', 'pending').where('hold_expires_at', '<=', now),
        ),
    );
  } else if (status) {
    query.where('status', status);
    if (status === 'pending') query.where('hold_expires_at', '>', now);
  }
  if (day) {
    const start = parseDay(day);
    query
      .where('departure_time', '>=', start)
      .where('departure_time', '<', new Date(start.getTime() + 86400000));
  }
  const { data, pagination } = await paginate(query, { page, perPage });
  const bookings = data.map((row) => ({
    ...row,
    label:
      statuses[row.status === 'pending' && row.hold_expires_at <= now ? 'expired' : row.status],
  }));
  res.render('operations/booking-admin/list', {
    layout: 'admin',
    title: 'Quản lý đặt chỗ',
    bookings,
    pagination,
    filters: { code, status, tripId, day },
  });
});

router.param('code', async (req, _res, next, value) => {
  const code = value.trim().toUpperCase();
  if (!validCode.test(code)) throw createError(404, 'Không tìm thấy đơn đặt vé.');
  req.adminBooking = await db('bookings').where({ code }).first();
  if (!req.adminBooking) throw createError(404, 'Không tìm thấy đơn đặt vé.');
  next();
});

router.get('/admin/bookings/:code', async (req, res) => {
  const booking = req.adminBooking;
  const now = new Date();
  const [seats, payments, mail, changes, trip] = await Promise.all([
    db('booking_seats as seat')
      .leftJoin('users as staff', 'staff.id', 'seat.checked_in_by')
      .where('seat.booking_id', booking.id)
      .select(
        'seat.seat_code',
        'seat.passenger_name',
        'seat.checked_in_at',
        'staff.full_name as staff_name',
      )
      .orderBy('seat.id'),
    db('booking_payments').where({ booking_id: booking.id }).orderBy('id'),
    db('ticket_emails').where({ booking_id: booking.id }).orderBy('id', 'desc'),
    db('booking_seat_changes as change')
      .join('booking_seats as seat', 'seat.id', 'change.booking_seat_id')
      .leftJoin('users as staff', 'staff.id', 'change.changed_by')
      .where('seat.booking_id', booking.id)
      .select(
        'change.from_code',
        'change.to_code',
        'change.changed_at',
        'seat.passenger_name',
        'staff.full_name as staff_name',
      )
      .orderBy('change.id', 'desc'),
    db('trips').where({ id: booking.trip_id }).first('status', 'departure_time'),
  ]);
  const state =
    booking.status === 'pending' && booking.hold_expires_at <= now ? 'expired' : booking.status;
  res.render('operations/booking-admin/detail', {
    layout: 'admin',
    title: 'Chi tiết đặt chỗ',
    booking,
    seats,
    payments,
    changes,
    mail: mail.map((job) => ({ ...job, label: mailStatus[job.status] })),
    label: statuses[state],
    canCancel: canCancel(booking, trip, now),
  });
});

router.post('/admin/bookings/:code/resend', async (req, res) => {
  await issueForBooking(req.adminBooking, { resend: true });
  req.flash('success', 'Email vé đã được đưa vào hàng đợi gửi.');
  res.redirect(303, '/admin/bookings/' + req.adminBooking.code);
});

router.post('/admin/bookings/:code/cancel', async (req, res) => {
  await cancel(req.adminBooking.code, req.session.user.id, { admin: true });
  req.flash('success', 'Đã hủy đơn đặt vé.');
  res.redirect(303, '/admin/bookings/' + req.adminBooking.code);
});

module.exports = router;
