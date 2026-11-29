const createError = require('http-errors');
const Bus = require('./buses.model');
const SeatLayout = require('../seat-layouts/seat-layouts.model');
const { parsePageParams } = require('../../../utils/paginate');
const { ok } = require('../../../utils/apiResponse');

const AVAILABLE_AMENITIES = [
  { key: 'wifi', label: '📶 Wifi miễn phí' },
  { key: 'air_conditioner', label: '❄️ Điều hòa mát lạnh' },
  { key: 'water', label: '💧 Nước suối & Khăn lạnh' },
  { key: 'blanket', label: '🛋️ Chăn đắp sạch sẽ' },
  { key: 'usb_charging', label: '🔌 Cổng sạc điện thoại USB' },
  { key: 'massage_seat', label: '💆 Ghế/Giường massage' },
  { key: 'tv', label: '📺 Màn hình TV riêng' },
];

module.exports = {
  /**
   * Danh sách xe khách
   */
  async list(req, res) {
    const { page, perPage } = parsePageParams(req.query);
    const q = req.query.q || '';
    const busType = req.query.busType || '';
    const status = req.query.status || '';

    const { data: rawBuses, pagination } = await Bus.list({ page, perPage, q, busType, status });

    // Parse tiện ích JSON để view dễ hiển thị
    const buses = rawBuses.map((b) => {
      let amenitiesList;
      try {
        amenitiesList =
          typeof b.amenities === 'string' ? JSON.parse(b.amenities) : b.amenities || [];
      } catch {
        amenitiesList = [];
      }
      return {
        ...b,
        amenitiesList,
      };
    });

    res.render('catalog/buses/list', {
      layout: 'admin',
      title: 'Quản lý Xe khách',
      buses,
      pagination,
      q,
      selectedType: busType,
      selectedStatus: status,
    });
  },

  /**
   * Form thêm xe mới
   */
  async showCreate(_req, res) {
    const layouts = await SeatLayout.getAll();

    res.render('catalog/buses/form', {
      layout: 'admin',
      title: 'Thêm Xe khách mới',
      isEdit: false,
      layouts,
      availableAmenities: AVAILABLE_AMENITIES,
      bus: {
        status: 'active',
        bus_type: 'sleeper',
        amenities: ['wifi', 'air_conditioner', 'water', 'blanket'],
      },
    });
  },

  /**
   * Xử lý thêm xe mới
   */
  async create(req, res) {
    const { plate_number, name, bus_type, seat_layout_id, amenities, status } = req.body;
    const layouts = await SeatLayout.getAll();

    if (!plate_number || !seat_layout_id) {
      req.flash('danger', 'Vui lòng nhập Biển số xe và chọn Sơ đồ ghế áp dụng.');
      return res.render('catalog/buses/form', {
        layout: 'admin',
        title: 'Thêm Xe khách mới',
        isEdit: false,
        layouts,
        availableAmenities: AVAILABLE_AMENITIES,
        bus: req.body,
      });
    }

    const existing = await Bus.findByPlate(plate_number);
    if (existing) {
      req.flash('danger', `Biển số xe "${plate_number.toUpperCase()}" đã tồn tại trong hệ thống.`);
      return res.render('catalog/buses/form', {
        layout: 'admin',
        title: 'Thêm Xe khách mới',
        isEdit: false,
        layouts,
        availableAmenities: AVAILABLE_AMENITIES,
        bus: req.body,
      });
    }

    // Tiện ích gửi lên từ checkbox có thể là string (nếu chọn 1) hoặc array
    const amenitiesArr = Array.isArray(amenities) ? amenities : amenities ? [amenities] : [];

    await Bus.create({
      plate_number,
      name,
      bus_type,
      seat_layout_id,
      amenities: amenitiesArr,
      status,
    });

    req.flash('success', `Đã thêm xe biển số "${plate_number.toUpperCase()}" thành công!`);
    res.redirect('/admin/buses');
  },

  /**
   * Form chỉnh sửa xe
   */
  async showEdit(req, res) {
    const id = Number(req.params.id);
    const bus = await Bus.findById(id);

    if (!bus) {
      throw createError(404, 'Không tìm thấy xe yêu cầu.');
    }

    const layouts = await SeatLayout.getAll();

    let busAmenities = [];
    try {
      busAmenities =
        typeof bus.amenities === 'string' ? JSON.parse(bus.amenities) : bus.amenities || [];
    } catch {
      busAmenities = [];
    }

    // Đánh dấu các tiện ích đang có
    const amenitiesWithChecked = AVAILABLE_AMENITIES.map((a) => ({
      ...a,
      checked: busAmenities.includes(a.key),
    }));

    res.render('catalog/buses/form', {
      layout: 'admin',
      title: `Chỉnh sửa xe: ${bus.plate_number}`,
      isEdit: true,
      layouts,
      availableAmenities: amenitiesWithChecked,
      bus,
    });
  },

  /**
   * Xử lý cập nhật xe
   */
  async update(req, res) {
    const id = Number(req.params.id);
    const bus = await Bus.findById(id);

    if (!bus) {
      throw createError(404, 'Không tìm thấy xe yêu cầu.');
    }

    const { plate_number, name, bus_type, seat_layout_id, amenities, status } = req.body;
    const layouts = await SeatLayout.getAll();

    if (!plate_number || !seat_layout_id) {
      req.flash('danger', 'Vui lòng điền đầy đủ các thông tin bắt buộc.');
      return res.render('catalog/buses/form', {
        layout: 'admin',
        title: `Chỉnh sửa xe: ${bus.plate_number}`,
        isEdit: true,
        layouts,
        availableAmenities: AVAILABLE_AMENITIES,
        bus: { ...req.body, id },
      });
    }

    if (plate_number.trim().toUpperCase() !== bus.plate_number.toUpperCase()) {
      const existing = await Bus.findByPlate(plate_number);
      if (existing) {
        req.flash(
          'danger',
          `Biển số xe "${plate_number.toUpperCase()}" đã được đăng ký cho xe khác.`,
        );
        return res.render('catalog/buses/form', {
          layout: 'admin',
          title: `Chỉnh sửa xe: ${bus.plate_number}`,
          isEdit: true,
          layouts,
          availableAmenities: AVAILABLE_AMENITIES,
          bus: { ...req.body, id },
        });
      }
    }

    const amenitiesArr = Array.isArray(amenities) ? amenities : amenities ? [amenities] : [];

    await Bus.update(id, {
      plate_number,
      name,
      bus_type,
      seat_layout_id,
      amenities: amenitiesArr,
      status,
    });

    req.flash('success', `Đã cập nhật xe "${plate_number.toUpperCase()}" thành công!`);
    res.redirect('/admin/buses');
  },

  /**
   * Xóa xe
   */
  async delete(req, res) {
    const id = Number(req.params.id);
    const bus = await Bus.findById(id);

    if (!bus) {
      throw createError(404, 'Không tìm thấy xe.');
    }

    await Bus.delete(id);
    req.flash('success', `Đã xóa xe biển số "${bus.plate_number}" thành công!`);
    res.redirect('/admin/buses');
  },

  /**
   * API JSON danh sách xe đang hoạt động (cho TV3 gán xe vào chuyến)
   */
  async apiList(_req, res) {
    const buses = await Bus.getAllActive();
    return ok(res, buses);
  },
};
