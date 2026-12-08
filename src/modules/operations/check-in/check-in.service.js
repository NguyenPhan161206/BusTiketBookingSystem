const createError = require('http-errors');
const db = require('../../../db/knex');
const Trip = require('../../trips/trips/trips.model');
const {
  buildSeatDeckViewModel,
  parseJsonArray,
  TRIP_STATUS_META,
} = require('../../trips/utils/trip-formatters');
const { occupiedSeats } = require('../../bookings/booking-availability');

const operating = (trip) => ['active', 'departed'].includes(trip.status);
const staffAccount = (connection) =>
  connection('users').where({ role: 'staff', is_active: true }).whereNotNull('email_verified_at');
const assignment = (connection, tripId, userId) =>
  connection('trip_staff').where({ trip_id: tripId, user_id: userId });

function parseId(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) {
    throw createError(404, 'Không tìm thấy thông tin yêu cầu.');
  }
  return id;
}

async function lockTrip(connection, id) {
  const trip = await connection('trips').where({ id }).forUpdate().first();
  if (!trip) throw createError(404, 'Không tìm thấy chuyến xe.');
  return trip;
}

async function assignedTrip(id, userId, connection = db) {
  if (!(await assignment(connection, id, userId).first())) {
    throw createError(404, 'Không tìm thấy chuyến được phân công.');
  }
  const trip = await Trip.findById(id, connection);
  if (!trip) throw createError(404, 'Không tìm thấy chuyến được phân công.');
  return {
    ...trip,
    canOperate: operating(trip),
    statusLabel: TRIP_STATUS_META[trip.status]?.label,
  };
}

async function listTrips(userId) {
  return db('trip_staff')
    .join('trips', 'trips.id', 'trip_staff.trip_id')
    .join('routes', 'routes.id', 'trips.route_id')
    .where('trip_staff.user_id', userId)
    .select('trips.id', 'trips.departure_time', 'trips.status', 'routes.name as route_name')
    .orderBy('trips.departure_time', 'desc')
    .then((trips) =>
      trips.map((trip) => ({ ...trip, statusLabel: TRIP_STATUS_META[trip.status]?.label })),
    );
}

async function listStaff(tripId) {
  const assigned = await db('trip_staff')
    .join('users', 'users.id', 'trip_staff.user_id')
    .where('trip_staff.trip_id', tripId)
    .select('users.id', 'users.full_name', 'users.email')
    .orderBy('users.full_name');
  const available = await staffAccount(db)
    .whereNotIn(
      'id',
      assigned.map((user) => user.id),
    )
    .select('id', 'full_name', 'email')
    .orderBy('full_name');
  return { assigned, available };
}

async function assignStaff(tripId, rawUserId, remove) {
  const userId = parseId(rawUserId);
  return db.transaction(async (trx) => {
    await lockTrip(trx, tripId);
    if (remove) return assignment(trx, tripId, userId).del();

    const user = await staffAccount(trx).where({ id: userId }).forShare().first('id');
    if (!user) throw createError(422, 'Chỉ có thể phân công tài khoản nhân viên đang hoạt động.');
    await trx('trip_staff')
      .insert({ trip_id: tripId, user_id: userId })
      .onConflict(['trip_id', 'user_id'])
      .ignore();
  });
}

function tripPassengers(connection, tripId) {
  return connection('booking_seats')
    .join('bookings', 'bookings.id', 'booking_seats.booking_id')
    .leftJoin('users as operator', 'operator.id', 'booking_seats.checked_in_by')
    .where('bookings.trip_id', tripId)
    .select(
      'booking_seats.id',
      'booking_seats.seat_code',
      'booking_seats.passenger_name',
      'booking_seats.checked_in_at',
      'operator.full_name as checked_in_name',
      'bookings.status',
      'bookings.code',
      'bookings.pickup_name',
      'bookings.pickup_stop_id',
    );
}

async function tripOverview(trip) {
  const passengers = await tripPassengers(db, trip.id)
    .leftJoin('trip_stops', 'trip_stops.id', 'bookings.pickup_stop_id')
    .where('bookings.status', 'paid')
    .orderBy(['trip_stops.stop_order', 'bookings.pickup_name', 'booking_seats.seat_code']);
  const occupied = await occupiedSeats()
    .where('bookings.trip_id', trip.id)
    .select('booking_seats.seat_code', 'bookings.status');
  const byCode = new Map(occupied.map((seat) => [seat.seat_code, seat.status]));
  const decks = buildSeatDeckViewModel(trip.layout_data, [...byCode.keys()]);
  for (const deck of decks) {
    for (const seat of deck.seats) {
      const status = byCode.get(seat.code);
      seat.state = status || (seat.isAvailable ? 'available' : 'unavailable');
      seat.label = {
        paid: 'Đã đặt',
        pending: 'Đang giữ',
        available: 'Trống',
        unavailable: 'Không mở bán',
      }[seat.state];
    }
  }
  const groups = new Map();
  for (const passenger of passengers) {
    const key = passenger.pickup_stop_id ?? passenger.pickup_name;
    if (!groups.has(key)) {
      groups.set(key, { name: passenger.pickup_name || 'Chưa có điểm đón', passengers: [] });
    }
    groups.get(key).passengers.push(passenger);
  }
  return {
    groups: [...groups.values()],
    decks,
    total: passengers.length,
    checkedIn: passengers.filter((seat) => seat.checked_in_at).length,
  };
}

async function bookingDetail(trip, rawCode) {
  const code = typeof rawCode === 'string' ? rawCode.trim().toUpperCase() : '';
  if (!/^[A-F0-9]{24}$/.test(code)) throw createError(422, 'Mã đặt chỗ cần có 24 ký tự hợp lệ.');
  const booking = await db('bookings')
    .where({ trip_id: trip.id, code })
    .first('code', 'status', 'hold_expires_at', 'pickup_name', 'dropoff_name');
  if (!booking) throw createError(404, 'Không tìm thấy vé trên chuyến này.');
  if (booking.status === 'pending' && booking.hold_expires_at <= new Date())
    booking.status = 'expired';
  const seats = await tripPassengers(db, trip.id)
    .where('bookings.code', code)
    .orderBy('booking_seats.id');
  const canOperate = trip.canOperate && booking.status === 'paid';
  const targets = canOperate ? await seatTargets(db, trip) : [];
  const passengers = seats.map((seat) => ({
    ...seat,
    moveTargets: targets.some(({ code }) => code === seat.seat_code)
      ? targets.filter(({ code }) => code !== seat.seat_code)
      : [],
  }));
  return { booking, passengers, canOperate };
}

async function seatTargets(connection, trip) {
  const occupied = await occupiedSeats(connection)
    .where('bookings.trip_id', trip.id)
    .select(
      'booking_seats.seat_code',
      'booking_seats.id',
      'booking_seats.passenger_name',
      'bookings.status',
    );
  const byCode = new Map(occupied.map((seat) => [seat.seat_code, seat]));
  return parseJsonArray(trip.layout_data)
    .filter((seat) => seat.isActive !== false && byCode.get(seat.code)?.status !== 'pending')
    .map((seat) => ({ code: seat.code, passenger: byCode.get(seat.code) }));
}

async function withStaffTrip(tripId, userId, action) {
  return db.transaction(async (trx) => {
    await lockTrip(trx, tripId);
    // Assignment changes and customer seat operations serialize on the same trip row.
    const trip = await assignedTrip(tripId, userId, trx);
    if (!(await staffAccount(trx).where({ id: userId }).forShare().first('id'))) {
      throw createError(403, 'Tài khoản không có quyền soát vé.');
    }
    if (!trip.canOperate) throw createError(409, 'Chuyến hiện chỉ cho xem.');
    return action(trx, trip);
  });
}

async function paidPassenger(connection, tripId, rawSeatId) {
  const passenger = await tripPassengers(connection, tripId)
    .where('booking_seats.id', parseId(rawSeatId))
    .first();
  if (!passenger) throw createError(404, 'Không tìm thấy ghế trong chuyến này.');
  if (passenger.status !== 'paid')
    throw createError(409, 'Chỉ có thể thao tác trên vé đã thanh toán.');
  return passenger;
}

async function checkIn(tripId, userId, seatId, sourceCode) {
  return withStaffTrip(tripId, userId, async (trx) => {
    const passenger = await paidPassenger(trx, tripId, seatId);
    if (passenger.checked_in_at) return { code: passenger.code, alreadyCheckedIn: true };
    if (passenger.seat_code !== sourceCode) {
      throw createError(409, 'Ghế của hành khách đã thay đổi. Hãy tải lại thông tin vé.');
    }
    await trx('booking_seats').where({ id: passenger.id }).update({
      checked_in_at: trx.fn.now(),
      checked_in_by: userId,
    });
    return { code: passenger.code, alreadyCheckedIn: false };
  });
}

async function seatChange(connection, trip, seatId, fields) {
  const source = await paidPassenger(connection, trip.id, seatId);
  const targetCode = fields.targetCode;
  if (typeof targetCode !== 'string' || !targetCode || targetCode === source.seat_code) {
    throw createError(422, 'Chọn ghế khác với ghế hiện tại.');
  }
  const targets = await seatTargets(connection, trip);
  const target = targets.find((seat) => seat.code === targetCode);
  if (
    source.seat_code !== fields.sourceCode ||
    !target ||
    !targets.some((seat) => seat.code === source.seat_code)
  ) {
    throw createError(409, 'Vé hoặc tình trạng ghế đã thay đổi. Hãy tải lại thông tin chuyến.');
  }
  return { source, target };
}

async function previewMove(trip, seatId, fields) {
  if (!trip.canOperate) throw createError(409, 'Chuyến hiện chỉ cho xem.');
  return seatChange(db, trip, seatId, fields);
}

async function moveSeat(tripId, userId, seatId, fields) {
  return withStaffTrip(tripId, userId, async (trx, trip) => {
    const { source, target } = await seatChange(trx, trip, seatId, fields);
    if (String(target.passenger?.id ?? '') !== fields.targetSeatId) {
      throw createError(409, 'Ghế đích đã thay đổi. Hãy tải lại thông tin chuyến.');
    }

    const changes = [{ id: source.id, from: source.seat_code, to: target.code }];
    if (target.passenger) {
      await trx.raw('SET CONSTRAINTS booking_seats_booking_id_seat_code_unique DEFERRED');
      changes.push({ id: target.passenger.id, from: target.code, to: source.seat_code });
    }
    for (const change of changes) {
      await trx('booking_seats').where({ id: change.id }).update({ seat_code: change.to });
    }
    await trx('booking_seat_changes').insert(
      changes.map((change) => ({
        booking_seat_id: change.id,
        changed_by: userId,
        from_code: change.from,
        to_code: change.to,
      })),
    );
    return source.code;
  });
}

module.exports = {
  parseId,
  listTrips,
  assignedTrip,
  listStaff,
  assignStaff,
  tripOverview,
  bookingDetail,
  checkIn,
  previewMove,
  moveSeat,
};
