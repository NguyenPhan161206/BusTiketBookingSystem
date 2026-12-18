const express = require('express');
const { requireAuth } = require('../../middlewares/auth');
const { ok } = require('../../utils/apiResponse');
const bookingService = require('./booking.service');
const tickets = require('../operations/e-tickets/tickets.service');
const createError = require('http-errors');

const router = express.Router();

const bookingPath = (code) => '/bookings/' + encodeURIComponent(code);
const checkoutPath = (code) => bookingPath(code) + '/checkout';
const paymentPath = (code) => '/payment/' + encodeURIComponent(code);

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

router.use(['/booking', '/bookings', '/payment', '/lookup', '/api/seats'], noStore);
router.use(['/bookings', '/payment', '/lookup'], requireAuth);
router.use('/api/bookings', noStore);
router.use(require('./api/bookings-api.routes'));

router.get('/booking/:tripId', async (req, res) => {
  const { trip, decks } = await bookingService.getSeatMap(req.params.tripId);
  const title = req.session.user ? 'Chọn ghế' : 'Sơ đồ ghế';
  res.render('bookings/seat-map', { title, trip, decks });
});

router.get('/api/seats/:tripId', async (req, res) => {
  const { decks } = await bookingService.getSeatMap(req.params.tripId);
  ok(
    res,
    decks.flatMap((deck) => deck.seats.map(({ code, state }) => ({ code, state }))),
  );
});

router.post('/booking/:tripId/hold', requireAuth, async (req, res) => {
  try {
    const booking = await bookingService.holdSeats(
      req.params.tripId,
      req.body?.seatCodes,
      req.session.user.id,
    );
    return res.redirect(303, checkoutPath(booking.code));
  } catch (error) {
    if (![409, 422].includes(error.status)) throw error;
    req.flash('danger', error.message);
    return res.redirect(303, '/booking/' + encodeURIComponent(req.params.tripId));
  }
});

async function renderCheckout(req, res, values, error) {
  const bundle = await bookingService.getCheckout(req.params.code, req.session.user.id);
  const { booking, seats, stops, canContinue } = bundle;
  if (!canContinue) return res.redirect(303, bookingPath(booking.code));

  const pickupId = Number(values?.pickupStopId);
  const dropoffId = Number(values?.dropoffStopId);
  const passengerNames = [values?.passengerNames].flat();
  return res.status(error ? 422 : 200).render('bookings/checkout', {
    title: 'Thông tin đặt vé',
    booking,
    expiresAt: booking.hold_expires_at.toISOString(),
    seats: seats.map((seat, index) => ({
      ...seat,
      passenger:
        typeof passengerNames[index] === 'string' ? passengerNames[index] : seat.passenger_name,
    })),
    pickupStops: stops
      .filter((stop) => stop.stop_type !== 'dropoff')
      .map((stop) => ({
        ...stop,
        selected: pickupId === stop.id || (!values && booking.pickup_stop_id === stop.id),
      })),
    dropoffStops: stops
      .filter((stop) => stop.stop_type !== 'pickup')
      .map((stop) => ({
        ...stop,
        selected: dropoffId === stop.id || (!values && booking.dropoff_stop_id === stop.id),
      })),
    contactName: values?.contactName ?? booking.contact_name ?? req.session.user?.fullName,
    contactEmail: values?.contactEmail ?? booking.contact_email ?? req.session.user?.email,
    contactPhone: values?.contactPhone ?? booking.contact_phone,
    error,
  });
}

router.get('/bookings/:code/checkout', (req, res) => renderCheckout(req, res));

router.post('/bookings/:code/checkout', async (req, res) => {
  try {
    await bookingService.saveCheckout(req.params.code, req.session.user.id, req.body);
    return res.redirect(303, paymentPath(req.params.code));
  } catch (error) {
    if (error.status === 422) return renderCheckout(req, res, req.body, error.message);
    throw error;
  }
});

router.get('/payment/:code', async (req, res) => {
  const { booking, seats, canContinue } = await bookingService.getBooking(
    req.params.code,
    req.session.user.id,
  );
  if (!canContinue) return res.redirect(303, bookingPath(booking.code));
  if (!booking.contact_email) return res.redirect(303, checkoutPath(booking.code));
  return res.render('bookings/payment', {
    title: 'Thanh toán giả lập',
    booking,
    seats,
    expiresAt: booking.hold_expires_at.toISOString(),
  });
});

router.post('/payment/:code', async (req, res) => {
  const paid = await bookingService.pay(req.params.code, req.session.user.id, req.body?.outcome);
  if (paid) return res.redirect(303, bookingPath(req.params.code));
  req.flash(
    'warning',
    'Thanh toán giả lập thất bại. Bạn có thể thử lại trước khi hết hạn giữ ghế.',
  );
  return res.redirect(303, paymentPath(req.params.code));
});

router.get('/bookings/:code', async (req, res) => {
  const bundle = await bookingService.getBooking(req.params.code, req.session.user.id);
  if (bundle.booking.status === 'paid' && bundle.seats.some((seat) => !seat.ticket_token)) {
    bundle.seats = await tickets.issueForBooking(bundle.booking);
  }
  res.render('bookings/detail', {
    ...bundle,
    title: 'Chi tiết đặt vé',
    statusLabel: statusLabels[bundle.booking.status],
    expiresAt: bundle.booking.hold_expires_at.toISOString(),
  });
});

router.get('/bookings/:code/tickets/:seatId', async (req, res) => {
  const { booking, seats } = await bookingService.getBooking(req.params.code, req.session.user.id);
  if (booking.status !== 'paid') throw createError(404, 'Không tìm thấy vé có hiệu lực.');
  const seat = seats.find(({ id }) => String(id) === req.params.seatId);
  if (!seat) throw createError(404, 'Không tìm thấy hành khách trong đơn.');
  const issued = seat.ticket_token
    ? seat
    : (await tickets.issueForBooking(booking)).find(({ id }) => id === seat.id);
  res.type('png').send(await tickets.qrImage(issued.ticket_token));
});

router.post('/bookings/:code/cancel', async (req, res) => {
  await bookingService.cancel(req.params.code, req.session.user.id);
  res.redirect(303, bookingPath(req.params.code));
});

router.get('/lookup', (_req, res) => {
  res.render('bookings/lookup', { title: 'Tra cứu vé' });
});

router.post('/lookup', async (req, res) => {
  try {
    const booking = await bookingService.lookup(
      req.body?.code,
      req.body?.email,
      req.session.user.id,
    );
    return res.redirect(303, bookingPath(booking.code));
  } catch (error) {
    if (![404, 422].includes(error.status)) throw error;
    return res.status(error.status).render('bookings/lookup', {
      title: 'Tra cứu vé',
      error: error.message,
    });
  }
});

module.exports = router;
