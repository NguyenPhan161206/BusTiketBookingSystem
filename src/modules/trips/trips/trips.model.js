const db = require('../../../db/knex');
const { paginate } = require('../../../utils/paginate');
const { removeVietnameseTones } = require('../utils/trip-formatters');

const { occupiedSeats } = require('../../bookings/booking-availability');

const TABLE = 'trips';
const activeSeatCount = `(SELECT COUNT(*)::int FROM jsonb_array_elements(
  CASE WHEN jsonb_typeof(seat_layouts.layout_data::jsonb) = 'array'
    THEN seat_layouts.layout_data::jsonb ELSE '[]'::jsonb END
) AS seat WHERE seat->>'code' IS NOT NULL AND seat->'isActive' IS DISTINCT FROM 'false'::jsonb)`;

const VN_ACCENT_FROM = 'àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ';
const VN_ACCENT_TO = 'aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyd';

/**
 * Biểu thức SQL chuẩn hóa cột text về chữ thường không dấu (an toàn, không nối giá trị user).
 */
function sqlUnaccentLower(column) {
  return `translate(LOWER(${column}), '${VN_ACCENT_FROM}', '${VN_ACCENT_TO}')`;
}

/**
 * Mở rộng từ khóa tìm kiếm địa điểm phổ biến (vd: Sài Gòn <-> TP. Hồ Chí Minh).
 */
function buildLocationKeywords(rawTerm) {
  const normalized = removeVietnameseTones(rawTerm)
    .replace(/^tp\.?\s*/i, '')
    .trim();
  if (!normalized) return [];

  const terms = new Set([normalized]);
  if (normalized.includes('sai gon') || normalized === 'sg' || normalized === 'hcm') {
    terms.add('ho chi minh');
  }
  if (normalized.includes('ho chi minh')) {
    terms.add('sai gon');
  }
  return Array.from(terms);
}

/**
 * Query cơ bản lấy thông tin chuyến xe kèm tuyến, bến đi/đến, xe và sơ đồ ghế.
 */
function baseTripQuery(knexInstance = db) {
  return knexInstance(TABLE)
    .join('routes', 'trips.route_id', 'routes.id')
    .join('stations as origin', 'routes.origin_station_id', 'origin.id')
    .join('stations as dest', 'routes.destination_station_id', 'dest.id')
    .leftJoin('buses', 'trips.bus_id', 'buses.id')
    .leftJoin('seat_layouts', 'buses.seat_layout_id', 'seat_layouts.id');
}

const BASE_SELECT_COLUMNS = [
  'trips.*',
  'routes.name as route_name',
  'routes.status as route_status',
  'routes.origin_station_id',
  'routes.destination_station_id',
  'routes.distance_km',
  'routes.duration_minutes',
  'routes.base_price',
  'origin.code as origin_station_code',
  'origin.name as origin_station_name',
  'origin.province as origin_province',
  'origin.address as origin_address',
  'dest.code as destination_station_code',
  'dest.name as destination_station_name',
  'dest.province as destination_province',
  'dest.address as destination_address',
  'buses.plate_number',
  'buses.name as bus_name',
  'buses.bus_type',
  'buses.amenities',
  'buses.seat_layout_id',
  'seat_layouts.name as layout_name',
  db.raw(activeSeatCount + ' as total_seats'),
  'seat_layouts.total_floors',
];

/**
 * Đếm số ghế đã đặt/đang giữ cho danh sách tripIds (an toàn khi bảng của TV4 chưa tạo).
 */
async function getBookedSeatsMap(tripIds = [], connection = db) {
  const map = {};
  if (!tripIds.length) return map;

  try {
    const hasBookings = await connection.schema.hasTable('bookings');
    if (!hasBookings) return map;

    const hasBookingSeats = await connection.schema.hasTable('booking_seats');
    if (hasBookingSeats) {
      const rows = await occupiedSeats(connection)
        .whereIn('bookings.trip_id', tripIds)
        .groupBy('bookings.trip_id')
        .select('bookings.trip_id')
        .count({ total: 'booking_seats.id' });

      rows.forEach((row) => {
        map[row.trip_id] = Number(row.total) || 0;
      });
      return map;
    }

    const hasTickets = await connection.schema.hasTable('tickets');
    if (hasTickets) {
      const rows = await connection('tickets')
        .join('bookings', 'tickets.booking_id', 'bookings.id')
        .whereIn('bookings.trip_id', tripIds)
        .whereIn('bookings.status', ['pending', 'paid'])
        .groupBy('bookings.trip_id')
        .select('bookings.trip_id')
        .count({ total: 'tickets.id' });

      rows.forEach((row) => {
        map[row.trip_id] = Number(row.total) || 0;
      });
    }
  } catch {
    return map;
  }

  return map;
}

/**
 * Gắn số lượng ghế đã đặt vào danh sách chuyến xe.
 */
async function attachBookedSeatCounts(trips = [], connection = db) {
  if (!trips.length) return trips;
  const bookedMap = await getBookedSeatsMap(
    trips.map((t) => t.id),
    connection,
  );
  return trips.map((t) => ({
    ...t,
    booked_seats: bookedMap[t.id] || 0,
  }));
}

module.exports = {
  /**
   * Lấy chi tiết 1 chuyến xe kèm tuyến, bến, xe, loại ghế (dùng cho Admin, Detail, TV4/TV5).
   */
  async findById(id, connection = db) {
    const trip = await baseTripQuery(connection)
      .where('trips.id', Number(id))
      .select(...BASE_SELECT_COLUMNS, 'seat_layouts.layout_data')
      .first();
    if (!trip) return null;
    const [enriched] = await attachBookedSeatCounts([trip], connection);
    return enriched;
  },

  /**
   * Lấy danh sách chuyến xe cho Admin với bộ lọc & phân trang.
   */
  async adminList({
    page = 1,
    perPage = 10,
    routeId = '',
    busId = '',
    status = '',
    dateFrom = '',
    dateTo = '',
    q = '',
  } = {}) {
    let query = baseTripQuery()
      .select(
        ...BASE_SELECT_COLUMNS,
        db.raw(
          '(SELECT COUNT(*)::int FROM trip_stops WHERE trip_stops.trip_id = trips.id) as stops_count',
        ),
      )
      .orderBy('trips.departure_time', 'desc');

    if (routeId) {
      query = query.where('trips.route_id', Number(routeId));
    }

    if (busId) {
      query = query.where('trips.bus_id', Number(busId));
    }

    if (status) {
      query = query.where('trips.status', status);
    }

    if (dateFrom) {
      query = query.whereRaw("(trips.departure_time AT TIME ZONE 'Asia/Ho_Chi_Minh')::date >= ?", [
        dateFrom,
      ]);
    }

    if (dateTo) {
      query = query.whereRaw("(trips.departure_time AT TIME ZONE 'Asia/Ho_Chi_Minh')::date <= ?", [
        dateTo,
      ]);
    }

    if (q && q.trim()) {
      const normalizedTerms = buildLocationKeywords(q);
      const pattern = `%${normalizedTerms[0] || removeVietnameseTones(q)}%`;
      query = query.where((builder) => {
        builder
          .whereRaw(`${sqlUnaccentLower('routes.name')} LIKE ?`, [pattern])
          .orWhereRaw(`${sqlUnaccentLower('buses.plate_number')} LIKE ?`, [pattern])
          .orWhereRaw(`${sqlUnaccentLower('origin.province')} LIKE ?`, [pattern])
          .orWhereRaw(`${sqlUnaccentLower('dest.province')} LIKE ?`, [pattern]);
      });
    }

    const result = await paginate(query, { page, perPage });
    result.data = await attachBookedSeatCounts(result.data);
    return result;
  },

  /**
   * Tìm kiếm chuyến xe công khai cho khách hàng (hỗ trợ lọc, sắp xếp, phân trang).
   */
  async searchPublic({
    from = '',
    to = '',
    date = '',
    timeSlot = '',
    busType = '',
    minPrice = '',
    maxPrice = '',
    minSeats = '',
    sort = 'time_asc',
    page = 1,
    perPage = 10,
  } = {}) {
    let query = baseTripQuery()
      .where('trips.status', 'active')
      .where('routes.status', 'active')
      .where('trips.departure_time', '>', db.fn.now())
      .select(...BASE_SELECT_COLUMNS);

    const fromTerms = buildLocationKeywords(from);
    if (fromTerms.length) {
      query = query.where((builder) => {
        fromTerms.forEach((term) => {
          const pattern = `%${term}%`;
          builder
            .orWhereRaw(`${sqlUnaccentLower('origin.province')} LIKE ?`, [pattern])
            .orWhereRaw(`${sqlUnaccentLower('origin.name')} LIKE ?`, [pattern])
            .orWhereRaw(`${sqlUnaccentLower('origin.code')} LIKE ?`, [pattern]);
        });
      });
    }

    const toTerms = buildLocationKeywords(to);
    if (toTerms.length) {
      query = query.where((builder) => {
        toTerms.forEach((term) => {
          const pattern = `%${term}%`;
          builder
            .orWhereRaw(`${sqlUnaccentLower('dest.province')} LIKE ?`, [pattern])
            .orWhereRaw(`${sqlUnaccentLower('dest.name')} LIKE ?`, [pattern])
            .orWhereRaw(`${sqlUnaccentLower('dest.code')} LIKE ?`, [pattern]);
        });
      });
    }

    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date.trim())) {
      query = query.whereRaw("(trips.departure_time AT TIME ZONE 'Asia/Ho_Chi_Minh')::date = ?", [
        date.trim(),
      ]);
    }

    if (timeSlot) {
      const hourExpr = "EXTRACT(HOUR FROM (trips.departure_time AT TIME ZONE 'Asia/Ho_Chi_Minh'))";
      if (timeSlot === 'early_morning') {
        query = query.whereRaw(`${hourExpr} >= 0 AND ${hourExpr} < 6`);
      } else if (timeSlot === 'morning') {
        query = query.whereRaw(`${hourExpr} >= 6 AND ${hourExpr} < 12`);
      } else if (timeSlot === 'afternoon') {
        query = query.whereRaw(`${hourExpr} >= 12 AND ${hourExpr} < 18`);
      } else if (timeSlot === 'evening') {
        query = query.whereRaw(`${hourExpr} >= 18 AND ${hourExpr} <= 23`);
      }
    }

    if (busType) {
      query = query.where('buses.bus_type', busType);
    }

    if (minPrice !== '' && !Number.isNaN(Number(minPrice))) {
      query = query.where('trips.price', '>=', Number(minPrice));
    }

    if (maxPrice !== '' && !Number.isNaN(Number(maxPrice))) {
      query = query.where('trips.price', '<=', Number(maxPrice));
    }

    if (minSeats !== '' && Number(minSeats) > 0) {
      const heldOrSold = occupiedSeats()
        .whereColumn('bookings.trip_id', 'trips.id')
        .count('booking_seats.id');
      query = query.whereRaw(activeSeatCount + ' - (?) >= ?', [heldOrSold, Number(minSeats)]);
    }

    switch (sort) {
      case 'time_desc':
        query = query.orderBy('trips.departure_time', 'desc');
        break;
      case 'price_asc':
        query = query.orderBy('trips.price', 'asc').orderBy('trips.departure_time', 'asc');
        break;
      case 'price_desc':
        query = query.orderBy('trips.price', 'desc').orderBy('trips.departure_time', 'asc');
        break;
      case 'time_asc':
      default:
        query = query.orderBy('trips.departure_time', 'asc');
        break;
    }

    const result = await paginate(query.orderBy('trips.id'), { page, perPage });
    result.data = await attachBookedSeatCounts(result.data);
    return result;
  },

  /**
   * Lấy các chuyến sắp khởi hành cho trang chủ.
   */
  async getUpcomingPublic(limit = 6) {
    const rows = await baseTripQuery()
      .where('trips.status', 'active')
      .where('routes.status', 'active')
      .where('trips.departure_time', '>', db.fn.now())
      .select(...BASE_SELECT_COLUMNS)
      .orderBy('trips.departure_time', 'asc')
      .limit(limit);

    return attachBookedSeatCounts(rows);
  },

  /**
   * Lấy các tuyến xe phổ biến kèm số chuyến sắp chạy & giá từ thấp nhất.
   */
  async getPopularRoutes(limit = 6) {
    return db('routes')
      .join('stations as origin', 'routes.origin_station_id', 'origin.id')
      .join('stations as dest', 'routes.destination_station_id', 'dest.id')
      .leftJoin('trips', function joinActiveTrips() {
        this.on('trips.route_id', '=', 'routes.id')
          .andOnVal('trips.status', '=', 'active')
          .andOn('trips.departure_time', '>', db.fn.now());
      })
      .where('routes.status', 'active')
      .groupBy('routes.id', 'origin.id', 'dest.id')
      .select(
        'routes.id',
        'routes.name',
        'routes.distance_km',
        'routes.duration_minutes',
        'routes.base_price',
        'origin.name as origin_station_name',
        'origin.province as origin_province',
        'dest.name as destination_station_name',
        'dest.province as destination_province',
        db.raw('COUNT(trips.id)::int as upcoming_trips_count'),
        db.raw('COALESCE(MIN(trips.price), routes.base_price)::int as min_price'),
      )
      .orderBy('upcoming_trips_count', 'desc')
      .orderBy('routes.id', 'asc')
      .limit(limit);
  },

  /**
   * Tìm các chuyến khác của cùng xe bị chồng lấn khoảng thời gian chạy.
   */
  findBusOverlaps({ busId, departureTime, arrivalTime, excludeTripId = null }, trx = db) {
    if (!busId) return Promise.resolve([]);
    let query = baseTripQuery(trx)
      .where('trips.bus_id', Number(busId))
      .whereNot('trips.status', 'cancelled')
      .where('trips.departure_time', '<', arrivalTime)
      .where('trips.arrival_time', '>', departureTime)
      .select(
        'trips.id',
        'trips.departure_time',
        'trips.arrival_time',
        'routes.name as route_name',
      );

    if (excludeTripId) {
      query = query.whereNot('trips.id', Number(excludeTripId));
    }

    return query;
  },

  /**
   * Tạo chuyến xe mới.
   */
  async create(data, trx = db) {
    const [trip] = await trx(TABLE)
      .insert({
        route_id: Number(data.route_id),
        bus_id: data.bus_id ? Number(data.bus_id) : null,
        departure_time: data.departure_time,
        arrival_time: data.arrival_time,
        price: Number(data.price),
        status: data.status || 'draft',
        notes: data.notes ? data.notes.trim() : null,
        created_at: new Date(),
        updated_at: new Date(),
      })
      .returning('*');
    return trip;
  },

  /**
   * Cập nhật thông tin chuyến xe.
   */
  async update(id, data, trx = db) {
    const [updated] = await trx(TABLE)
      .where({ id: Number(id) })
      .update({
        route_id: Number(data.route_id),
        bus_id: data.bus_id ? Number(data.bus_id) : null,
        departure_time: data.departure_time,
        arrival_time: data.arrival_time,
        price: Number(data.price),
        notes: data.notes ? data.notes.trim() : null,
        updated_at: new Date(),
      })
      .returning('*');
    return updated;
  },

  /**
   * Cập nhật trạng thái vòng đời chuyến xe.
   */
  async updateStatus(id, status, trx = db) {
    const [updated] = await trx(TABLE)
      .where({ id: Number(id) })
      .update({
        status,
        updated_at: new Date(),
      })
      .returning('*');
    return updated;
  },

  /**
   * Xóa chuyến xe theo ID.
   */
  delete(id, trx = db) {
    return trx(TABLE)
      .where({ id: Number(id) })
      .del();
  },
};
