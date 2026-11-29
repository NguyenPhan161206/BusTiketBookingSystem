const db = require('../../../db/knex');
const { paginate } = require('../../../utils/paginate');

const TABLE = 'station_points';

module.exports = {
  /**
   * Lấy danh sách điểm đón/trả có join thông tin bến xe, hỗ trợ tìm kiếm & lọc
   */
  async list({ page = 1, perPage = 10, q = '', stationId = '', pointType = '' } = {}) {
    let query = db(TABLE)
      .join('stations', 'station_points.station_id', 'stations.id')
      .select(
        'station_points.*',
        'stations.name as station_name',
        'stations.province as station_province',
      )
      .orderBy('station_points.id', 'asc');

    if (q && q.trim()) {
      const keyword = `%${q.trim().toLowerCase()}%`;
      query = query.where((builder) => {
        builder
          .whereRaw('LOWER(station_points.name) LIKE ?', [keyword])
          .orWhereRaw('LOWER(station_points.address) LIKE ?', [keyword])
          .orWhereRaw('LOWER(stations.name) LIKE ?', [keyword]);
      });
    }

    if (stationId) {
      query = query.where('station_points.station_id', Number(stationId));
    }

    if (pointType) {
      query = query.where('station_points.point_type', pointType);
    }

    return paginate(query, { page, perPage });
  },

  /**
   * Lấy chi tiết điểm đón/trả
   */
  findById(id) {
    return db(TABLE)
      .join('stations', 'station_points.station_id', 'stations.id')
      .where('station_points.id', id)
      .select(
        'station_points.*',
        'stations.name as station_name',
        'stations.province as station_province',
      )
      .first();
  },

  /**
   * Thêm điểm đón/trả mới
   */
  async create(data) {
    const [point] = await db(TABLE)
      .insert({
        station_id: Number(data.station_id),
        name: data.name.trim(),
        address: data.address.trim(),
        point_type: data.point_type || 'both',
        status: data.status || 'active',
        created_at: new Date(),
        updated_at: new Date(),
      })
      .returning('*');
    return point;
  },

  /**
   * Cập nhật điểm đón/trả
   */
  async update(id, data) {
    const [updated] = await db(TABLE)
      .where({ id })
      .update({
        station_id: Number(data.station_id),
        name: data.name.trim(),
        address: data.address.trim(),
        point_type: data.point_type || 'both',
        status: data.status || 'active',
        updated_at: new Date(),
      })
      .returning('*');
    return updated;
  },

  /**
   * Xóa điểm đón/trả
   */
  delete(id) {
    return db(TABLE).where({ id }).del();
  },

  /**
   * Lấy danh sách điểm đón/trả theo bến xe (dùng cho API chọn điểm đón/trả của TV4)
   */
  getByStationId(stationId) {
    return db(TABLE)
      .where({ station_id: Number(stationId), status: 'active' })
      .orderBy('name', 'asc');
  },
};
