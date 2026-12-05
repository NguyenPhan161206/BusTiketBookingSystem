const db = require('../../db/knex');

function occupiedBookings(query, now) {
  return query.where((status) => {
    status.where('bookings.status', 'paid').orWhere((hold) => {
      hold.where('bookings.status', 'pending').where('bookings.hold_expires_at', '>', now);
    });
  });
}

function occupiedSeats(connection = db, now = connection.fn.now()) {
  return occupiedBookings(
    connection('booking_seats').join('bookings', 'booking_seats.booking_id', 'bookings.id'),
    now,
  );
}

function getOccupiedSeats(tripId, connection = db, now = connection.fn.now()) {
  return occupiedSeats(connection, now)
    .where('bookings.trip_id', tripId)
    .select('booking_seats.seat_code', 'bookings.status');
}

module.exports = { occupiedBookings, occupiedSeats, getOccupiedSeats };
