/**
 * Tiện ích định dạng, chuẩn hóa tiếng Việt và xử lý ngày/giờ cho Module Trips.
 */
const VN_TIMEZONE = 'Asia/Ho_Chi_Minh';
const VN_OFFSET = '+07:00';

const TRIP_STATUS_META = {
  draft: {
    code: 'draft',
    label: 'Nháp (Chưa mở bán)',
    shortLabel: 'Nháp',
    badgeClass: 'text-bg-secondary',
  },
  active: {
    code: 'active',
    label: 'Đang mở bán',
    shortLabel: 'Mở bán',
    badgeClass: 'text-bg-success',
  },
  departed: {
    code: 'departed',
    label: 'Đã xuất bến',
    shortLabel: 'Đã xuất bến',
    badgeClass: 'text-bg-info',
  },
  completed: {
    code: 'completed',
    label: 'Hoàn thành',
    shortLabel: 'Hoàn thành',
    badgeClass: 'text-bg-primary',
  },
  cancelled: {
    code: 'cancelled',
    label: 'Đã hủy',
    shortLabel: 'Đã hủy',
    badgeClass: 'text-bg-danger',
  },
};

const BUS_TYPE_LABELS = {
  sleeper: 'Giường nằm',
  limousine: 'Limousine VIP',
  seat: 'Ghế ngồi',
};

const AMENITY_META = {
  wifi: { code: 'wifi', label: 'Wi-Fi miễn phí', icon: '📶' },
  air_conditioner: { code: 'air_conditioner', label: 'Điều hòa', icon: '❄️' },
  water: { code: 'water', label: 'Nước suối', icon: '💧' },
  blanket: { code: 'blanket', label: 'Chăn gối', icon: '🛏️' },
  usb_charging: { code: 'usb_charging', label: 'Sạc USB', icon: '🔌' },
  massage_seat: { code: 'massage_seat', label: 'Ghế massage', icon: '💆' },
  tv: { code: 'tv', label: 'Màn hình riêng', icon: '📺' },
};

const STOP_TYPE_LABELS = {
  pickup: { label: 'Điểm đón', badgeClass: 'text-bg-primary' },
  dropoff: { label: 'Điểm trả', badgeClass: 'text-bg-success' },
  both: { label: 'Đón & Trả', badgeClass: 'text-bg-info' },
};

/**
 * Chuẩn hóa chuỗi tiếng Việt thành chữ thường không dấu để tìm kiếm/gợi ý.
 */
function removeVietnameseTones(str = '') {
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

/**
 * Lấy ngày YYYY-MM-DD hiện tại theo múi giờ Việt Nam.
 */
function getTodayDateStr(offsetDays = 0) {
  const now = new Date();
  const vnNow = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  vnNow.setUTCDate(vnNow.getUTCDate() + offsetDays);
  return vnNow.toISOString().slice(0, 10);
}

/**
 * Cộng thêm số ngày vào chuỗi YYYY-MM-DD.
 */
function addDaysToDateStr(dateStr, offsetDays) {
  const base = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(base.getTime())) return getTodayDateStr(offsetDays);
  base.setUTCDate(base.getUTCDate() + offsetDays);
  return base.toISOString().slice(0, 10);
}

/**
 * Parse giá trị input `datetime-local` ("YYYY-MM-DDTHH:mm") theo giờ Việt Nam (+07:00).
 */
function parseLocalDateTimeInput(value) {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(trimmed)) return null;
  const normalized = trimmed.length === 16 ? `${trimmed}:00` : trimmed;
  const date = new Date(`${normalized}${VN_OFFSET}`);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Chuyển Date thành chuỗi "YYYY-MM-DDTHH:mm" theo giờ Việt Nam cho input `datetime-local`.
 */
function toDateTimeLocalInput(value) {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const vnDate = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  return vnDate.toISOString().slice(0, 16);
}

/**
 * Định dạng thời lượng hành trình từ phút sang chữ tiếng Việt.
 */
function formatDuration(minutes) {
  const total = Number(minutes) || 0;
  if (total <= 0) return 'Đang cập nhật';
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  if (hours && mins) return `${hours} giờ ${mins} phút`;
  if (hours) return `${hours} giờ`;
  return `${mins} phút`;
}

/**
 * Tạo dải tab chọn nhanh theo ngày cho trang tìm kiếm chuyến.
 */
function buildNextDaysStrip(selectedDate, count = 7) {
  const todayStr = getTodayDateStr(0);
  const tomorrowStr = getTodayDateStr(1);
  const weekdayFormatter = new Intl.DateTimeFormat('vi-VN', {
    timeZone: VN_TIMEZONE,
    weekday: 'short',
  });

  const strip = [];
  for (let i = 0; i < count; i += 1) {
    const dateStr = addDaysToDateStr(todayStr, i);
    const dateObj = new Date(`${dateStr}T00:00:00${VN_OFFSET}`);
    const [, month, day] = dateStr.split('-');
    let label = weekdayFormatter.format(dateObj);
    if (dateStr === todayStr) label = 'Hôm nay';
    else if (dateStr === tomorrowStr) label = 'Ngày mai';

    strip.push({
      dateStr,
      shortDate: `${day}/${month}`,
      label,
      isActive: selectedDate === dateStr,
    });
  }
  return strip;
}

/**
 * Parse an toàn cột JSONB trả về dạng mảng.
 */
function parseJsonArray(val) {
  if (Array.isArray(val)) return val;
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

/**
 * Tạo dữ liệu sơ đồ ghế theo tầng để hiển thị ở trang chi tiết chuyến & Admin.
 */
function buildSeatDeckViewModel(layoutData, bookedSeatCodes = []) {
  const seats = parseJsonArray(layoutData);
  const bookedSet = new Set(bookedSeatCodes);
  const floorMap = new Map();

  seats.forEach((seat) => {
    const floor = Number(seat.floor) || 1;
    if (!floorMap.has(floor)) {
      floorMap.set(floor, []);
    }
    const isBooked = bookedSet.has(seat.code) || seat.isActive === false;
    floorMap.get(floor).push({
      code: seat.code,
      floor,
      row: Number(seat.row) || 1,
      col: Number(seat.col) || 1,
      type: seat.type || 'standard',
      isVip: seat.type === 'vip',
      isBooked,
      isAvailable: !isBooked,
    });
  });

  return Array.from(floorMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([floor, floorSeats]) => {
      floorSeats.sort((a, b) => (a.row !== b.row ? a.row - b.row : a.col - b.col));
      const maxCol = floorSeats.reduce((acc, s) => Math.max(acc, s.col), 1);
      return {
        floor,
        title: floor === 1 ? 'Tầng 1 (Tầng dưới)' : `Tầng ${floor} (Tầng trên)`,
        colsCount: Math.min(Math.max(maxCol, 2), 4),
        seats: floorSeats,
      };
    });
}

/**
 * Bổ sung các thuộc tính hiển thị đã tính sẵn cho một bản ghi chuyến xe.
 */
function enrichTripForView(trip) {
  if (!trip) return null;
  const statusMeta = TRIP_STATUS_META[trip.status] || TRIP_STATUS_META.draft;
  const totalSeats = Number(trip.total_seats) || 0;
  const bookedSeats = Number(trip.booked_seats) || 0;
  const availableSeats = Math.max(0, totalSeats - bookedSeats);
  const amenitiesCodes = parseJsonArray(trip.amenities);
  const amenitiesList = amenitiesCodes.map(
    (code) => AMENITY_META[code] || { code, label: code, icon: '✓' },
  );

  const now = new Date();
  const departureDate = trip.departure_time ? new Date(trip.departure_time) : null;
  const arrivalDate = trip.arrival_time ? new Date(trip.arrival_time) : null;
  const computedDuration =
    trip.duration_minutes ||
    (departureDate && arrivalDate
      ? Math.max(0, Math.round((arrivalDate - departureDate) / 60000))
      : 0);

  const isBookable =
    trip.status === 'active' &&
    (!trip.route_status || trip.route_status === 'active') &&
    Boolean(trip.bus_id) &&
    departureDate !== null &&
    departureDate > now &&
    availableSeats > 0;

  return {
    ...trip,
    statusMeta,
    busTypeLabel: BUS_TYPE_LABELS[trip.bus_type] || 'Xe khách',
    durationText: formatDuration(computedDuration),
    amenitiesList,
    totalSeats,
    bookedSeats,
    availableSeats,
    isBookable,
    isPastDeparture: departureDate !== null && departureDate <= now,
  };
}

module.exports = {
  VN_TIMEZONE,
  VN_OFFSET,
  TRIP_STATUS_META,
  BUS_TYPE_LABELS,
  AMENITY_META,
  STOP_TYPE_LABELS,
  removeVietnameseTones,
  getTodayDateStr,
  addDaysToDateStr,
  parseLocalDateTimeInput,
  toDateTimeLocalInput,
  formatDuration,
  buildNextDaysStrip,
  parseJsonArray,
  buildSeatDeckViewModel,
  enrichTripForView,
};
