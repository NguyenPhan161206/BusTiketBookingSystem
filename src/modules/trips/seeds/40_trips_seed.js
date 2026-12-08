/**
 * Seed dữ liệu mẫu cho Module Trips (Thành viên 3)
 * Số hiệu: 40_trips_seed.js (Quy ước TV3: 40-59)
 * Seed idempotent: xóa dữ liệu cũ của trip_stops & trips trước khi tạo lại.
 */
const Station = require('../../catalog/stations/stations.model');
const PickupPoint = require('../../catalog/pickup-points/pickup-points.model');
const Route = require('../../catalog/routes/routes.model');
const Bus = require('../../catalog/buses/buses.model');
const { parseJsonArray } = require('../utils/trip-formatters');

const VN_OFFSET = '+07:00';

/**
 * Lấy chuỗi YYYY-MM-DD tại múi giờ Việt Nam cộng thêm offsetDays ngày.
 */
function getVnDateString(offsetDays = 0) {
  const now = new Date();
  const vnNow = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  vnNow.setUTCDate(vnNow.getUTCDate() + offsetDays);
  return vnNow.toISOString().slice(0, 10);
}

/**
 * Tạo Date theo giờ Việt Nam (+07:00).
 */
function makeVnDate(offsetDays, hour, minute = 0) {
  const dateStr = getVnDateString(offsetDays);
  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  return new Date(`${dateStr}T${hh}:${mm}:00${VN_OFFSET}`);
}

/**
 * Đảm bảo mọi bến đầu/cuối của tuyến đều có ít nhất 1 điểm đón/trả qua model PickupPoint.
 */
async function ensureStationPointsMap(routes) {
  const stationIds = new Set();
  routes.forEach((r) => {
    stationIds.add(r.origin_station_id);
    stationIds.add(r.destination_station_id);
  });

  const pointsByStation = {};
  for (const stationId of stationIds) {
    let points = await PickupPoint.getByStationId(stationId);
    if (!points.length) {
      const station = await Station.findById(stationId);
      if (station) {
        const created = await PickupPoint.create({
          station_id: station.id,
          name: `Cổng chính ${station.name}`,
          address: station.address,
          point_type: 'both',
          status: 'active',
        });
        points = [created];
      }
    }
    pointsByStation[stationId] = points;
  }

  return pointsByStation;
}

/**
 * Tạo danh sách điểm dừng mặc định cho một chuyến dựa trên điểm của bến đầu & bến cuối.
 */
function buildStopsForTrip(trip, route, pointsByStation) {
  const stops = [];
  const originPoints = (pointsByStation[route.origin_station_id] || []).filter(
    (p) => p.point_type === 'pickup' || p.point_type === 'both',
  );
  const destPoints = (pointsByStation[route.destination_station_id] || []).filter(
    (p) => p.point_type === 'dropoff' || p.point_type === 'both',
  );

  let order = 1;
  const depMs = new Date(trip.departure_time).getTime();
  const arrMs = new Date(trip.arrival_time).getTime();

  originPoints.slice(0, 3).forEach((point, index) => {
    stops.push({
      trip_id: trip.id,
      station_point_id: point.id,
      stop_type: 'pickup',
      stop_order: order,
      scheduled_time: new Date(depMs + index * 15 * 60 * 1000),
      note: index === 0 ? 'Điểm xuất phát chính' : 'Điểm đón dọc đường',
    });
    order += 1;
  });

  destPoints.slice(0, 2).forEach((point, index) => {
    stops.push({
      trip_id: trip.id,
      station_point_id: point.id,
      stop_type: 'dropoff',
      stop_order: order,
      scheduled_time: new Date(arrMs + index * 15 * 60 * 1000),
      note: index === 0 ? 'Điểm trả chính tại bến' : 'Điểm trả trung tâm',
    });
    order += 1;
  });

  return stops;
}

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.seed = async function (knex) {
  await knex('trip_stops').del();
  await knex('trips').del();

  await knex.raw('ALTER SEQUENCE IF EXISTS trips_id_seq RESTART WITH 1');
  await knex.raw('ALTER SEQUENCE IF EXISTS trip_stops_id_seq RESTART WITH 1');

  const routes = await Route.getAllActive();
  const buses = await Bus.getAllActive();
  const layouts = await knex('seat_layouts').select('id', 'layout_data');
  const capacities = new Map(
    layouts.map((layout) => [
      layout.id,
      parseJsonArray(layout.layout_data).filter((seat) => seat.isActive !== false).length,
    ]),
  );

  if (!routes.length || !buses.length) {
    return;
  }

  const routeByName = {};
  routes.forEach((r) => {
    routeByName[r.name] = r;
  });

  const busByPlate = {};
  buses.forEach((b) => {
    busByPlate[b.plate_number] = b;
  });

  const pointsByStation = await ensureStationPointsMap(routes);

  const sgDl = routeByName['Sài Gòn - Đà Lạt'] || routes[0];
  const dlSg = routeByName['Đà Lạt - Sài Gòn'] || routes[0];
  const sgNt = routeByName['Sài Gòn - Nha Trang'] || routes[0];
  const hnSp = routeByName['Hà Nội - Sa Pa'] || routes[0];

  const busSleeper = busByPlate['51B-234.56'] || buses[0];
  const busLimousine = busByPlate['51B-345.67'] || buses[0];
  const busNorth = busByPlate['29B-890.12'] || buses[0];

  const now = new Date();
  const tripPayloads = [];

  const pushTrip = ({ route, bus, offsetDays, hour, minute = 0, price, status, notes }) => {
    if (!route || !bus) return;
    const departure = makeVnDate(offsetDays, hour, minute);
    const durationMs = (Number(route.duration_minutes) || 360) * 60 * 1000;
    const arrival = new Date(departure.getTime() + durationMs);

    if (status === 'active' && departure <= now) {
      return;
    }

    tripPayloads.push({
      route_id: route.id,
      bus_id: bus.id,
      seat_capacity_at_publish:
        status === 'draft' ? null : capacities.get(bus.seat_layout_id) || null,
      departure_time: departure,
      arrival_time: arrival,
      price: price || route.base_price,
      status,
      notes: notes || null,
      _route: route,
    });
  };

  // 1. Chuyến mẫu đã hoàn thành (hôm qua) để demo vòng đời ở Admin
  pushTrip({
    route: sgDl,
    bus: busSleeper,
    offsetDays: -1,
    hour: 7,
    minute: 0,
    price: sgDl.base_price,
    status: 'completed',
    notes: 'Chuyến đã hoàn thành hành trình ngày hôm qua',
  });

  // 2. Chuyến sắp khởi hành hôm nay (nếu còn khung giờ trong ngày) và 7 ngày tới
  for (let d = 0; d <= 7; d += 1) {
    // Xe giường nằm Express 01: Sài Gòn <-> Đà Lạt hàng ngày
    pushTrip({
      route: sgDl,
      bus: busSleeper,
      offsetDays: d,
      hour: 6,
      minute: 30,
      price: sgDl.base_price,
      status: 'active',
      notes: 'Chuyến sáng sớm đi Đà Lạt, có xe trung chuyển nội thành',
    });

    pushTrip({
      route: dlSg,
      bus: busSleeper,
      offsetDays: d,
      hour: 14,
      minute: 0,
      price: dlSg.base_price,
      status: 'active',
      notes: 'Chuyến chiều Đà Lạt về TP. Hồ Chí Minh',
    });

    // Xe Limousine 02: ngày chẵn chạy Sài Gòn <-> Đà Lạt VIP, ngày lẻ chạy Sài Gòn -> Nha Trang
    if (d % 2 === 0) {
      pushTrip({
        route: sgDl,
        bus: busLimousine,
        offsetDays: d,
        hour: 9,
        minute: 0,
        price: Math.round((sgDl.base_price || 320000) * 1.25),
        status: 'active',
        notes: 'Xe Limousine 22 phòng VIP có ghế massage & màn hình riêng',
      });

      pushTrip({
        route: dlSg,
        bus: busLimousine,
        offsetDays: d,
        hour: 19,
        minute: 0,
        price: Math.round((dlSg.base_price || 320000) * 1.25),
        status: 'active',
        notes: 'Chuyến tối Limousine giường phòng cao cấp',
      });
    } else {
      pushTrip({
        route: sgNt,
        bus: busLimousine,
        offsetDays: d,
        hour: 8,
        minute: 0,
        price: Math.round((sgNt.base_price || 350000) * 1.2),
        status: 'active',
        notes: 'Limousine VIP Sài Gòn - Nha Trang chạy cao tốc',
      });

      pushTrip({
        route: sgNt,
        bus: busLimousine,
        offsetDays: d,
        hour: 21,
        minute: 0,
        price: Math.round((sgNt.base_price || 350000) * 1.2),
        status: 'active',
        notes: 'Chuyến đêm Limousine VIP nghỉ ngơi xuyên đêm tới Nha Trang',
      });
    }

    // Xe Tây Bắc Express 01: Hà Nội - Sa Pa hàng ngày (sáng + đêm)
    pushTrip({
      route: hnSp,
      bus: busNorth,
      offsetDays: d,
      hour: 7,
      minute: 30,
      price: hnSp.base_price,
      status: 'active',
      notes: 'Chuyến sáng cao tốc Nội Bài - Lào Cai đi Sa Pa',
    });

    pushTrip({
      route: hnSp,
      bus: busNorth,
      offsetDays: d,
      hour: 22,
      minute: 0,
      price: hnSp.base_price,
      status: 'active',
      notes: 'Chuyến đêm giường nằm êm ái tới Sa Pa sáng sớm',
    });
  }

  // 3. Chuyến nháp (draft) để demo điều kiện mở bán trong Admin (không trùng giờ xe)
  pushTrip({
    route: sgNt,
    bus: busSleeper,
    offsetDays: 8,
    hour: 5,
    minute: 0,
    price: sgNt.base_price,
    status: 'draft',
    notes: 'Chuyến dự kiến tăng cường cuối tuần (chờ kiểm tra trước khi mở bán)',
  });

  if (!tripPayloads.length) {
    return;
  }

  const rowsToInsert = tripPayloads.map(({ _route, ...rest }) => rest);
  const insertedTrips = await knex('trips').insert(rowsToInsert).returning('*');

  const allStops = [];
  insertedTrips.forEach((trip, idx) => {
    const route = tripPayloads[idx]._route;
    const stops = buildStopsForTrip(trip, route, pointsByStation);
    allStops.push(...stops);
  });

  if (allStops.length) {
    await knex('trip_stops').insert(allStops);
  }
};
