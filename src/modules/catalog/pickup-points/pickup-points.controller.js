const createError = require('http-errors');
const PickupPoint = require('./pickup-points.model');
const Station = require('../stations/stations.model');
const { parsePageParams } = require('../../../utils/paginate');
const { ok } = require('../../../utils/apiResponse');

module.exports = {
  /**
   * Danh sách điểm đón/trả
   */
  async list(req, res) {
    const { page, perPage } = parsePageParams(req.query);
    const q = req.query.q || '';
    const stationId = req.query.stationId || '';
    const pointType = req.query.pointType || '';

    const { data: points, pagination } = await PickupPoint.list({
      page,
      perPage,
      q,
      stationId,
      pointType,
    });
    const stations = await Station.getAllActive();

    res.render('catalog/pickup-points/list', {
      layout: 'admin',
      title: 'Quản lý Điểm đón / trả',
      points,
      pagination,
      stations,
      q,
      selectedStation: stationId,
      selectedType: pointType,
    });
  },

  /**
   * Form thêm điểm đón/trả mới
   */
  async showCreate(_req, res) {
    const stations = await Station.getAllActive();

    res.render('catalog/pickup-points/form', {
      layout: 'admin',
      title: 'Thêm Điểm đón / trả mới',
      isEdit: false,
      stations,
      point: {
        point_type: 'both',
        status: 'active',
      },
    });
  },

  /**
   * Xử lý lưu điểm đón/trả mới
   */
  async create(req, res) {
    const { station_id, name, address, point_type, status } = req.body;
    const stations = await Station.getAllActive();

    if (!station_id || !name || !address) {
      req.flash('danger', 'Vui lòng chọn bến xe, nhập tên điểm và địa chỉ chi tiết.');
      return res.render('catalog/pickup-points/form', {
        layout: 'admin',
        title: 'Thêm Điểm đón / trả mới',
        isEdit: false,
        stations,
        point: req.body,
      });
    }

    await PickupPoint.create({ station_id, name, address, point_type, status });
    req.flash('success', `Đã thêm điểm "${name.trim()}" thành công!`);
    res.redirect('/admin/pickup-points');
  },

  /**
   * Form chỉnh sửa điểm đón/trả
   */
  async showEdit(req, res) {
    const id = Number(req.params.id);
    const point = await PickupPoint.findById(id);

    if (!point) {
      throw createError(404, 'Không tìm thấy điểm đón/trả.');
    }

    const stations = await Station.getAllActive();

    res.render('catalog/pickup-points/form', {
      layout: 'admin',
      title: `Chỉnh sửa: ${point.name}`,
      isEdit: true,
      stations,
      point,
    });
  },

  /**
   * Xử lý cập nhật điểm đón/trả
   */
  async update(req, res) {
    const id = Number(req.params.id);
    const point = await PickupPoint.findById(id);

    if (!point) {
      throw createError(404, 'Không tìm thấy điểm đón/trả.');
    }

    const { station_id, name, address, point_type, status } = req.body;
    const stations = await Station.getAllActive();

    if (!station_id || !name || !address) {
      req.flash('danger', 'Vui lòng điền đầy đủ các thông tin bắt buộc.');
      return res.render('catalog/pickup-points/form', {
        layout: 'admin',
        title: `Chỉnh sửa: ${name}`,
        isEdit: true,
        stations,
        point: { ...req.body, id },
      });
    }

    await PickupPoint.update(id, { station_id, name, address, point_type, status });
    req.flash('success', `Đã cập nhật điểm "${name.trim()}" thành công!`);
    res.redirect('/admin/pickup-points');
  },

  /**
   * Xóa điểm đón/trả
   */
  async delete(req, res) {
    const id = Number(req.params.id);
    const point = await PickupPoint.findById(id);

    if (!point) {
      throw createError(404, 'Không tìm thấy điểm đón/trả.');
    }

    await PickupPoint.delete(id);
    req.flash('success', `Đã xóa điểm "${point.name}" thành công!`);
    res.redirect('/admin/pickup-points');
  },

  /**
   * API JSON lấy danh sách điểm đón/trả của một bến xe (cho TV4 đặt vé)
   */
  async apiByStation(req, res) {
    const stationId = Number(req.params.id);
    const points = await PickupPoint.getByStationId(stationId);
    return ok(res, points);
  },
};
