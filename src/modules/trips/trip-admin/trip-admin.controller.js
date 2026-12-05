const createError = require('http-errors');
const Route = require('../../catalog/routes/routes.model');
const Bus = require('../../catalog/buses/buses.model');
const PickupPoint = require('../../catalog/pickup-points/pickup-points.model');
const Trip = require('../trips/trips.model');
const TripStop = require('../trips/trip-stops.model');
const TripService = require('../trips/trips.service');
const { parsePageParams } = require('../../../utils/paginate');
const {
  STOP_TYPE_LABELS,
  TRIP_STATUS_META,
  buildSeatDeckViewModel,
  enrichTripForView,
  getTodayDateStr,
  addDaysToDateStr,
  toDateTimeLocalInput,
} = require('../utils/trip-formatters');

const STATUS_ACTIONS_META = {
  active: {
    label: 'Mở bán chuyến',
    btnClass: 'btn-success',
    confirm: 'Mở bán chuyến xe này cho khách đặt vé?',
  },
  departed: {
    label: 'Xác nhận xuất bến',
    btnClass: 'btn-info text-dark',
    confirm: 'Xác nhận xe đã xuất bến (ngừng nhận đặt vé)?',
  },
  completed: {
    label: 'Hoàn thành chuyến',
    btnClass: 'btn-primary',
    confirm: 'Xác nhận chuyến xe đã hoàn thành hành trình?',
  },
  cancelled: {
    label: 'Hủy chuyến',
    btnClass: 'btn-outline-danger',
    confirm: 'Bạn chắc chắn muốn hủy chuyến xe này?',
  },
};

/**
 * Chuẩn hóa dữ liệu hiển thị cho form tạo/sửa chuyến.
 */
async function loadFormOptions() {
  const [routes, buses] = await Promise.all([Route.getAllActive(), Bus.getAllActive()]);
  return { routes, buses };
}

module.exports = {
  /**
   * Danh sách chuyến xe (Admin) kèm bộ lọc và phân trang.
   */
  async list(req, res) {
    const filters = {
      routeId: req.query.routeId ? Number(req.query.routeId) : '',
      busId: req.query.busId ? Number(req.query.busId) : '',
      status: String(req.query.status || '').trim(),
      dateFrom: String(req.query.dateFrom || '').trim(),
      dateTo: String(req.query.dateTo || '').trim(),
      q: String(req.query.q || '').trim(),
    };
    const { page, perPage } = parsePageParams(req.query, 12);

    const [{ data, pagination }, { routes, buses }] = await Promise.all([
      Trip.adminList({ ...filters, page, perPage }),
      loadFormOptions(),
    ]);

    const trips = data.map((t) => ({
      ...enrichTripForView(t),
      canDelete: ['draft', 'cancelled'].includes(t.status),
    }));

    res.render('trips/trip-admin/list', {
      layout: 'admin',
      title: 'Quản lý chuyến xe',
      trips,
      pagination,
      routes,
      buses,
      filters,
      statuses: Object.values(TRIP_STATUS_META),
    });
  },

  /**
   * Hiển thị form tạo chuyến xe mới.
   */
  async showCreate(_req, res) {
    const { routes, buses } = await loadFormOptions();
    const tomorrow = getTodayDateStr(1);

    res.render('trips/trip-admin/form', {
      layout: 'admin',
      title: 'Tạo chuyến xe mới',
      isEdit: false,
      routes,
      buses,
      trip: {
        departure_input: `${tomorrow}T08:00`,
        arrival_input: '',
        auto_populate_stops: true,
      },
    });
  },

  /**
   * Xử lý tạo chuyến xe mới.
   */
  async create(req, res) {
    try {
      const trip = await TripService.createTrip(req.body);
      req.flash('success', `Đã tạo chuyến xe #${trip.id} thành công!`);
      return res.redirect(`/admin/trips/${trip.id}`);
    } catch (err) {
      if (err.status && err.status < 500) {
        const { routes, buses } = await loadFormOptions();
        req.flash('danger', err.message);
        return res.status(err.status).render('trips/trip-admin/form', {
          layout: 'admin',
          title: 'Tạo chuyến xe mới',
          isEdit: false,
          routes,
          buses,
          trip: {
            route_id: req.body.route_id ? Number(req.body.route_id) : '',
            bus_id: req.body.bus_id ? Number(req.body.bus_id) : '',
            departure_input: req.body.departure_time || '',
            arrival_input: req.body.arrival_time || '',
            price: req.body.price || '',
            notes: req.body.notes || '',
            auto_populate_stops: Boolean(req.body.auto_populate_stops),
            publish_now: Boolean(req.body.publish_now),
          },
        });
      }
      throw err;
    }
  },

  /**
   * Hiển thị form lập lịch chuyến hàng loạt.
   */
  async showSchedule(_req, res) {
    const { routes, buses } = await loadFormOptions();
    const startDate = getTodayDateStr(1);
    const endDate = addDaysToDateStr(startDate, 6);

    res.render('trips/trip-admin/schedule', {
      layout: 'admin',
      title: 'Lập lịch chạy hàng loạt',
      routes,
      buses,
      values: {
        start_date: startDate,
        end_date: endDate,
        departure_times: '07:00, 14:00, 21:00',
        days_of_week: [0, 1, 2, 3, 4, 5, 6],
        publish_now: true,
      },
      weekdayOptions: [
        { value: 1, label: 'Thứ 2', checked: true },
        { value: 2, label: 'Thứ 3', checked: true },
        { value: 3, label: 'Thứ 4', checked: true },
        { value: 4, label: 'Thứ 5', checked: true },
        { value: 5, label: 'Thứ 6', checked: true },
        { value: 6, label: 'Thứ 7', checked: true },
        { value: 0, label: 'Chủ nhật', checked: true },
      ],
    });
  },

  /**
   * Xử lý lập lịch hàng loạt.
   */
  async schedule(req, res) {
    try {
      const result = await TripService.generateSchedules(req.body);
      if (result.createdCount === 0 && result.skippedCount > 0) {
        req.flash(
          'warning',
          `Không tạo được chuyến mới nào vì cả ${result.skippedCount} khung giờ đều bị trùng lịch xe.`,
        );
      } else if (result.skippedCount > 0) {
        req.flash(
          'warning',
          `Đã lập lịch ${result.createdCount} chuyến; bỏ qua ${result.skippedCount} khung giờ do trùng lịch xe.`,
        );
      } else {
        req.flash('success', `Đã lập lịch thành công ${result.createdCount} chuyến xe!`);
      }
      return res.redirect('/admin/trips');
    } catch (err) {
      if (err.status && err.status < 500) {
        const { routes, buses } = await loadFormOptions();
        const rawDays = Array.isArray(req.body.days_of_week)
          ? req.body.days_of_week
          : req.body.days_of_week !== undefined
            ? [req.body.days_of_week]
            : [];
        const selectedDays = new Set(rawDays.map((d) => Number(d)));

        req.flash('danger', err.message);
        return res.status(err.status).render('trips/trip-admin/schedule', {
          layout: 'admin',
          title: 'Lập lịch chạy hàng loạt',
          routes,
          buses,
          values: {
            route_id: req.body.route_id ? Number(req.body.route_id) : '',
            bus_id: req.body.bus_id ? Number(req.body.bus_id) : '',
            start_date: req.body.start_date || '',
            end_date: req.body.end_date || '',
            departure_times: req.body.departure_times || '',
            price: req.body.price || '',
            notes: req.body.notes || '',
            publish_now: Boolean(req.body.publish_now),
          },
          weekdayOptions: [
            { value: 1, label: 'Thứ 2', checked: selectedDays.has(1) },
            { value: 2, label: 'Thứ 3', checked: selectedDays.has(2) },
            { value: 3, label: 'Thứ 4', checked: selectedDays.has(3) },
            { value: 4, label: 'Thứ 5', checked: selectedDays.has(4) },
            { value: 5, label: 'Thứ 6', checked: selectedDays.has(5) },
            { value: 6, label: 'Thứ 7', checked: selectedDays.has(6) },
            { value: 0, label: 'Chủ nhật', checked: selectedDays.has(0) },
          ],
        });
      }
      throw err;
    }
  },

  /**
   * Trang chi tiết & điều hành chuyến xe (điểm dừng + vòng đời + sơ đồ ghế).
   */
  async detail(req, res) {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw createError(404, 'Không tìm thấy chuyến xe.');
    }

    const tripRaw = await Trip.findById(id);
    if (!tripRaw) {
      throw createError(404, 'Không tìm thấy chuyến xe.');
    }

    const [stopsRaw, stopCounts, originPoints, destPoints] = await Promise.all([
      TripStop.getByTripId(tripRaw.id),
      TripStop.countByType(tripRaw.id),
      PickupPoint.getByStationId(tripRaw.origin_station_id),
      PickupPoint.getByStationId(tripRaw.destination_station_id),
    ]);

    const trip = {
      ...enrichTripForView(tripRaw),
      canEdit: ['draft', 'active'].includes(tripRaw.status),
      canDelete: ['draft', 'cancelled'].includes(tripRaw.status),
    };

    const stops = stopsRaw.map((s) => ({
      ...s,
      stopTypeMeta: STOP_TYPE_LABELS[s.stop_type] || STOP_TYPE_LABELS.pickup,
    }));

    const allowedTransitions = (TripService.ALLOWED_TRANSITIONS[trip.status] || []).map((next) => ({
      status: next,
      ...STATUS_ACTIONS_META[next],
    }));

    const availablePoints = [
      ...originPoints.map((p) => ({ ...p, stationGroup: `Bến đi: ${trip.origin_station_name}` })),
      ...destPoints.map((p) => ({
        ...p,
        stationGroup: `Bến đến: ${trip.destination_station_name}`,
      })),
    ];

    const checklist = {
      hasBus: Boolean(trip.bus_id),
      hasPickupStop: stopCounts.pickupCount >= 1,
      hasDropoffStop: stopCounts.dropoffCount >= 1,
      readyToPublish:
        Boolean(trip.bus_id) && stopCounts.pickupCount >= 1 && stopCounts.dropoffCount >= 1,
    };

    const seatDecks = buildSeatDeckViewModel(tripRaw.layout_data);

    res.render('trips/trip-admin/detail', {
      layout: 'admin',
      title: `Chuyến #${trip.id}: ${trip.route_name}`,
      trip,
      stops,
      availablePoints,
      allowedTransitions,
      checklist,
      seatDecks,
      nextStopOrder: stops.length + 1,
      defaultStopTimeInput: toDateTimeLocalInput(trip.departure_time),
    });
  },

  /**
   * Hiển thị form chỉnh sửa chuyến xe.
   */
  async showEdit(req, res) {
    const id = Number(req.params.id);
    const trip = await Trip.findById(id);
    if (!trip) throw createError(404, 'Không tìm thấy chuyến xe.');

    if (['completed', 'cancelled'].includes(trip.status)) {
      req.flash('warning', 'Không thể chỉnh sửa chuyến đã hoàn thành hoặc đã hủy.');
      return res.redirect(`/admin/trips/${trip.id}`);
    }

    const { routes, buses } = await loadFormOptions();

    res.render('trips/trip-admin/form', {
      layout: 'admin',
      title: `Chỉnh sửa chuyến #${trip.id}`,
      isEdit: true,
      routes,
      buses,
      trip: {
        ...trip,
        departure_input: toDateTimeLocalInput(trip.departure_time),
        arrival_input: toDateTimeLocalInput(trip.arrival_time),
      },
    });
  },

  /**
   * Xử lý cập nhật chuyến xe.
   */
  async update(req, res) {
    const id = Number(req.params.id);
    try {
      await TripService.updateTrip(id, req.body);
      req.flash('success', `Đã cập nhật chuyến xe #${id}!`);
      return res.redirect(`/admin/trips/${id}`);
    } catch (err) {
      if (err.status && err.status < 500 && err.status !== 404) {
        const { routes, buses } = await loadFormOptions();
        req.flash('danger', err.message);
        return res.status(err.status).render('trips/trip-admin/form', {
          layout: 'admin',
          title: `Chỉnh sửa chuyến #${id}`,
          isEdit: true,
          routes,
          buses,
          trip: {
            id,
            route_id: req.body.route_id ? Number(req.body.route_id) : '',
            bus_id: req.body.bus_id ? Number(req.body.bus_id) : '',
            departure_input: req.body.departure_time || '',
            arrival_input: req.body.arrival_time || '',
            price: req.body.price || '',
            notes: req.body.notes || '',
          },
        });
      }
      throw err;
    }
  },

  /**
   * Chuyển đổi trạng thái vòng đời chuyến xe.
   */
  async changeStatus(req, res) {
    const id = Number(req.params.id);
    const nextStatus = String(req.body.status || '').trim();
    try {
      await TripService.transitionStatus(id, nextStatus);
      const label =
        (TRIP_STATUS_META[nextStatus] && TRIP_STATUS_META[nextStatus].label) || nextStatus;
      req.flash('success', `Đã chuyển trạng thái chuyến #${id} sang "${label}".`);
    } catch (err) {
      if (err.status && err.status < 500 && err.status !== 404) {
        req.flash('danger', err.message);
      } else {
        throw err;
      }
    }
    res.redirect(`/admin/trips/${id}`);
  },

  /**
   * Thêm điểm dừng đón/trả cho chuyến xe.
   */
  async addStop(req, res) {
    const id = Number(req.params.id);
    try {
      await TripService.addTripStop(id, req.body);
      req.flash('success', 'Đã thêm điểm dừng cho chuyến xe.');
    } catch (err) {
      if (err.status && err.status < 500 && err.status !== 404) {
        req.flash('danger', err.message);
      } else {
        throw err;
      }
    }
    res.redirect(`/admin/trips/${id}`);
  },

  /**
   * Tự động nạp các điểm đón/trả mặc định từ bến đầu và bến cuối.
   */
  async autoPopulateStops(req, res) {
    const id = Number(req.params.id);
    const addedCount = await TripService.autoPopulateStops(id);
    if (addedCount > 0) {
      req.flash('success', `Đã tự động thêm ${addedCount} điểm đón/trả mặc định.`);
    } else {
      req.flash('info', 'Tất cả điểm đón/trả mặc định của tuyến đã có trên chuyến.');
    }
    res.redirect(`/admin/trips/${id}`);
  },

  /**
   * Xóa một điểm dừng khỏi chuyến xe.
   */
  async deleteStop(req, res) {
    const id = Number(req.params.id);
    const stopId = Number(req.params.stopId);
    try {
      await TripService.removeTripStop(id, stopId);
      req.flash('success', 'Đã xóa điểm dừng khỏi chuyến.');
    } catch (err) {
      if (err.status && err.status < 500 && err.status !== 404) {
        req.flash('danger', err.message);
      } else {
        throw err;
      }
    }
    res.redirect(`/admin/trips/${id}`);
  },

  /**
   * Xóa chuyến xe (chỉ khi ở trạng thái draft hoặc cancelled).
   */
  async delete(req, res) {
    const id = Number(req.params.id);
    try {
      await TripService.deleteTrip(id);
      req.flash('success', `Đã xóa chuyến xe #${id}.`);
      return res.redirect('/admin/trips');
    } catch (err) {
      if (err.status && err.status < 500 && err.status !== 404) {
        req.flash('danger', err.message);
        return res.redirect(`/admin/trips/${id}`);
      }
      throw err;
    }
  },
};
