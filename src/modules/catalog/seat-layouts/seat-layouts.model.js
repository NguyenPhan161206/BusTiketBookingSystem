const db = require('../../../db/knex');
const { paginate } = require('../../../utils/paginate');

const TABLE = 'seat_layouts';

module.exports = {
  /**
   * Lấy danh sách sơ đồ ghế kèm số lượng xe đang áp dụng mẫu này
   */
  async list({ page = 1, perPage = 10, q = '', seatType = '' } = {}) {
    let query = db(TABLE)
      .select(
        'seat_layouts.*',
        db.raw(
          '(SELECT COUNT(*)::int FROM buses WHERE buses.seat_layout_id = seat_layouts.id) as buses_count',
        ),
      )
      .orderBy('seat_layouts.id', 'asc');

    if (q && q.trim()) {
      const keyword = `%${q.trim().toLowerCase()}%`;
      query = query.whereRaw('LOWER(seat_layouts.name) LIKE ?', [keyword]);
    }

    if (seatType) {
      query = query.where('seat_layouts.seat_type', seatType);
    }

    return paginate(query, { page, perPage });
  },

  /**
   * Lấy chi tiết sơ đồ ghế theo ID
   */
  findById(id) {
    return db(TABLE).where({ id }).first();
  },

  /**
   * Thêm sơ đồ ghế mới
   */
  async create(data) {
    const [layout] = await db(TABLE)
      .insert({
        name: data.name.trim(),
        seat_type: data.seat_type || 'sleeper',
        total_seats: Number(data.total_seats),
        total_floors: Number(data.total_floors) || 1,
        layout_data:
          typeof data.layout_data === 'string'
            ? data.layout_data
            : JSON.stringify(data.layout_data),
        created_at: new Date(),
        updated_at: new Date(),
      })
      .returning('*');
    return layout;
  },

  /**
   * Cập nhật sơ đồ ghế
   */
  async update(id, data) {
    const [updated] = await db(TABLE)
      .where({ id })
      .update({
        name: data.name.trim(),
        seat_type: data.seat_type || 'sleeper',
        total_seats: Number(data.total_seats),
        total_floors: Number(data.total_floors) || 1,
        layout_data:
          typeof data.layout_data === 'string'
            ? data.layout_data
            : JSON.stringify(data.layout_data),
        updated_at: new Date(),
      })
      .returning('*');
    return updated;
  },

  /**
   * Xóa sơ đồ ghế
   */
  delete(id) {
    return db(TABLE).where({ id }).del();
  },

  /**
   * Đếm số lượng xe đang sử dụng sơ đồ này
   */
  async countBusesUsingLayout(layoutId) {
    const row = await db('buses').where('seat_layout_id', layoutId).count({ total: '*' }).first();
    return Number(row ? row.total : 0);
  },

  /**
   * Lấy tất cả sơ đồ ghế (dùng cho dropdown khi thêm xe)
   */
  getAll() {
    return db(TABLE).orderBy('name', 'asc');
  },
};
