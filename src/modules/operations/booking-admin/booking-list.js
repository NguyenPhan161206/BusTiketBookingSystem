const createError = require('http-errors');
const db = require('../../../db/knex');
const { parsePageParams, paginate } = require('../../../utils/paginate');
const { parseDay } = require('../date-range');

const statuses = {
  pending: 'Chờ thanh toán',
  paid: 'Đã thanh toán',
  cancelled: 'Đã hủy',
  expired: 'Đã hết hạn',
};

async function listBookings(queryParams, userId) {
  const { page, perPage } = parsePageParams(queryParams, 20);
  const code = String(queryParams.code || '')
    .trim()
    .toUpperCase()
    .slice(0, 24);
  const status = Object.hasOwn(statuses, queryParams.status) ? queryParams.status : '';
  const tripId = String(queryParams.tripId || '');
  if (tripId && (!/^\d{1,10}$/.test(tripId) || Number(tripId) > 2147483647)) {
    throw createError(422, 'Mã chuyến không hợp lệ.');
  }
  const day = queryParams.day || '';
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
  if (userId) query.where('user_id', userId);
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
  return { bookings, pagination, filters: { code, status, tripId, day } };
}

module.exports = { listBookings, statuses };
