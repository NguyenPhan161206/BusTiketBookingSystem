const noticeHours = 24;

function canCancel(booking, trip, now) {
  if (trip?.status !== 'active' || trip.departure_time <= now) return false;
  if (booking.status === 'pending') return booking.hold_expires_at > now;
  return booking.status === 'paid' && trip.departure_time - now >= noticeHours * 60 * 60 * 1000;
}

module.exports = { canCancel, noticeHours };
