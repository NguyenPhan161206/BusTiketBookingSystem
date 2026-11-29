const createError = require('http-errors');
const Station = require('./stations.model');
const { parsePageParams } = require('../../../utils/paginate');
const { ok } = require('../../../utils/apiResponse');

module.exports = {
  /**
   * Hiển thị danh sách bến xe có tìm kiếm & phân trang
   */
  async list(req, res) {
    const { page, perPage } = parsePageParams(req.query);
    const q = req.query.q || '';
    const province = req.query.province || '';

    const { data: stations, pagination } = await Station.list({ page, perPage, q, province });
    const provinces = await Station.getProvinces();

    res.render('catalog/stations/list', {
      layout: 'admin',
      title: 'Quản lý Bến xe',
      stations,
      pagination,
      provinces,
      q,
      selectedProvince: province,
    });
  },

  /**
   * Giao diện form tạo bến xe mới
   */
  showCreate(req, res) {
    res.render('catalog/stations/form', {
      layout: 'admin',
      title: 'Thêm bến xe mới',
      isEdit: false,
      station: {
        status: 'active',
      },
    });
  },

  /**
   * Xử lý lưu bến xe mới
   */
  async create(req, res) {
    const { code, name, province, address, phone, status } = req.body;
    const values = { code, name, province, address, phone, status };

    if (!code || !name || !province || !address) {
      req.flash('danger', 'Vui lòng điền đầy đủ các thông tin bắt buộc (*).');
      return res.render('catalog/stations/form', {
        layout: 'admin',
        title: 'Thêm bến xe mới',
        isEdit: false,
        station: values,
      });
    }

    const existing = await Station.findByCode(code);
    if (existing) {
      req.flash('danger', `Mã bến xe "${code.toUpperCase()}" đã tồn tại. Vui lòng chọn mã khác.`);
      return res.render('catalog/stations/form', {
        layout: 'admin',
        title: 'Thêm bến xe mới',
        isEdit: false,
        station: values,
      });
    }

    await Station.create({ code, name, province, address, phone, status });
    req.flash('success', 'Đã thêm bến xe mới thành công!');
    res.redirect('/admin/stations');
  },

  /**
   * Giao diện form chỉnh sửa bến xe
   */
  async showEdit(req, res) {
    const id = Number(req.params.id);
    const station = await Station.findById(id);

    if (!station) {
      throw createError(404, 'Không tìm thấy bến xe yêu cầu.');
    }

    res.render('catalog/stations/form', {
      layout: 'admin',
      title: `Chỉnh sửa: ${station.name}`,
      isEdit: true,
      station,
    });
  },

  /**
   * Xử lý cập nhật thông tin bến xe
   */
  async update(req, res) {
    const id = Number(req.params.id);
    const station = await Station.findById(id);

    if (!station) {
      throw createError(404, 'Không tìm thấy bến xe yêu cầu.');
    }

    const { code, name, province, address, phone, status } = req.body;
    const values = { id, code, name, province, address, phone, status };

    if (!code || !name || !province || !address) {
      req.flash('danger', 'Vui lòng điền đầy đủ các thông tin bắt buộc (*).');
      return res.render('catalog/stations/form', {
        layout: 'admin',
        title: `Chỉnh sửa: ${name}`,
        isEdit: true,
        station: values,
      });
    }

    // Kiểm tra trùng mã nếu đổi mã bến xe
    if (code.trim().toUpperCase() !== station.code.toUpperCase()) {
      const existing = await Station.findByCode(code);
      if (existing) {
        req.flash('danger', `Mã bến xe "${code.toUpperCase()}" đã được sử dụng bởi bến xe khác.`);
        return res.render('catalog/stations/form', {
          layout: 'admin',
          title: `Chỉnh sửa: ${name}`,
          isEdit: true,
          station: values,
        });
      }
    }

    await Station.update(id, { code, name, province, address, phone, status });
    req.flash('success', 'Đã cập nhật thông tin bến xe thành công!');
    res.redirect('/admin/stations');
  },

  /**
   * Xóa bến xe
   */
  async delete(req, res) {
    const id = Number(req.params.id);
    const station = await Station.findById(id);

    if (!station) {
      throw createError(404, 'Không tìm thấy bến xe yêu cầu.');
    }

    // Kiểm tra ràng buộc khóa ngoại với bảng routes
    const routesCount = await Station.countRoutesUsingStation(id);
    if (routesCount > 0) {
      req.flash(
        'danger',
        `Không thể xóa bến xe "${station.name}" vì đang có ${routesCount} tuyến xe liên kết! Bạn có thể chuyển trạng thái sang "Ngưng hoạt động".`,
      );
      return res.redirect('/admin/stations');
    }

    await Station.delete(id);
    req.flash('success', `Đã xóa bến xe "${station.name}" thành công!`);
    res.redirect('/admin/stations');
  },

  /**
   * API JSON lấy danh sách bến xe đang hoạt động (dùng cho autocomplete/search của TV3)
   */
  async apiList(_req, res) {
    const stations = await Station.getAllActive();
    return ok(res, stations);
  },
};
