const createError = require('http-errors');
const db = require('../../../db/knex');
const Route = require('../../catalog/routes/routes.model');
const Bus = require('../../catalog/buses/buses.model');
const PickupPoint = require('../../catalog/pickup-points/pickup-points.model');
const Trip = require('./trips.model');
const TripStop = require('./trip-stops.model');
const { cancelForTrip } = require('../../bookings/booking.service');
const { occupiedBookings } = require('../../bookings/booking-availability');
const {
  VN_OFFSET,
  addDaysToDateStr,
  parseLocalDateTimeInput,
  parseJsonArray,
} = require('../utils/trip-formatters');

const ALLOWED_TRANSITIONS = {
  draft: ['active', 'cancelled'],
  active: ['departed', 'cancelled'],
  departed: ['completed'],
  completed: [],
  cancelled: [],
};

/**
 * Xây dựng danh sách điểm dừng mặc định từ các điểm đón của bến đi và điểm trả của bến đến.
 */
async function buildDefaultStopsForTrip(trip, route) {
  const [originPoints, destPoints] = await Promise.all([
    PickupPoint.getByStationId(route.origin_station_id),
    PickupPoint.getByStationId(route.destination_station_id),
  ]);

  const pickups = originPoints.filter((p) => p.point_type === 'pickup' || p.point_type === 'both');
  const dropoffs = destPoints.filter((p) => p.point_type === 'dropoff' || p.point_type === 'both');

  const depMs = new Date(trip.departure_time).getTime();
  const arrMs = new Date(trip.arrival_time).getTime();
  const items = [];
  let order = 1;

  pickups.forEach((point, idx) => {
    items.push({
      trip_id: trip.id,
      station_point_id: point.id,
      stop_type: 'pickup',
      stop_order: order,
      scheduled_time: new Date(depMs + idx * 15 * 60 * 1000),
      note: idx === 0 ? 'Điểm xuất phát chính' : 'Điểm đón theo tuyến',
    });
    order += 1;
  });

  dropoffs.forEach((point, idx) => {
    items.push({
      trip_id: trip.id,
      station_point_id: point.id,
      stop_type: 'dropoff',
      stop_order: order,
      scheduled_time: new Date(arrMs + idx * 15 * 60 * 1000),
      note: idx === 0 ? 'Điểm trả chính' : 'Điểm trả theo tuyến',
    });
    order += 1;
  });

  return items;
}

/**
 * Chuẩn hóa & kiểm tra dữ liệu tạo/sửa chuyến xe.
 */
async function validateTripPayload(payload) {
  const routeId = Number(payload.route_id);
  if (!routeId) {
    throw createError(422, 'Vui lòng chọn tuyến xe.');
  }

  const route = await Route.findById(routeId);
  if (!route) {
    throw createError(404, 'Tuyến xe không tồn tại.');
  }

  let busId = null;
  if (payload.bus_id) {
    busId = Number(payload.bus_id);
    const bus = await Bus.findById(busId);
    if (!bus) {
      throw createError(404, 'Xe khách không tồn tại.');
    }
    if (bus.status !== 'active') {
      throw createError(422, `Xe "${bus.plate_number}" hiện không ở trạng thái hoạt động.`);
    }
  }

  const departureTime = parseLocalDateTimeInput(payload.departure_time);
  if (!departureTime) {
    throw createError(422, 'Thời gian xuất bến không hợp lệ.');
  }

  let arrivalTime = parseLocalDateTimeInput(payload.arrival_time);
  if (!arrivalTime) {
    const durationMins = Number(route.duration_minutes) || 60;
    arrivalTime = new Date(departureTime.getTime() + durationMins * 60 * 1000);
  }

  if (arrivalTime <= departureTime) {
    throw createError(422, 'Thời gian đến dự kiến phải sau thời gian xuất bến.');
  }

  const price = Number(payload.price);
  if (Number.isNaN(price) || price <= 0) {
    throw createError(422, 'Giá vé phải lớn hơn 0 VND.');
  }

  return {
    route,
    bus_id: busId,
    departure_time: departureTime,
    arrival_time: arrivalTime,
    price,
    notes: payload.notes || null,
  };
}

async function lockBuses(trx, ids) {
  const busIds = [...new Set(ids.filter(Boolean))].sort((a, b) => a - b);
  if (!busIds.length) return new Map();
  const rows = await trx('buses').whereIn('id', busIds).orderBy('id').forUpdate();
  return new Map(rows.map((bus) => [bus.id, bus]));
}

function assertActiveBus(bus) {
  if (bus?.status !== 'active') throw createError(422, 'Cần chọn xe đang hoạt động.');
}

async function assertNoOverlap(trx, busId, departureTime, arrivalTime, excludeTripId) {
  const [conflict] = await Trip.findBusOverlaps(
    { busId, departureTime, arrivalTime, excludeTripId },
    trx,
  );
  if (conflict)
    throw createError(409, `Xe đã có lịch chạy chuyến #${conflict.id} bị trùng khung giờ.`);
}

function assertStopPair(stops) {
  const pickup = stops.find((stop) => stop.stop_type !== 'dropoff');
  if (
    !pickup ||
    !stops.some((stop) => stop.stop_type !== 'pickup' && stop.stop_order > pickup.stop_order)
  ) {
    throw createError(422, 'Chuyến cần có một điểm đón trước một điểm trả.');
  }
}

async function publishTrip(trx, trip, bus) {
  assertActiveBus(bus);
  assertStopPair(await TripStop.getByTripId(trip.id, trx));
  const tripDetails = await Trip.findById(trip.id, trx);
  const capacity = parseJsonArray(tripDetails.layout_data).filter(
    (seat) => seat.isActive !== false,
  ).length;
  if (!capacity) throw createError(422, 'Xe cần có sơ đồ ghế đang hoạt động.');
  await trx('trips').where({ id: trip.id }).update({ seat_capacity_at_publish: capacity });
  return Trip.updateStatus(trip.id, 'active', trx);
}

module.exports = {
  ALLOWED_TRANSITIONS,

  /**
   * Tạo chuyến xe đơn lẻ, tùy chọn tự nạp điểm đón/trả mặc định và mở bán ngay nếu đủ điều kiện.
   */
  async createTrip(payload) {
    const validated = await validateTripPayload(payload);
    const autoPopulate = Boolean(payload.auto_populate_stops);
    const publishNow = Boolean(payload.publish_now);

    return db.transaction(async (trx) => {
      const buses = await lockBuses(trx, [validated.bus_id]);
      const bus = buses.get(validated.bus_id);
      if (validated.bus_id) assertActiveBus(bus);
      await assertNoOverlap(
        trx,
        validated.bus_id,
        validated.departure_time,
        validated.arrival_time,
      );
      const trip = await Trip.create(
        {
          route_id: validated.route.id,
          bus_id: validated.bus_id,
          departure_time: validated.departure_time,
          arrival_time: validated.arrival_time,
          price: validated.price,
          status: 'draft',
          notes: validated.notes,
        },
        trx,
      );

      if (autoPopulate || publishNow) {
        const stopItems = await buildDefaultStopsForTrip(trip, validated.route);
        if (stopItems.length) {
          await TripStop.createMany(stopItems, trx);
        }
      }

      if (publishNow) return publishTrip(trx, trip, bus);

      return trip;
    });
  },

  /**
   * Cập nhật thông tin chuyến xe (chỉ cho phép sửa đầy đủ khi chuyến là draft hoặc active).
   */
  async updateTrip(tripId, payload) {
    const existing = await Trip.findById(tripId);
    if (!existing) {
      throw createError(404, 'Không tìm thấy chuyến xe.');
    }

    if (!['draft', 'active'].includes(existing.status)) {
      throw createError(422, 'Chỉ có thể chỉnh sửa chuyến nháp hoặc đang mở bán.');
    }

    const validated = await validateTripPayload(payload);

    if (existing.status === 'active' && !validated.bus_id) {
      throw createError(422, 'Chuyến đang mở bán không thể bỏ trống xe khách.');
    }

    return db.transaction(async (trx) => {
      const buses = await lockBuses(trx, [existing.bus_id, validated.bus_id]);
      const current = await trx('trips').where({ id: existing.id }).forUpdate().first();
      if (!current || current.status !== existing.status || current.bus_id !== existing.bus_id) {
        throw createError(409, 'Trạng thái chuyến vừa thay đổi. Vui lòng tải lại trang.');
      }
      const changesItinerary =
        current.route_id !== validated.route.id ||
        current.bus_id !== validated.bus_id ||
        current.departure_time.getTime() !== validated.departure_time.getTime() ||
        current.arrival_time.getTime() !== validated.arrival_time.getTime();
      if (
        changesItinerary &&
        (await occupiedBookings(trx('bookings').where('trip_id', current.id), new Date()).first(
          'id',
        ))
      ) {
        throw createError(
          409,
          'Chuyến đang có ghế được giữ hoặc đã đặt. Không thể đổi xe, tuyến hoặc giờ chạy.',
        );
      }
      const bus = buses.get(validated.bus_id);
      if (validated.bus_id) assertActiveBus(bus);
      await assertNoOverlap(
        trx,
        validated.bus_id,
        validated.departure_time,
        validated.arrival_time,
        current.id,
      );
      if (current.status === 'active' && current.bus_id !== validated.bus_id) {
        const layout = await trx('seat_layouts')
          .where({ id: bus.seat_layout_id })
          .first('layout_data');
        const capacity = parseJsonArray(layout?.layout_data).filter(
          (seat) => seat.isActive !== false,
        ).length;
        if (!capacity) throw createError(422, 'Xe cần có sơ đồ ghế đang hoạt động.');
        await trx('trips').where({ id: current.id }).update({ seat_capacity_at_publish: capacity });
      }
      return Trip.update(
        current.id,
        {
          route_id: validated.route.id,
          bus_id: validated.bus_id,
          departure_time: validated.departure_time,
          arrival_time: validated.arrival_time,
          price: validated.price,
          notes: validated.notes,
        },
        trx,
      );
    });
  },

  /**
   * Chuyển đổi trạng thái vòng đời chuyến theo đúng sơ đồ nghiệp vụ.
   */
  async transitionStatus(tripId, nextStatus) {
    const trip = await Trip.findById(tripId);
    if (!trip) {
      throw createError(404, 'Không tìm thấy chuyến xe.');
    }

    const allowed = ALLOWED_TRANSITIONS[trip.status] || [];
    if (!allowed.includes(nextStatus)) {
      throw createError(
        422,
        `Không thể chuyển trạng thái từ "${trip.status}" sang "${nextStatus}".`,
      );
    }

    return db.transaction(async (trx) => {
      const buses = nextStatus === 'active' ? await lockBuses(trx, [trip.bus_id]) : new Map();
      const current = await trx('trips').where({ id: trip.id }).forUpdate().first();
      if (!current || current.status !== trip.status || current.bus_id !== trip.bus_id) {
        throw createError(409, 'Trạng thái chuyến vừa thay đổi. Vui lòng tải lại trang.');
      }
      if (nextStatus === 'active') {
        await assertNoOverlap(
          trx,
          current.bus_id,
          current.departure_time,
          current.arrival_time,
          current.id,
        );
        return publishTrip(trx, current, buses.get(current.bus_id));
      }
      if (nextStatus === 'cancelled') await cancelForTrip(trx, trip.id);
      return Trip.updateStatus(trip.id, nextStatus, trx);
    });
  },

  /**
   * Lập lịch chuyến hàng loạt theo khoảng ngày, thứ trong tuần và các khung giờ xuất bến.
   */
  async generateSchedules(payload) {
    const routeId = Number(payload.route_id);
    const busId = Number(payload.bus_id);
    const startDate = (payload.start_date || '').trim();
    const endDate = (payload.end_date || '').trim();
    const price = Number(payload.price);
    const publishNow = Boolean(payload.publish_now);

    if (!routeId || !busId) {
      throw createError(422, 'Vui lòng chọn đầy đủ Tuyến xe và Xe khách.');
    }

    const [route, bus] = await Promise.all([Route.findById(routeId), Bus.findById(busId)]);
    if (!route) throw createError(404, 'Tuyến xe không tồn tại.');
    if (!bus) throw createError(404, 'Xe khách không tồn tại.');
    if (bus.status !== 'active') {
      throw createError(422, `Xe "${bus.plate_number}" hiện không hoạt động.`);
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      throw createError(422, 'Ngày bắt đầu và ngày kết thúc không hợp lệ.');
    }

    if (endDate < startDate) {
      throw createError(422, 'Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu.');
    }

    const startMs = new Date(`${startDate}T00:00:00Z`).getTime();
    const endMs = new Date(`${endDate}T00:00:00Z`).getTime();
    const totalDays = Math.floor((endMs - startMs) / (24 * 60 * 60 * 1000)) + 1;
    if (
      !Number.isFinite(totalDays) ||
      new Date(startMs).toISOString().slice(0, 10) !== startDate ||
      new Date(endMs).toISOString().slice(0, 10) !== endDate
    ) {
      throw createError(422, 'Khoảng ngày lập lịch không hợp lệ.');
    }
    if (totalDays > 60) {
      throw createError(422, 'Chỉ cho phép lập lịch tối đa 60 ngày mỗi lần.');
    }

    const rawDays = Array.isArray(payload.days_of_week)
      ? payload.days_of_week
      : payload.days_of_week !== undefined
        ? [payload.days_of_week]
        : [];
    const daysSet = new Set(
      rawDays.map((d) => Number(d)).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6),
    );
    if (!daysSet.size) {
      throw createError(422, 'Vui lòng chọn ít nhất một thứ trong tuần.');
    }

    const timeTokens = String(payload.departure_times || '')
      .split(/[\s,;]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    const validTimes = Array.from(
      new Set(timeTokens.filter((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t))),
    );
    if (!validTimes.length || timeTokens.some((time) => !validTimes.includes(time))) {
      throw createError(
        422,
        'Vui lòng nhập ít nhất một khung giờ hợp lệ (định dạng HH:mm, vd: 07:30, 14:00).',
      );
    }

    if (Number.isNaN(price) || price <= 0) {
      throw createError(422, 'Giá vé phải lớn hơn 0 VND.');
    }

    const durationMs = (Number(route.duration_minutes) || 60) * 60 * 1000;
    const sampleStops = await buildDefaultStopsForTrip(
      { id: 0, departure_time: new Date(), arrival_time: new Date(Date.now() + durationMs) },
      route,
    );
    const hasEnoughDefaultStops =
      sampleStops.some((s) => s.stop_type === 'pickup') &&
      sampleStops.some((s) => s.stop_type === 'dropoff');

    if (publishNow && !hasEnoughDefaultStops) {
      throw createError(
        422,
        'Tuyến này chưa có đủ điểm đón ở bến đi và điểm trả ở bến đến để tự động Mở bán. Hãy bỏ chọn "Mở bán ngay" hoặc thêm điểm đón/trả trước.',
      );
    }

    const createdTrips = [];
    const conflicts = [];

    await db.transaction(async (trx) => {
      const buses = await lockBuses(trx, [busId]);
      assertActiveBus(buses.get(busId));
      for (let offset = 0; offset < totalDays; offset += 1) {
        const currentDateStr = addDaysToDateStr(startDate, offset);
        const weekday = new Date(`${currentDateStr}T12:00:00${VN_OFFSET}`).getUTCDay();
        if (!daysSet.has(weekday)) continue;

        for (const timeStr of validTimes) {
          const departureTime = new Date(`${currentDateStr}T${timeStr}:00${VN_OFFSET}`);
          const arrivalTime = new Date(departureTime.getTime() + durationMs);

          const overlaps = await Trip.findBusOverlaps({ busId, departureTime, arrivalTime }, trx);
          if (overlaps.length) {
            conflicts.push({
              date: currentDateStr,
              time: timeStr,
              reason: `Trùng lịch với chuyến #${overlaps[0].id}`,
            });
            continue;
          }

          const trip = await Trip.create(
            {
              route_id: route.id,
              bus_id: bus.id,
              departure_time: departureTime,
              arrival_time: arrivalTime,
              price,
              status: 'draft',
              notes: payload.notes || null,
            },
            trx,
          );

          const stops = await buildDefaultStopsForTrip(trip, route);
          if (stops.length) {
            await TripStop.createMany(stops, trx);
          }

          createdTrips.push(publishNow ? await publishTrip(trx, trip, buses.get(busId)) : trip);
        }
      }
    });

    return {
      createdCount: createdTrips.length,
      skippedCount: conflicts.length,
      conflicts,
      createdTrips,
    };
  },

  /**
   * Tự động nạp các điểm đón/trả mặc định từ bến đi & bến đến cho chuyến.
   */
  async autoPopulateStops(tripId) {
    return db.transaction(async (trx) => {
      const trip = await trx('trips').where({ id: tripId }).forUpdate().first();
      if (!trip) throw createError(404, 'Không tìm thấy chuyến xe.');
      if (!['draft', 'active'].includes(trip.status))
        throw createError(409, 'Chuyến hiện chỉ cho xem điểm dừng.');

      const route = await Route.findById(trip.route_id);
      if (!route) throw createError(404, 'Không tìm thấy tuyến xe.');

      const existingStops = await TripStop.getByTripId(trip.id, trx);
      const existingKeys = new Set(
        existingStops.map((s) => `${s.station_point_id}:${s.stop_type}`),
      );

      const defaults = await buildDefaultStopsForTrip(trip, route);
      let nextOrder = existingStops.reduce((max, s) => Math.max(max, s.stop_order), 0) + 1;

      const toInsert = defaults
        .filter((item) => !existingKeys.has(`${item.station_point_id}:${item.stop_type}`))
        .map((item) => {
          const mapped = { ...item, stop_order: nextOrder };
          nextOrder += 1;
          return mapped;
        });

      if (toInsert.length) {
        await TripStop.createMany(toInsert, trx);
      }

      return toInsert.length;
    });
  },

  /**
   * Thêm 1 điểm dừng mới cho chuyến xe.
   */
  async addTripStop(tripId, payload) {
    return db.transaction(async (trx) => {
      const trip = await trx('trips').where({ id: tripId }).forUpdate().first();
      if (!trip) throw createError(404, 'Không tìm thấy chuyến xe.');
      if (!['draft', 'active'].includes(trip.status))
        throw createError(409, 'Chuyến hiện chỉ cho xem điểm dừng.');

      const stationPointId = Number(payload.station_point_id);
      const stopType = payload.stop_type || 'pickup';
      if (!stationPointId) {
        throw createError(422, 'Vui lòng chọn điểm đón/trả.');
      }
      if (!['pickup', 'dropoff', 'both'].includes(stopType)) {
        throw createError(422, 'Loại điểm dừng không hợp lệ.');
      }

      const point = await PickupPoint.findById(stationPointId);
      if (!point) {
        throw createError(404, 'Điểm đón/trả không tồn tại.');
      }

      const duplicate = await TripStop.findDuplicate(trip.id, stationPointId, stopType, trx);
      if (duplicate) {
        throw createError(409, 'Điểm dừng với loại hình này đã có trên chuyến.');
      }

      let scheduledTime = null;
      if (payload.scheduled_time) {
        scheduledTime = parseLocalDateTimeInput(payload.scheduled_time);
        if (!scheduledTime) {
          throw createError(422, 'Thời gian dự kiến tại điểm dừng không hợp lệ.');
        }
      }

      return TripStop.create(
        {
          trip_id: trip.id,
          station_point_id: stationPointId,
          stop_type: stopType,
          stop_order: Number(payload.stop_order) || 1,
          scheduled_time: scheduledTime,
          note: payload.note,
        },
        trx,
      );
    });
  },

  /**
   * Xóa 1 điểm dừng khỏi chuyến xe (kiểm tra an toàn nếu chuyến đang mở bán).
   */
  async removeTripStop(tripId, stopId) {
    return db.transaction(async (trx) => {
      const trip = await trx('trips').where({ id: tripId }).forUpdate().first();
      if (!trip) throw createError(404, 'Không tìm thấy chuyến xe.');

      const stop = await TripStop.findById(stopId, trx);
      if (!stop || stop.trip_id !== trip.id) {
        throw createError(404, 'Không tìm thấy điểm dừng trên chuyến này.');
      }

      const relatedBookings = trx('bookings')
        .where('trip_id', trip.id)
        .where((query) => {
          query.where('pickup_stop_id', stop.id).orWhere('dropoff_stop_id', stop.id);
        });
      if (await occupiedBookings(relatedBookings, new Date()).first('id')) {
        throw createError(409, 'Điểm dừng đã được chọn trong đơn đặt vé còn hiệu lực.');
      }

      if (!['draft', 'active'].includes(trip.status)) {
        throw createError(409, 'Chuyến hiện chỉ cho xem điểm dừng.');
      }
      if (trip.status === 'active') {
        const stops = await TripStop.getByTripId(tripId, trx);
        assertStopPair(stops.filter(({ id }) => id !== stop.id));
      }

      return TripStop.delete(stop.id, trx);
    });
  },

  /**
   * Xóa chuyến xe (chỉ cho phép khi đang ở trạng thái Nháp hoặc Đã hủy).
   */
  async deleteTrip(tripId) {
    const trip = await Trip.findById(tripId);
    if (!trip) throw createError(404, 'Không tìm thấy chuyến xe.');

    if (!['draft', 'cancelled'].includes(trip.status)) {
      throw createError(422, 'Chỉ có thể xóa chuyến xe ở trạng thái "Nháp" hoặc "Đã hủy".');
    }

    if (await db('bookings').where('trip_id', trip.id).first('id')) {
      throw createError(409, 'Chuyến đã có lịch sử đặt vé và cần được giữ lại.');
    }
    return Trip.delete(trip.id);
  },
};
