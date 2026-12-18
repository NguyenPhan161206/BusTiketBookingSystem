const db = require('../../../db/knex');
const { paginate } = require('../../../utils/paginate');
const { currentStatus } = require('../booking-availability');

async function list({ ownerId, code, status, tripId, day, page, perPage }) {
  const now = new Date();
  const query = db('bookings')
    .select(
      'code',
      'trip_id',
      'trip_name',
      'departure_time',
      'status',
      'hold_expires_at',
      'total_amount',
    )
    .orderBy('created_at', 'desc')
    .orderBy('id', 'desc');

  if (ownerId !== undefined) query.where('user_id', ownerId);
  if (code) query.where('code', 'like', code + '%');
  if (tripId) query.where('trip_id', tripId);
  if (day) {
    query
      .where('departure_time', '>=', day)
      .where('departure_time', '<', new Date(day.getTime() + 24 * 60 * 60 * 1000));
  }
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

  const { data, pagination } = await paginate(query, { page, perPage });
  return {
    bookings: data.map((booking) => ({ ...booking, status: currentStatus(booking, now) })),
    pagination,
  };
}

module.exports = { list };
