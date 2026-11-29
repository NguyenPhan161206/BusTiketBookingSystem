const createError = require('http-errors');
const SeatLayout = require('./seat-layouts.model');
const { parsePageParams } = require('../../../utils/paginate');
const { ok, fail } = require('../../../utils/apiResponse');

/**
 * Hàm hỗ trợ tự động sinh dữ liệu ma trận ghế theo các cấu hình xe phổ biến ở Việt Nam
 */
function generateLayoutData(preset, customTotal) {
  const seats = [];

  if (preset === 'sleeper_36') {
    // 36 giường, 2 tầng, mỗi tầng 18 giường (3 dãy)
    for (let i = 1; i <= 18; i += 1) {
      const codeA = `A${i < 10 ? '0' + i : i}`;
      const codeB = `B${i < 10 ? '0' + i : i}`;
      const row = Math.ceil(i / 3);
      const col = ((i - 1) % 3) + 1;
      seats.push({ code: codeA, floor: 1, row, col, type: 'standard', isActive: true });
      seats.push({ code: codeB, floor: 2, row, col, type: 'standard', isActive: true });
    }
    return {
      name: 'Giường nằm 36 chỗ (2 tầng)',
      seat_type: 'sleeper',
      total_seats: 36,
      total_floors: 2,
      seats,
    };
  }

  if (preset === 'sleeper_40') {
    // 40 giường, 2 tầng, mỗi tầng 20 giường
    for (let i = 1; i <= 20; i += 1) {
      const codeA = `A${i < 10 ? '0' + i : i}`;
      const codeB = `B${i < 10 ? '0' + i : i}`;
      const row = Math.ceil(i / 3);
      const col = ((i - 1) % 3) + 1;
      seats.push({ code: codeA, floor: 1, row, col, type: 'standard', isActive: true });
      seats.push({ code: codeB, floor: 2, row, col, type: 'standard', isActive: true });
    }
    return {
      name: 'Giường nằm 40 chỗ (2 tầng)',
      seat_type: 'sleeper',
      total_seats: 40,
      total_floors: 2,
      seats,
    };
  }

  if (preset === 'limousine_22') {
    // 22 phòng Limousine cung điện, 2 tầng, mỗi tầng 11 phòng (2 dãy)
    for (let i = 1; i <= 11; i += 1) {
      const codeA = `VIP-A${i < 10 ? '0' + i : i}`;
      const codeB = `VIP-B${i < 10 ? '0' + i : i}`;
      const row = Math.ceil(i / 2);
      const col = ((i - 1) % 2) + 1;
      seats.push({ code: codeA, floor: 1, row, col, type: 'vip', isActive: true });
      seats.push({ code: codeB, floor: 2, row, col, type: 'vip', isActive: true });
    }
    return {
      name: 'Limousine 22 phòng VIP (2 tầng)',
      seat_type: 'limousine',
      total_seats: 22,
      total_floors: 2,
      seats,
    };
  }

  if (preset === 'seat_29') {
    // Ghế ngồi 29 chỗ (1 tầng, 3 dãy)
    for (let i = 1; i <= 29; i += 1) {
      const code = `C${i < 10 ? '0' + i : i}`;
      const row = Math.ceil(i / 3);
      const col = ((i - 1) % 3) + 1;
      seats.push({ code, floor: 1, row, col, type: 'standard', isActive: true });
    }
    return {
      name: 'Ghế ngồi cao cấp 29 chỗ',
      seat_type: 'seat',
      total_seats: 29,
      total_floors: 1,
      seats,
    };
  }

  // Mặc định hoặc cấu hình tùy chỉnh
  const count = Number(customTotal) || 28;
  for (let i = 1; i <= count; i += 1) {
    const code = `G${i < 10 ? '0' + i : i}`;
    seats.push({
      code,
      floor: 1,
      row: Math.ceil(i / 4),
      col: ((i - 1) % 4) + 1,
      type: 'standard',
      isActive: true,
    });
  }
  return {
    name: `Ghế ngồi tiêu chuẩn ${count} chỗ`,
    seat_type: 'seat',
    total_seats: count,
    total_floors: 1,
    seats,
  };
}

module.exports = {
  /**
   * Danh sách sơ đồ ghế
   */
  async list(req, res) {
    const { page, perPage } = parsePageParams(req.query);
    const q = req.query.q || '';
    const seatType = req.query.seatType || '';

    const { data: layouts, pagination } = await SeatLayout.list({ page, perPage, q, seatType });

    res.render('catalog/seat-layouts/list', {
      layout: 'admin',
      title: 'Quản lý Sơ đồ ghế',
      layouts,
      pagination,
      q,
      selectedType: seatType,
    });
  },

  /**
   * Xem trực quan chi tiết sơ đồ ghế
   */
  async showDetail(req, res) {
    const id = Number(req.params.id);
    const layout = await SeatLayout.findById(id);

    if (!layout) {
      throw createError(404, 'Không tìm thấy sơ đồ ghế.');
    }

    const rawSeats =
      typeof layout.layout_data === 'string' ? JSON.parse(layout.layout_data) : layout.layout_data;

    // Tách ghế theo tầng 1 và tầng 2
    const floor1Seats = rawSeats.filter((s) => Number(s.floor) === 1);
    const floor2Seats = rawSeats.filter((s) => Number(s.floor) === 2);

    res.render('catalog/seat-layouts/detail', {
      layout: 'admin',
      title: `Sơ đồ ghế: ${layout.name}`,
      seatLayout: layout,
      floor1Seats,
      floor2Seats,
      hasFloor2: layout.total_floors > 1,
    });
  },

  /**
   * Form thêm sơ đồ ghế
   */
  showCreate(_req, res) {
    res.render('catalog/seat-layouts/form', {
      layout: 'admin',
      title: 'Thêm Sơ đồ ghế mới',
      isEdit: false,
    });
  },

  /**
   * Xử lý thêm sơ đồ ghế
   */
  async create(req, res) {
    const { name, preset, seat_type, total_seats, total_floors } = req.body;

    let layoutInfo;
    if (preset && preset !== 'custom') {
      layoutInfo = generateLayoutData(preset);
      if (name && name.trim()) {
        layoutInfo.name = name.trim();
      }
    } else {
      if (!name || !total_seats) {
        req.flash('danger', 'Vui lòng nhập tên sơ đồ và tổng số ghế.');
        return res.render('catalog/seat-layouts/form', {
          layout: 'admin',
          title: 'Thêm Sơ đồ ghế mới',
          isEdit: false,
        });
      }
      layoutInfo = generateLayoutData('custom', total_seats);
      layoutInfo.name = name.trim();
      layoutInfo.seat_type = seat_type || 'seat';
      layoutInfo.total_floors = Number(total_floors) || 1;
    }

    const newLayout = await SeatLayout.create({
      name: layoutInfo.name,
      seat_type: layoutInfo.seat_type,
      total_seats: layoutInfo.total_seats,
      total_floors: layoutInfo.total_floors,
      layout_data: layoutInfo.seats,
    });

    req.flash('success', `Đã tạo sơ đồ ghế "${newLayout.name}" thành công!`);
    res.redirect(`/admin/seat-layouts/${newLayout.id}`);
  },

  /**
   * Xóa sơ đồ ghế
   */
  async delete(req, res) {
    const id = Number(req.params.id);
    const layout = await SeatLayout.findById(id);

    if (!layout) {
      throw createError(404, 'Không tìm thấy sơ đồ ghế.');
    }

    const busesCount = await SeatLayout.countBusesUsingLayout(id);
    if (busesCount > 0) {
      req.flash('danger', `Không thể xóa sơ đồ này vì đang có ${busesCount} xe áp dụng!`);
      return res.redirect('/admin/seat-layouts');
    }

    await SeatLayout.delete(id);
    req.flash('success', `Đã xóa sơ đồ ghế "${layout.name}" thành công!`);
    res.redirect('/admin/seat-layouts');
  },

  /**
   * API JSON lấy chi tiết sơ đồ ghế (cho TV4 hiển thị chọn ghế)
   */
  async apiDetail(req, res) {
    const id = Number(req.params.id);
    const layout = await SeatLayout.findById(id);

    if (!layout) {
      return fail(res, 'Không tìm thấy sơ đồ ghế.', 404);
    }

    const seats =
      typeof layout.layout_data === 'string' ? JSON.parse(layout.layout_data) : layout.layout_data;

    return ok(res, {
      id: layout.id,
      name: layout.name,
      seatType: layout.seat_type,
      totalSeats: layout.total_seats,
      totalFloors: layout.total_floors,
      seats,
    });
  },
};
