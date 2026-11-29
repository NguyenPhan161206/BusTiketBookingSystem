const createError = require('http-errors');
const Route = require('./routes.model');
const Station = require('../stations/stations.model');
const { parsePageParams } = require('../../../utils/paginate');
const { ok } = require('../../../utils/apiResponse');

module.exports = {
  /**
   * Danh sách tuyến xe
   */
  async list(req, res) {
    const { page, perPage } = parsePageParams(req.query);
    const q = req.query.q || '';
    const originId = req.query.originId || '';
    const destinationId = req.query.destinationId || '';

    const { data: routes, pagination } = await Route.list({
      page,
      perPage,
      q,
      originId,
      destinationId,
    });
    const stations = await Station.getAllActive();

    res.render('catalog/routes/list', {
      layout: 'admin',
      title: 'Quản lý Tuyến xe',
      routes,
      pagination,
      stations,
      q,
      selectedOrigin: originId,
      selectedDest: destinationId,
    });
  },

  /**
   * Giao diện form thêm tuyến mới
   */
  async showCreate(_req, res) {
    const stations = await Station.getAllActive();

    res.render('catalog/routes/form', {
      layout: 'admin',
      title: 'Thêm tuyến xe mới',
      isEdit: false,
      stations,
      route: {
        status: 'active',
        distance_km: 100,
        duration_minutes: 120,
        base_price: 150000,
      },
    });
  },

  /**
   * Xử lý thêm tuyến xe mới
   */
  async create(req, res) {
    const {
      name,
      origin_station_id,
      destination_station_id,
      distance_km,
      duration_minutes,
      base_price,
      status,
    } = req.body;
    const stations = await Station.getAllActive();

    // Validation cơ bản
    if (!origin_station_id || !destination_station_id || !base_price) {
      req.flash('danger', 'Vui lòng chọn đầy đủ bến đi, bến đến và giá vé cơ sở.');
      return res.render('catalog/routes/form', {
        layout: 'admin',
        title: 'Thêm tuyến xe mới',
        isEdit: false,
        stations,
        route: req.body,
      });
    }

    if (Number(origin_station_id) === Number(destination_station_id)) {
      req.flash('danger', 'Bến khởi hành và bến kết thúc không được trùng nhau.');
      return res.render('catalog/routes/form', {
        layout: 'admin',
        title: 'Thêm tuyến xe mới',
        isEdit: false,
        stations,
        route: req.body,
      });
    }

    // Tự sinh tên tuyến nếu để trống (vd: Sài Gòn - Đà Lạt)
    let routeName = name && name.trim();
    if (!routeName) {
      const origin = stations.find((s) => s.id === Number(origin_station_id));
      const dest = stations.find((s) => s.id === Number(destination_station_id));
      routeName = `${origin ? origin.province : 'Điểm đi'} - ${dest ? dest.province : 'Điểm đến'}`;
    }

    await Route.create({
      name: routeName,
      origin_station_id,
      destination_station_id,
      distance_km,
      duration_minutes,
      base_price,
      status,
    });

    req.flash('success', `Đã thêm tuyến xe "${routeName}" thành công!`);
    res.redirect('/admin/routes');
  },

  /**
   * Giao diện form chỉnh sửa tuyến xe
   */
  async showEdit(req, res) {
    const id = Number(req.params.id);
    const route = await Route.findById(id);

    if (!route) {
      throw createError(404, 'Không tìm thấy tuyến xe.');
    }

    const stations = await Station.getAllActive();

    res.render('catalog/routes/form', {
      layout: 'admin',
      title: `Chỉnh sửa tuyến: ${route.name}`,
      isEdit: true,
      stations,
      route,
    });
  },

  /**
   * Xử lý cập nhật tuyến xe
   */
  async update(req, res) {
    const id = Number(req.params.id);
    const route = await Route.findById(id);

    if (!route) {
      throw createError(404, 'Không tìm thấy tuyến xe.');
    }

    const {
      name,
      origin_station_id,
      destination_station_id,
      distance_km,
      duration_minutes,
      base_price,
      status,
    } = req.body;
    const stations = await Station.getAllActive();

    if (!origin_station_id || !destination_station_id || !base_price) {
      req.flash('danger', 'Vui lòng điền đầy đủ các thông tin bắt buộc.');
      return res.render('catalog/routes/form', {
        layout: 'admin',
        title: `Chỉnh sửa tuyến: ${name}`,
        isEdit: true,
        stations,
        route: { ...req.body, id },
      });
    }

    if (Number(origin_station_id) === Number(destination_station_id)) {
      req.flash('danger', 'Bến khởi hành và bến kết thúc không được trùng nhau.');
      return res.render('catalog/routes/form', {
        layout: 'admin',
        title: `Chỉnh sửa tuyến: ${name}`,
        isEdit: true,
        stations,
        route: { ...req.body, id },
      });
    }

    let routeName = name && name.trim();
    if (!routeName) {
      const origin = stations.find((s) => s.id === Number(origin_station_id));
      const dest = stations.find((s) => s.id === Number(destination_station_id));
      routeName = `${origin ? origin.province : 'Điểm đi'} - ${dest ? dest.province : 'Điểm đến'}`;
    }

    await Route.update(id, {
      name: routeName,
      origin_station_id,
      destination_station_id,
      distance_km,
      duration_minutes,
      base_price,
      status,
    });

    req.flash('success', `Đã cập nhật tuyến xe "${routeName}" thành công!`);
    res.redirect('/admin/routes');
  },

  /**
   * Xóa tuyến xe
   */
  async delete(req, res) {
    const id = Number(req.params.id);
    const route = await Route.findById(id);

    if (!route) {
      throw createError(404, 'Không tìm thấy tuyến xe.');
    }

    await Route.delete(id);
    req.flash('success', `Đã xóa tuyến xe "${route.name}" thành công!`);
    res.redirect('/admin/routes');
  },

  /**
   * API JSON lấy danh sách tuyến xe đang hoạt động (cho TV3 và Autocomplete)
   */
  async apiList(_req, res) {
    const routes = await Route.getAllActive();
    return ok(res, routes);
  },
};
