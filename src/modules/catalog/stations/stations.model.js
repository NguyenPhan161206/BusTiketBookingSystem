const db = require('../../../db/knex');
const { paginate } = require('../../../utils/paginate');

const TABLE = 'stations';

module.exports = {
  /**
   * Lấy danh sách bến xe có tìm kiếm, lọc theo tỉnh/thành và phân trang
   */
  async list({ page = 1, perPage = 10, q = '', province = '' } = {}) {
    let query = db(TABLE).orderBy('id', 'asc');

    if (q && q.trim()) {
      const keyword = `%${q.trim().toLowerCase()}%`;
      query = query.where((builder) => {
        builder
          .whereRaw('LOWER(name) LIKE ?', [keyword])
          .orWhereRaw('LOWER(code) LIKE ?', [keyword])
          .orWhereRaw('LOWER(address) LIKE ?', [keyword]);
      });
    }

    if (province && province.trim()) {
      query = query.where({ province: province.trim() });
    }

    return paginate(query, { page, perPage });
  },

  /**
   * Lấy bến xe theo ID
   */
  findById(id) {
    return db(TABLE).where({ id }).first();
  },

  /**
   * Tìm bến xe theo mã code (kiểm tra trùng lặp)
   */
  findByCode(code) {
    return db(TABLE).whereRaw('LOWER(code) = LOWER(?)', [code.trim()]).first();
  },

  /**
   * Thêm bến xe mới
   */
  async create(data) {
    const [station] = await db(TABLE)
      .insert({
        code: data.code.trim().toUpperCase(),
        name: data.name.trim(),
        province: data.province.trim(),
        address: data.address.trim(),
        phone: data.phone ? data.phone.trim() : null,
        status: data.status || 'active',
        created_at: new Date(),
        updated_at: new Date(),
      })
      .returning('*');
    return station;
  },

  /**
   * Cập nhật thông tin bến xe
   */
  async update(id, data) {
    const updateData = {
      code: data.code.trim().toUpperCase(),
      name: data.name.trim(),
      province: data.province.trim(),
      address: data.address.trim(),
      phone: data.phone ? data.phone.trim() : null,
      status: data.status || 'active',
      updated_at: new Date(),
    };

    const [updated] = await db(TABLE).where({ id }).update(updateData).returning('*');
    return updated;
  },

  /**
   * Xóa bến xe theo ID
   */
  delete(id) {
    return db(TABLE).where({ id }).del();
  },

  /**
   * Lấy tất cả bến xe đang hoạt động (dùng cho API autocomplete/dropdown của TV3)
   */
  getAllActive() {
    return db(TABLE).where({ status: 'active' }).orderBy('name', 'asc');
  },

  /**
   * Lấy danh sách các tỉnh/thành hiện có để lọc
   */
  async getProvinces() {
    const rows = await db(TABLE).distinct('province').orderBy('province', 'asc');
    return rows.map((r) => r.province);
  },

  /**
   * Đếm số tuyến đường đang sử dụng bến xe này
   */
  async countRoutesUsingStation(stationId) {
    const row = await db('routes')
      .where('origin_station_id', stationId)
      .orWhere('destination_station_id', stationId)
      .count({ total: '*' })
      .first();
    return Number(row ? row.total : 0);
  },
};
