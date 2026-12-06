const db = require('../../../db/knex');

const TABLE = 'trip_stops';

module.exports = {
  /**
   * Lấy toàn bộ điểm đón/trả của một chuyến xe (kèm thông tin bến & địa chỉ).
   */
  getByTripId(tripId, trx = db) {
    return trx(TABLE)
      .join('station_points', 'trip_stops.station_point_id', 'station_points.id')
      .join('stations', 'station_points.station_id', 'stations.id')
      .where('trip_stops.trip_id', Number(tripId))
      .select(
        'trip_stops.*',
        'station_points.name as point_name',
        'station_points.address as point_address',
        'station_points.point_type',
        'station_points.station_id',
        'stations.name as station_name',
        'stations.province as station_province',
      )
      .orderBy('trip_stops.stop_order', 'asc')
      .orderBy('trip_stops.scheduled_time', 'asc')
      .orderBy('trip_stops.id', 'asc');
  },

  /**
   * Lấy chi tiết 1 điểm dừng theo ID.
   */
  findById(id, trx = db) {
    return trx(TABLE)
      .where({ id: Number(id) })
      .first();
  },

  /**
   * Kiểm tra điểm đón/trả đã tồn tại trên chuyến theo cùng loại dừng hay chưa.
   */
  findDuplicate(tripId, stationPointId, stopType, trx = db) {
    return trx(TABLE)
      .where({
        trip_id: Number(tripId),
        station_point_id: Number(stationPointId),
        stop_type: stopType,
      })
      .first();
  },

  /**
   * Đếm số lượng điểm đón và điểm trả của chuyến (dùng kiểm tra trước khi mở bán).
   */
  async countByType(tripId, trx = db) {
    const rows = await trx(TABLE)
      .where({ trip_id: Number(tripId) })
      .select('stop_type');
    let pickupCount = 0;
    let dropoffCount = 0;

    rows.forEach((r) => {
      if (r.stop_type === 'pickup' || r.stop_type === 'both') pickupCount += 1;
      if (r.stop_type === 'dropoff' || r.stop_type === 'both') dropoffCount += 1;
    });

    return { pickupCount, dropoffCount, total: rows.length };
  },

  /**
   * Thêm 1 điểm dừng cho chuyến.
   */
  async create(data, trx = db) {
    const [stop] = await trx(TABLE)
      .insert({
        trip_id: Number(data.trip_id),
        station_point_id: Number(data.station_point_id),
        stop_type: data.stop_type || 'pickup',
        stop_order: Number(data.stop_order) || 1,
        scheduled_time: data.scheduled_time || null,
        note: data.note ? data.note.trim() : null,
        created_at: new Date(),
        updated_at: new Date(),
      })
      .returning('*');
    return stop;
  },

  /**
   * Thêm nhiều điểm dừng cùng lúc.
   */
  async createMany(items, trx = db) {
    if (!items.length) return [];
    const now = new Date();
    const rows = items.map((item) => ({
      trip_id: Number(item.trip_id),
      station_point_id: Number(item.station_point_id),
      stop_type: item.stop_type || 'pickup',
      stop_order: Number(item.stop_order) || 1,
      scheduled_time: item.scheduled_time || null,
      note: item.note ? item.note.trim() : null,
      created_at: now,
      updated_at: now,
    }));
    return trx(TABLE).insert(rows).returning('*');
  },

  /**
   * Xóa 1 điểm dừng theo ID.
   */
  delete(id, trx = db) {
    return trx(TABLE)
      .where({ id: Number(id) })
      .del();
  },

  /**
   * Xóa toàn bộ điểm dừng của chuyến.
   */
  deleteByTripId(tripId, trx = db) {
    return trx(TABLE)
      .where({ trip_id: Number(tripId) })
      .del();
  },
};
