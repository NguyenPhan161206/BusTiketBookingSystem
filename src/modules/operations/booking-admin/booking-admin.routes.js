const express = require('express');
const createError = require('http-errors');
const db = require('../../../db/knex');
const { requireRole } = require('../../../middlewares/auth');
const { listBookings, statuses } = require('./booking-list');
const { cancel } = require('../../bookings/booking.service');
const { canCancel } = require('../../bookings/cancellation-policy');
const { issueForBooking } = require('../e-tickets/tickets.service');

const router = express.Router();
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
  const result = await listBookings(req.query);
  res.render('operations/booking-admin/list', {
    layout: 'admin',
    title: 'Quản lý đặt chỗ',
    ...result,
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
