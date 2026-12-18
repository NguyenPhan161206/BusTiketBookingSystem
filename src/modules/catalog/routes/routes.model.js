const createError = require('http-errors');
const db = require('../../../db/knex');
const { paginate } = require('../../../utils/paginate');

const TABLE = 'routes';

module.exports = {
  /**
   * Lấy danh sách tuyến xe có join thông tin bến đi, bến đến, hỗ trợ tìm kiếm & lọc
   */
  async list({ page = 1, perPage = 10, q = '', originId = '', destinationId = '', status = '', sort = 'id' } = {}) {
    let query = db(TABLE)
      .join('stations as origin', 'routes.origin_station_id', 'origin.id')
      .join('stations as dest', 'routes.destination_station_id', 'dest.id')
      .select(
        'routes.*',
        'origin.name as origin_name',
        'origin.province as origin_province',
        'dest.name as destination_name',
        'dest.province as destination_province',
      );
    if (status) query.where('routes.status', status);
    if (sort === 'name') query.orderBy('routes.name');
    if (sort === 'price') query.orderBy('routes.base_price');
    query.orderBy('routes.id');

    if (q && q.trim()) {
      const keyword = `%${q.trim().toLowerCase()}%`;
      query = query.where((builder) => {
        builder
          .whereRaw('LOWER(routes.name) LIKE ?', [keyword])
          .orWhereRaw('LOWER(origin.name) LIKE ?', [keyword])
          .orWhereRaw('LOWER(dest.name) LIKE ?', [keyword])
          .orWhereRaw('LOWER(origin.province) LIKE ?', [keyword])
          .orWhereRaw('LOWER(dest.province) LIKE ?', [keyword]);
      });
    }

    if (originId) {
      query = query.where('routes.origin_station_id', Number(originId));
    }

    if (destinationId) {
      query = query.where('routes.destination_station_id', Number(destinationId));
    }

    return paginate(query, { page, perPage });
  },

  /**
   * Lấy chi tiết tuyến xe theo ID
   */
  findById(id) {
    return db(TABLE)
      .join('stations as origin', 'routes.origin_station_id', 'origin.id')
      .join('stations as dest', 'routes.destination_station_id', 'dest.id')
      .where('routes.id', id)
      .select(
        'routes.*',
        'origin.name as origin_name',
        'origin.province as origin_province',
        'dest.name as destination_name',
        'dest.province as destination_province',
      )
      .first();
  },

  /**
   * Kiểm tra xem tuyến đã tồn tại giữa 2 bến xe chưa
   */
  findByEndpoints(originId, destId, connection = db) {
    return connection(TABLE)
      .where({
        origin_station_id: Number(originId),
        destination_station_id: Number(destId),
      })
      .first();
  },

  /**
   * Thêm tuyến xe mới
   */
  async create(data, connection = db) {
    const [route] = await connection(TABLE)
      .insert({
        name: data.name.trim(),
        origin_station_id: Number(data.origin_station_id),
        destination_station_id: Number(data.destination_station_id),
        distance_km: Number(data.distance_km) || 0,
        duration_minutes: Number(data.duration_minutes) || 0,
        base_price: Number(data.base_price) || 0,
        status: data.status || 'active',
        created_at: new Date(),
        updated_at: new Date(),
      })
      .returning('*');
    return route;
  },

  /**
   * Cập nhật tuyến xe
   */
  async update(id, data, connection = db) {
    const [updated] = await connection(TABLE)
      .where({ id })
      .update({
        name: data.name.trim(),
        origin_station_id: Number(data.origin_station_id),
        destination_station_id: Number(data.destination_station_id),
        distance_km: Number(data.distance_km) || 0,
        duration_minutes: Number(data.duration_minutes) || 0,
        base_price: Number(data.base_price) || 0,
        status: data.status || 'active',
        updated_at: new Date(),
      })
      .returning('*');
    return updated;
  },

  /**
   * Xóa tuyến xe
   */
  delete(id) {
    return db.transaction(async (trx) => {
      const route = await trx(TABLE).where({ id }).forUpdate().first('id');
      if (!route) return 0;
      const trip = await trx('trips').where({ route_id: id }).first('id');
      if (trip) throw createError(409, 'Tuyến đã có chuyến xe và cần được giữ lại.');
      return trx(TABLE).where({ id }).del();
    });
  },

  /**
   * Lấy danh sách tất cả tuyến xe đang hoạt động (dùng cho API)
   */
  getAllActive() {
    return db(TABLE)
      .join('stations as origin', 'routes.origin_station_id', 'origin.id')
      .join('stations as dest', 'routes.destination_station_id', 'dest.id')
      .where('routes.status', 'active')
      .select(
        'routes.id',
        'routes.name',
        'routes.origin_station_id',
        'origin.name as origin_station_name',
        'origin.province as origin_province',
        'routes.destination_station_id',
        'dest.name as destination_station_name',
        'dest.province as destination_province',
        'routes.distance_km',
        'routes.duration_minutes',
        'routes.base_price',
      )
      .orderBy('routes.name', 'asc');
  },
};
