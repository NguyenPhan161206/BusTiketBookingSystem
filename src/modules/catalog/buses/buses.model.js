const db = require('../../../db/knex');
const { paginate } = require('../../../utils/paginate');

const TABLE = 'buses';

module.exports = {
  /**
   * Lấy danh sách xe kèm thông tin sơ đồ ghế và số lượng ghế
   */
  async list({ page = 1, perPage = 10, q = '', busType = '', status = '' } = {}) {
    let query = db(TABLE)
      .join('seat_layouts', 'buses.seat_layout_id', 'seat_layouts.id')
      .select(
        'buses.*',
        'seat_layouts.name as layout_name',
        'seat_layouts.total_seats',
        'seat_layouts.total_floors',
      )
      .orderBy('buses.id', 'asc');

    if (q && q.trim()) {
      const keyword = `%${q.trim().toLowerCase()}%`;
      query = query.where((builder) => {
        builder
          .whereRaw('LOWER(buses.plate_number) LIKE ?', [keyword])
          .orWhereRaw('LOWER(buses.name) LIKE ?', [keyword]);
      });
    }

    if (busType) {
      query = query.where('buses.bus_type', busType);
    }

    if (status) {
      query = query.where('buses.status', status);
    }

    return paginate(query, { page, perPage });
  },

  /**
   * Lấy chi tiết xe theo ID
   */
  findById(id) {
    return db(TABLE)
      .join('seat_layouts', 'buses.seat_layout_id', 'seat_layouts.id')
      .where('buses.id', id)
      .select(
        'buses.*',
        'seat_layouts.name as layout_name',
        'seat_layouts.total_seats',
        'seat_layouts.total_floors',
      )
      .first();
  },

  /**
   * Kiểm tra trùng biển số xe
   */
  findByPlate(plate) {
    return db(TABLE).whereRaw('LOWER(plate_number) = LOWER(?)', [plate.trim()]).first();
  },

  /**
   * Thêm xe mới
   */
  async create(data) {
    const [bus] = await db(TABLE)
      .insert({
        plate_number: data.plate_number.trim().toUpperCase(),
        name: data.name ? data.name.trim() : null,
        bus_type: data.bus_type || 'sleeper',
        seat_layout_id: Number(data.seat_layout_id),
        amenities:
          typeof data.amenities === 'string'
            ? data.amenities
            : JSON.stringify(data.amenities || []),
        status: data.status || 'active',
        created_at: new Date(),
        updated_at: new Date(),
      })
      .returning('*');
    return bus;
  },

  /**
   * Cập nhật xe
   */
  async update(id, data) {
    const [updated] = await db(TABLE)
      .where({ id })
      .update({
        plate_number: data.plate_number.trim().toUpperCase(),
        name: data.name ? data.name.trim() : null,
        bus_type: data.bus_type || 'sleeper',
        seat_layout_id: Number(data.seat_layout_id),
        amenities:
          typeof data.amenities === 'string'
            ? data.amenities
            : JSON.stringify(data.amenities || []),
        status: data.status || 'active',
        updated_at: new Date(),
      })
      .returning('*');
    return updated;
  },

  /**
   * Xóa xe
   */
  delete(id) {
    return db(TABLE).where({ id }).del();
  },

  /**
   * Lấy danh sách tất cả xe đang hoạt động (dùng cho TV3 gán xe vào chuyến)
   */
  getAllActive() {
    return db(TABLE)
      .join('seat_layouts', 'buses.seat_layout_id', 'seat_layouts.id')
      .where('buses.status', 'active')
      .select(
        'buses.id',
        'buses.plate_number',
        'buses.name',
        'buses.bus_type',
        'buses.seat_layout_id',
        'seat_layouts.name as layout_name',
        'seat_layouts.total_seats',
      )
      .orderBy('buses.plate_number', 'asc');
  },
};
