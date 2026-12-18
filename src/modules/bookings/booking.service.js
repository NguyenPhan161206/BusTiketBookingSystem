const { randomBytes } = require('node:crypto');
const createError = require('http-errors');
const db = require('../../db/knex');
const Trip = require('../trips/trips/trips.model');
const TripStop = require('../trips/trips/trip-stops.model');
const { buildSeatDeckViewModel, parseJsonArray } = require('../trips/utils/trip-formatters');
const { currentStatus, getOccupiedSeats, occupiedBookings } = require('./booking-availability');
const { onPaid } = require('../operations/e-tickets/tickets.service');
const { canCancel, noticeHours } = require('./cancellation-policy');

const HOLD_MS = 10 * 60 * 1000;
const MAX_SEATS = 8;

const clean = (value) => (typeof value === 'string' ? value.trim() : '');
const codeFor = (value) => clean(value).toUpperCase();
const emailFor = (value) => clean(value).toLowerCase();
const validEmail = (value) => value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const selectable = (trip, now) =>
  trip.status === 'active' && trip.route_status === 'active' && trip.departure_time > now;

function tripIdFor(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) {
    throw createError(404, 'Không tìm thấy chuyến xe.');
  }
  return id;
}

function assertBookable(trip, now) {
  if (!trip || trip.status === 'draft') throw createError(404, 'Không tìm thấy chuyến xe.');
  if (!selectable(trip, now) || !trip.bus_id) {
    throw createError(409, 'Chuyến xe hiện không nhận đặt vé.');
  }
}

function hasAccess(booking, userId) {
  return Boolean(userId) && booking?.user_id === userId;
}

function assertAccess(booking, userId) {
  if (!hasAccess(booking, userId)) {
    throw createError(404, 'Không tìm thấy đơn đặt vé.');
  }
}

function seatsForBooking(connection, bookingId) {
  return connection('booking_seats').where({ booking_id: bookingId }).orderBy('id');
}

async function lockTrip(connection, id) {
  return connection('trips').where({ id }).forUpdate().first();
}

async function getSeatMap(rawTripId) {
  const trip = await Trip.findById(tripIdFor(rawTripId));
  assertBookable(trip, new Date());
  const occupied = await getOccupiedSeats(trip.id);
  const byCode = new Map(occupied.map((seat) => [seat.seat_code, seat.status]));
  const decks = buildSeatDeckViewModel(trip.layout_data, [...byCode.keys()]);
  for (const deck of decks) {
    for (const seat of deck.seats) {
      seat.state = byCode.get(seat.code) || (seat.isAvailable ? 'available' : 'unavailable');
    }
  }
  return { trip, decks };
}

async function holdSeats(rawTripId, rawSeats, userId) {
  if (!userId) throw createError(401, 'Vui lòng đăng nhập để tiếp tục.');
  const tripId = tripIdFor(rawTripId);
  const seatCodes = (Array.isArray(rawSeats) ? rawSeats : [rawSeats]).map(clean);
  if (
    !seatCodes.length ||
    seatCodes.length > MAX_SEATS ||
    seatCodes.some((code) => !code || code.length > 50) ||
    new Set(seatCodes).size !== seatCodes.length
  ) {
    throw createError(422, 'Vui lòng chọn từ 1 đến 8 ghế khác nhau.');
  }

  return db.transaction(async (trx) => {
    // Every operation that changes seat occupancy takes the trip lock first.
    const lockedTrip = await lockTrip(trx, tripId);
    const now = new Date();
    const trip = lockedTrip && (await Trip.findById(tripId, trx));
    assertBookable(trip, now);

    const layout = parseJsonArray(trip.layout_data);
    const activeCodes = new Set(
      layout.filter((seat) => seat.isActive !== false).map((s) => s.code),
    );
    if (!seatCodes.every((code) => activeCodes.has(code))) {
      throw createError(422, 'Một hoặc nhiều ghế không có trên chuyến xe này.');
    }

    const stops = await TripStop.getByTripId(tripId, trx);
    if (!stops.some((pickup) => stops.some((dropoff) => isValidPair(pickup, dropoff)))) {
      throw createError(409, 'Chuyến xe chưa có cặp điểm đón và trả hợp lệ.');
    }

    await expireHolds(trx, now, { tripId });
    const occupied = await getOccupiedSeats(tripId, trx, now);
    if (occupied.some((seat) => seatCodes.includes(seat.seat_code))) {
      throw createError(409, 'Ghế vừa được giữ hoặc đặt. Vui lòng chọn ghế khác.');
    }

    const [booking] = await trx('bookings')
      .insert({
        code: randomBytes(12).toString('hex').toUpperCase(),
        trip_id: trip.id,
        user_id: userId,
        status: 'pending',
        hold_expires_at: new Date(Math.min(now.getTime() + HOLD_MS, trip.departure_time.getTime())),
        trip_name: trip.route_name,
        departure_time: trip.departure_time,
        total_amount: trip.price * seatCodes.length,
      })
      .returning('*');
    await trx('booking_seats').insert(
      seatCodes.map((seatCode) => ({
        booking_id: booking.id,
        seat_code: seatCode,
        unit_price: trip.price,
      })),
    );
    return booking;
  });
}

function expireHolds(connection, now, { tripId, code, userId }) {
  const expired = connection('bookings')
    .where('status', 'pending')
    .where('hold_expires_at', '<=', now);
  if (tripId) expired.where('trip_id', tripId);
  if (code) expired.where('code', code);
  if (userId) expired.where('user_id', userId);
  return expired.update({ status: 'expired', updated_at: now });
}

function expireForUser(userId) {
  return expireHolds(db, new Date(), { userId });
}

function isValidPair(pickup, dropoff) {
  return (
    pickup &&
    dropoff &&
    ['pickup', 'both'].includes(pickup.stop_type) &&
    ['dropoff', 'both'].includes(dropoff.stop_type) &&
    pickup.stop_order < dropoff.stop_order
  );
}

async function getBooking(rawCode, userId, { admin = false } = {}) {
  const code = codeFor(rawCode);
  const booking = await db('bookings').where({ code }).first();
  if (!admin || !booking) assertAccess(booking, userId);
  const now = new Date();
  if (currentStatus(booking, now) === 'expired' && booking.status === 'pending') {
    await expireHolds(db, now, { code });
    booking.status = (await db('bookings').where({ code }).select('status').first()).status;
  }
  const trip = await db('trips').where({ id: booking.trip_id }).first();
  const [seats, payments] = await Promise.all([
    seatsForBooking(db, booking.id),
    db('booking_payments').where({ booking_id: booking.id }).orderBy('id'),
  ]);
  return {
    booking,
    seats,
    trip,
    payments,
    refund: payments.find((payment) => payment.kind === 'refund'),
    canCancel: canCancel(booking, trip, now),
    canContinue:
      booking.status === 'pending' && trip.status === 'active' && trip.departure_time > now,
  };
}

async function getCheckout(rawCode, userId) {
  const bundle = await getBooking(rawCode, userId);
  const stops = bundle.canContinue ? await TripStop.getByTripId(bundle.trip.id) : [];
  return { ...bundle, stops };
}

async function withBookingLock(rawCode, userId, action, { admin = false } = {}) {
  const code = codeFor(rawCode);
  const existing = await db('bookings').where({ code }).first();
  if (!existing) throw createError(404, 'Không tìm thấy đơn đặt vé.');
  if (!admin) assertAccess(existing, userId);
  return db.transaction(async (trx) => {
    const trip = await lockTrip(trx, existing.trip_id);
    const booking = await trx('bookings').where({ code }).forUpdate().first();
    if (!booking) throw createError(404, 'Không tìm thấy vé.');
    if (!admin) assertAccess(booking, userId);
    return action(trx, booking, trip, new Date());
  });
}

async function updateCheckout(trx, booking, trip, now, body) {
  if (
    currentStatus(booking, now) !== 'pending' ||
    trip.status !== 'active' ||
    trip.departure_time <= now
  ) {
    throw createError(409, 'Đơn đã hết hạn hoặc chuyến xe không còn mở bán.');
  }

  const name = clean(body.contactName);
  const email = emailFor(body.contactEmail);
  const phone = clean(body.contactPhone);
  if (
    !name ||
    name.length > 120 ||
    !validEmail(email) ||
    !/^[+\d][\d .()-]{7,23}$/.test(phone) ||
    phone.replace(/\D/g, '').length < 8
  ) {
    throw createError(422, 'Vui lòng nhập họ tên, email và số điện thoại hợp lệ.');
  }

  const stops = await TripStop.getByTripId(trip.id, trx);
  const pickup = stops.find((stop) => stop.id === Number(body.pickupStopId));
  const dropoff = stops.find((stop) => stop.id === Number(body.dropoffStopId));
  if (!isValidPair(pickup, dropoff)) {
    throw createError(422, 'Vui lòng chọn điểm đón trước điểm trả trên cùng chuyến xe.');
  }

  const seats = await seatsForBooking(trx, booking.id);
  const names = (
    Array.isArray(body.passengerNames) ? body.passengerNames : [body.passengerNames]
  ).map(clean);
  if (
    names.length !== seats.length ||
    names.some((passenger) => !passenger || passenger.length > 120)
  ) {
    throw createError(422, 'Vui lòng nhập họ tên hành khách cho từng ghế đã giữ.');
  }

  for (const [index, seat] of seats.entries()) {
    await trx('booking_seats').where({ id: seat.id }).update({ passenger_name: names[index] });
  }
  const [updated] = await trx('bookings')
    .where({ id: booking.id })
    .update({
      contact_name: name,
      contact_email: email,
      contact_phone: phone,
      pickup_stop_id: pickup.id,
      dropoff_stop_id: dropoff.id,
      pickup_name: pickup.point_name,
      dropoff_name: dropoff.point_name,
      updated_at: now,
    })
    .returning('*');
  return updated;
}

async function saveCheckout(rawCode, userId, body = {}) {
  await withBookingLock(rawCode, userId, (trx, booking, trip, now) =>
    updateCheckout(trx, booking, trip, now, body),
  );
}

async function recordPayment(trx, booking, trip, now, outcome) {
  if (booking.status === 'paid') return true;
  if (
    currentStatus(booking, now) !== 'pending' ||
    trip.status !== 'active' ||
    trip.departure_time <= now
  ) {
    throw createError(409, 'Đơn đã hết hạn hoặc chuyến xe không còn mở bán.');
  }
  if (!booking.contact_email) throw createError(409, 'Vui lòng điền thông tin đặt vé trước.');
  const currentTrip = await Trip.findById(trip.id, trx);
  assertBookable(currentTrip, now);
  const stops = await TripStop.getByTripId(trip.id, trx);
  const pickup = stops.find((stop) => stop.id === booking.pickup_stop_id);
  const dropoff = stops.find((stop) => stop.id === booking.dropoff_stop_id);
  if (!isValidPair(pickup, dropoff)) {
    throw createError(409, 'Điểm đón hoặc trả đã thay đổi. Vui lòng sửa thông tin đặt vé.');
  }
  const activeCodes = new Set(
    parseJsonArray(currentTrip.layout_data)
      .filter((seat) => seat.isActive !== false)
      .map((seat) => seat.code),
  );
  const seats = await seatsForBooking(trx, booking.id);
  if (!seats.every((seat) => activeCodes.has(seat.seat_code))) {
    throw createError(409, 'Sơ đồ ghế đã thay đổi. Vui lòng hủy đơn và chọn lại ghế.');
  }
  if (outcome === 'failure') return false;

  await trx('booking_payments').insert({
    booking_id: booking.id,
    kind: 'charge',
    amount: booking.total_amount,
  });
  await trx('bookings').where({ id: booking.id }).update({ status: 'paid', updated_at: now });
  await onPaid(trx, booking.id);
  return true;
}

async function pay(rawCode, userId, outcome) {
  if (!['success', 'failure'].includes(outcome)) {
    throw createError(422, 'Kết quả thanh toán giả lập không hợp lệ.');
  }
  return withBookingLock(rawCode, userId, (trx, booking, trip, now) =>
    recordPayment(trx, booking, trip, now, outcome),
  );
}

async function checkoutAndPay(rawCode, userId, body) {
  await withBookingLock(rawCode, userId, async (trx, booking, trip, now) => {
    if (booking.status === 'paid') return;
    const updated = await updateCheckout(trx, booking, trip, now, body);
    await recordPayment(trx, updated, trip, now, 'success');
  });
}

async function recordCancellation(trx, booking, now) {
  if (booking.status === 'paid') {
    await trx('booking_payments').insert({
      booking_id: booking.id,
      kind: 'refund',
      amount: booking.total_amount,
    });
  }
  await trx('bookings').where({ id: booking.id }).update({
    status: 'cancelled',
    cancelled_at: now,
    updated_at: now,
  });
}

async function cancel(rawCode, userId, options) {
  return withBookingLock(
    rawCode,
    userId,
    async (trx, booking, trip, now) => {
      if (booking.status === 'cancelled') return;
      if (!canCancel(booking, trip, now)) {
        throw createError(
          409,
          `Đơn đã hết hạn, chuyến đã khởi hành hoặc còn dưới ${noticeHours} giờ trước giờ khởi hành.`,
        );
      }
      await recordCancellation(trx, booking, now);
    },
    options,
  );
}

async function cancelForTrip(trx, tripId) {
  const now = new Date();
  await expireHolds(trx, now, { tripId });
  const bookings = await occupiedBookings(trx('bookings').where({ trip_id: tripId }), now);
  for (const booking of bookings) await recordCancellation(trx, booking, now);
}

async function lookup(rawCode, rawEmail, userId) {
  const code = codeFor(rawCode);
  const email = emailFor(rawEmail);
  if (!/^[A-F0-9]{24}$/.test(code) || !validEmail(email)) {
    throw createError(422, 'Vui lòng nhập mã đặt chỗ và email hợp lệ.');
  }
  const booking = await db('bookings').where({ code, contact_email: email }).first();
  if (!hasAccess(booking, userId)) {
    throw createError(404, 'Không tìm thấy vé trong tài khoản của bạn. Kiểm tra mã và email.');
  }
  return booking;
}

module.exports = {
  getSeatMap,
  holdSeats,
  getBooking,
  getCheckout,
  saveCheckout,
  pay,
  checkoutAndPay,
  cancel,
  cancelForTrip,
  lookup,
  expireForUser,
};
