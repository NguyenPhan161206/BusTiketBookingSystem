const { createHash, randomBytes } = require('node:crypto');
const createError = require('http-errors');
const db = require('../../db/knex');
const Trip = require('../trips/trips/trips.model');
const TripStop = require('../trips/trips/trip-stops.model');
const { buildSeatDeckViewModel, parseJsonArray } = require('../trips/utils/trip-formatters');
const { getOccupiedSeats, occupiedBookings } = require('./booking-availability');

const HOLD_MS = 10 * 60 * 1000;
const CANCELLATION_MS = 24 * 60 * 60 * 1000;
const MAX_SEATS = 8;

const hashSession = (id) => createHash('sha256').update(id).digest('hex');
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

function hasAccess(booking, access) {
  if (booking.user_id) return booking.user_id === access.user?.id;
  return (
    booking.guest_session_hash === hashSession(access.sessionId) ||
    (access.codes || []).includes(booking.code)
  );
}

function assertAccess(booking, access) {
  if (!booking || !hasAccess(booking, access)) {
    throw createError(404, 'Không tìm thấy đơn đặt vé.');
  }
}

const currentStatus = (booking, now) =>
  booking.status === 'pending' && booking.hold_expires_at <= now ? 'expired' : booking.status;

function canCancel(booking, trip, now) {
  if (trip.status !== 'active' || trip.departure_time <= now) return false;
  if (currentStatus(booking, now) === 'pending') return true;
  return booking.status === 'paid' && trip.departure_time - now >= CANCELLATION_MS;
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

async function holdSeats(rawTripId, rawSeats, access) {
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
        user_id: access.user?.id ?? null,
        guest_session_hash: access.user ? null : hashSession(access.sessionId),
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

async function getBooking(rawCode, access) {
  const code = codeFor(rawCode);
  const booking = await db('bookings').where({ code }).first();
  assertAccess(booking, access);
  const now = new Date();
  if (currentStatus(booking, now) === 'expired' && booking.status === 'pending') {
    await expireHolds(db, now, { code });
    booking.status = (await db('bookings').where({ code }).select('status').first()).status;
  }
  const trip = await db('trips').where({ id: booking.trip_id }).first();
  const [seats, payment] = await Promise.all([
    seatsForBooking(db, booking.id),
    db('booking_payments').where({ booking_id: booking.id, kind: 'refund' }).first(),
  ]);
  return {
    booking,
    seats,
    trip,
    refund: payment,
    canCancel: canCancel(booking, trip, now),
    canContinue:
      booking.status === 'pending' && trip.status === 'active' && trip.departure_time > now,
  };
}

async function getCheckout(rawCode, access) {
  const bundle = await getBooking(rawCode, access);
  const stops = bundle.canContinue ? await TripStop.getByTripId(bundle.trip.id) : [];
  return { ...bundle, stops };
}

async function withBookingLock(rawCode, access, action) {
  const code = codeFor(rawCode);
  const existing = await db('bookings').where({ code }).first();
  assertAccess(existing, access);
  return db.transaction(async (trx) => {
    const trip = await lockTrip(trx, existing.trip_id);
    const booking = await trx('bookings').where({ code }).forUpdate().first();
    assertAccess(booking, access);
    return action(trx, booking, trip, new Date());
  });
}

async function saveCheckout(rawCode, access, body = {}) {
  return withBookingLock(rawCode, access, async (trx, booking, trip, now) => {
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
    await trx('bookings').where({ id: booking.id }).update({
      contact_name: name,
      contact_email: email,
      contact_phone: phone,
      pickup_stop_id: pickup.id,
      dropoff_stop_id: dropoff.id,
      pickup_name: pickup.point_name,
      dropoff_name: dropoff.point_name,
      updated_at: now,
    });
  });
}

async function pay(rawCode, access, outcome) {
  if (!['success', 'failure'].includes(outcome)) {
    throw createError(422, 'Kết quả thanh toán giả lập không hợp lệ.');
  }

  return withBookingLock(rawCode, access, async (trx, booking, trip, now) => {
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
    return true;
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

async function cancel(rawCode, access) {
  return withBookingLock(rawCode, access, async (trx, booking, trip, now) => {
    if (booking.status === 'cancelled') return;
    if (!canCancel(booking, trip, now)) {
      throw createError(
        409,
        'Đơn đã hết hạn, chuyến đã khởi hành hoặc còn dưới 24 giờ trước giờ khởi hành.',
      );
    }
    await recordCancellation(trx, booking, now);
  });
}

async function cancelForTrip(trx, tripId) {
  const now = new Date();
  await expireHolds(trx, now, { tripId });
  const bookings = await occupiedBookings(trx('bookings').where({ trip_id: tripId }), now);
  for (const booking of bookings) await recordCancellation(trx, booking, now);
}

async function lookup(rawCode, rawEmail, access) {
  const code = codeFor(rawCode);
  const email = emailFor(rawEmail);
  if (!/^[A-F0-9]{24}$/.test(code) || !validEmail(email)) {
    throw createError(422, 'Vui lòng nhập mã đặt chỗ và email hợp lệ.');
  }
  const booking = await db('bookings').where({ code, contact_email: email }).first();
  if (!booking || (booking.user_id && !hasAccess(booking, access))) {
    throw createError(
      404,
      'Không tìm thấy vé. Kiểm tra mã và email hoặc đăng nhập tài khoản đã đặt vé.',
    );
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
  cancel,
  cancelForTrip,
  lookup,
  expireForUser,
};
