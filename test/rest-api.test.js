const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');

test('25 REST API qua HTTP và PostgreSQL', async (t) => {
  assert.match(process.env.DB_NAME || '', /_test$/, 'Cần database riêng có hậu tố _test.');
  process.env.NODE_ENV = 'test';
  process.env.COOKIE_SECURE = 'false';

  const app = require('../src/app');
  const db = require('../src/db/knex');
  const spec = require('../src/config/swagger');
  const {
    toDateTimeLocalInput,
    getTodayDateStr,
  } = require('../src/modules/trips/utils/trip-formatters');
  const fixtures = { users: [], routes: [], trips: [] };
  let server;
  t.after(async () => {
    if (server?.listening) await new Promise((resolve) => server.close(resolve));
    try {
      if (fixtures.trips.length) {
        await db('bookings').whereIn('trip_id', fixtures.trips).del();
        await db('trips').whereIn('id', fixtures.trips).del();
      }
      if (fixtures.routes.length) await db('routes').whereIn('id', fixtures.routes).del();
      if (fixtures.users.length) await db('users').whereIn('id', fixtures.users).del();
    } finally {
      await db.destroy();
    }
  });

  await db.migrate.latest();
  if (!(await db('trips').first('id'))) await db.seed.run();
  const template = await db('trips as trip')
    .join('routes as route', 'route.id', 'trip.route_id')
    .where({ 'trip.status': 'active', 'route.status': 'active' })
    .whereNotNull('trip.bus_id')
    .first('trip.route_id', 'trip.bus_id');
  assert.ok(template);
  const allStations = await db('stations').where({ status: 'active' }).orderBy('id');
  const usedPairs = new Set(
    (await db('routes').select('origin_station_id', 'destination_station_id')).map(
      (row) => row.origin_station_id + '/' + row.destination_station_id,
    ),
  );
  const pair = allStations.flatMap((a) =>
    allStations
      .filter((b) => a.id !== b.id && !usedPairs.has(a.id + '/' + b.id))
      .map((b) => [a.id, b.id]),
  )[0];
  assert.ok(pair);
  const suffix = randomUUID().slice(0, 8);
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;

  function client() {
    let cookie;
    let token;
    async function request(method, path, body, status, { csrf = true } = {}) {
      const headers = { accept: 'application/json' };
      if (cookie) headers.cookie = cookie;
      if (token && csrf) headers['x-csrf-token'] = token;
      if (body !== undefined) headers['content-type'] = 'application/json';
      const response = await fetch(origin + path, {
        method,
        headers,
        body: JSON.stringify(body),
        redirect: 'manual',
      });
      for (const entry of response.headers.getSetCookie()) {
        if (entry.startsWith('bts.sid=')) cookie = entry.split(';', 1)[0];
      }
      const result = await response.json();
      assert.equal(response.status, status, method + ' ' + path + ' ' + JSON.stringify(result));
      assert.equal(result.success, status < 400);
      if (result.data?.csrfToken) token = result.data.csrfToken;
      return result.data;
    }
    return request;
  }
  const admin = client();
  const customer = client();
  const visitor = client();
  const other = client();
  const demoCredentials = (role) => ({
    email: role + '@busticket.local',
    password: role.slice(0, 1).toUpperCase() + role.slice(1) + '@123',
  });

  async function login(request, role) {
    await request('GET', '/api/auth/csrf', undefined, 200);
    return request('POST', '/api/auth/login', demoCredentials(role), 200);
  }

  const done = new Set();
  async function endpoint(id, label, success, failure) {
    const code = String(id).padStart(2, '0');
    await t.test(code + ' ' + label + ' — thành công', success);
    await t.test(code + ' ' + label + ' — lỗi', failure);
    done.add('projectApi' + code);
  }

  let adminId;
  await endpoint(
    21,
    'Đăng nhập',
    async () => {
      adminId = (await login(admin, 'admin')).user.id;
      await login(customer, 'customer');
    },
    async () => {
      await visitor('GET', '/api/auth/csrf', undefined, 200);
      await visitor(
        'POST',
        '/api/auth/login',
        { ...demoCredentials('admin'), password: 'wrong' },
        401,
      );
      await visitor('POST', '/api/auth/login', demoCredentials('admin'), 403, { csrf: false });
    },
  );

  let user;
  await endpoint(
    3,
    'Tạo tài khoản',
    async () => {
      user = await admin(
        'POST',
        '/api/users',
        {
          fullName: 'Khách REST ' + suffix,
          email: 'rest-' + suffix + '@example.test',
          password: 'MatKhauDemo',
          role: 'customer',
        },
        201,
      );
      fixtures.users.push(user.id);
      assert.equal(Object.hasOwn(user, 'password_hash'), false);
      await other('GET', '/api/auth/csrf', undefined, 200);
      await other('POST', '/api/auth/login', { email: user.email, password: 'MatKhauDemo' }, 200);
    },
    async () => {
      await admin(
        'POST',
        '/api/users',
        { fullName: 'Email trùng', email: user.email, password: 'MatKhauDemo' },
        409,
      );
    },
  );
  await endpoint(
    1,
    'Liệt kê tài khoản',
    async () => {
      const result = await admin('GET', '/api/users?sort=name&search=' + suffix, undefined, 200);
      assert.equal(result.items[0].id, user.id);
    },
    () => customer('GET', '/api/users', undefined, 403),
  );
  await endpoint(
    2,
    'Chi tiết tài khoản',
    async () => {
      assert.equal((await admin('GET', '/api/users/' + user.id, undefined, 200)).email, user.email);
    },
    () => admin('GET', '/api/users/2147483647', undefined, 404),
  );
  await endpoint(
    4,
    'Sửa tài khoản',
    async () => {
      assert.equal(
        (await admin('PUT', '/api/users/' + user.id, { phone: '0900000001' }, 200)).phone,
        '0900000001',
      );
    },
    () => admin('PUT', '/api/users/' + user.id, { role: 'demo' }, 400),
  );

  const routeBody = {
    name: 'Tuyến REST ' + suffix,
    origin_station_id: pair[0],
    destination_station_id: pair[1],
    base_price: 230000,
  };
  let route;
  await endpoint(
    8,
    'Tạo tuyến',
    async () => {
      route = await admin('POST', '/api/routes', routeBody, 201);
      fixtures.routes.push(route.id);
    },
    () => admin('POST', '/api/routes', routeBody, 409),
  );
  await endpoint(
    6,
    'Liệt kê tuyến',
    async () => {
      const result = await admin('GET', '/api/routes?status=all&q=' + suffix, undefined, 200);
      assert.equal(result.items[0].id, route.id);
      assert.ok(Array.isArray(await visitor('GET', '/api/routes', undefined, 200)));
    },
    () => visitor('GET', '/api/routes?page=-1', undefined, 400),
  );
  await endpoint(
    7,
    'Chi tiết tuyến',
    async () => {
      assert.equal((await visitor('GET', '/api/routes/' + route.id, undefined, 200)).id, route.id);
    },
    () => visitor('GET', '/api/routes/2147483647', undefined, 404),
  );
  await endpoint(
    9,
    'Sửa tuyến',
    async () => {
      assert.equal(
        (await admin('PUT', '/api/routes/' + route.id, { base_price: 250000 }, 200)).base_price,
        250000,
      );
    },
    () => admin('PUT', '/api/routes/' + route.id, { base_price: -1 }, 400),
  );
  await endpoint(
    10,
    'Xóa tuyến',
    () => admin('DELETE', '/api/routes/' + route.id, undefined, 200),
    () => admin('DELETE', '/api/routes/' + template.route_id, undefined, 409),
  );

  const hours = 3600000;
  const departs = new Date(Date.now() + 1440 * hours);
  const departure = toDateTimeLocalInput(departs);
  const tripBody = {
    route_id: template.route_id,
    bus_id: template.bus_id,
    departure_time: departure,
    price: 230000,
  };
  let trip;
  await endpoint(
    13,
    'Tạo chuyến',
    async () => {
      trip = await admin('POST', '/api/trips', tripBody, 201);
      fixtures.trips.push(trip.id);
      assert.equal(trip.status, 'draft');
    },
    () => admin('POST', '/api/trips', tripBody, 409),
  );
  let details;
  await endpoint(
    12,
    'Chi tiết chuyến',
    async () => {
      details = await admin('GET', '/api/trips/' + trip.id, undefined, 200);
      assert.ok(details.stops.length > 1);
    },
    () => visitor('GET', '/api/trips/' + trip.id, undefined, 404),
  );
  await endpoint(
    14,
    'Sửa và mở bán',
    async () => {
      const opened = await admin('PUT', '/api/trips/' + trip.id, { status: 'active' }, 200);
      assert.ok(opened.seat_capacity_at_publish > 0);
    },
    () => admin('PUT', '/api/trips/' + trip.id, { status: 'draft' }, 409),
  );
  await endpoint(
    11,
    'Tìm chuyến',
    async () => {
      const result = await visitor(
        'GET',
        '/api/trips/search?date=' + departure.slice(0, 10) + '&view=cards',
        undefined,
        200,
      );
      assert.ok(result.trips.some((item) => item.id === trip.id));
      assert.match(result.html, /tripsResultsContainer/);
    },
    () => visitor('GET', '/api/trips/search?date=2027-02-30', undefined, 400),
  );
  await endpoint(
    15,
    'Xóa chuyến',
    async () => {
      const disposable = await admin(
        'POST',
        '/api/trips',
        {
          ...tripBody,
          departure_time: toDateTimeLocalInput(new Date(departs.getTime() + 24 * hours)),
        },
        201,
      );
      fixtures.trips.push(disposable.id);
      await admin('DELETE', '/api/trips/' + disposable.id, undefined, 200);
    },
    () => admin('DELETE', '/api/trips/' + trip.id, undefined, 409),
  );

  const seatCodes = details.seatDecks
    .flatMap((deck) => deck.seats)
    .filter((seat) => seat.isAvailable)
    .slice(0, 2)
    .map((seat) => seat.code);
  assert.equal(seatCodes.length, 2);
  const hold = { tripId: trip.id, seatCodes };
  let booking;
  await endpoint(
    18,
    'Giữ ghế',
    async () => {
      const outcomes = await Promise.allSettled([
        customer('POST', '/api/bookings', hold, 201),
        other('POST', '/api/bookings', hold, 201),
      ]);
      const winners = outcomes.filter((outcome) => outcome.status === 'fulfilled');
      assert.equal(winners.length, 1);
      assert.match(outcomes.find((outcome) => outcome.status === 'rejected').reason.message, /409/);
      booking = winners[0].value;
    },
    () => visitor('POST', '/api/bookings', hold, 401),
  );
  const ownerId = (await db('bookings').where({ code: booking.code }).first('user_id')).user_id;
  const owner = ownerId === user.id ? other : customer;
  const outsider = owner === other ? customer : other;
  const bookingPath = '/api/bookings/' + booking.code;

  await endpoint(
    16,
    'Liệt kê đơn',
    async () => {
      const result = await owner('GET', '/api/bookings?code=' + booking.code, undefined, 200);
      assert.equal(result.items[0].code, booking.code);
      const otherResult = await outsider(
        'GET',
        '/api/bookings?code=' + booking.code,
        undefined,
        200,
      );
      assert.equal(otherResult.items.length, 0);
    },
    () => visitor('GET', '/api/bookings', undefined, 401),
  );
  await endpoint(
    17,
    'Chi tiết đơn',
    async () => {
      assert.equal((await owner('GET', bookingPath, undefined, 200)).seats.length, 2);
      assert.equal((await admin('GET', bookingPath, undefined, 200)).code, booking.code);
    },
    () => outsider('GET', bookingPath, undefined, 404),
  );
  const checkout = {
    action: 'checkout',
    pickupStopId: details.stops.find((stop) => stop.stop_type === 'pickup').id,
    dropoffStopId: details.stops.find((stop) => stop.stop_type === 'dropoff').id,
    passengerNames: ['Khách thứ nhất', 'Khách thứ hai'],
    contactName: 'Khách mẫu',
    contactPhone: '0900000000',
    contactEmail: 'booking@example.test',
  };
  const payment = { action: 'pay', outcome: 'success' };
  await endpoint(
    19,
    'Cập nhật và thanh toán',
    async () => {
      await owner('PUT', bookingPath, checkout, 200);
      await owner('PUT', bookingPath, { action: 'pay', outcome: 'failure' }, 409);
      assert.equal((await owner('PUT', bookingPath, payment, 200)).status, 'paid');
      const repeated = await owner('PUT', bookingPath, payment, 200);
      assert.equal(repeated.payments.filter((row) => row.kind === 'charge').length, 1);
      assert.ok(repeated.seats.every((seat) => seat.ticket_token));
    },
    () => outsider('PUT', bookingPath, payment, 404),
  );
  await endpoint(
    20,
    'Hủy và hoàn tiền',
    async () => {
      assert.equal((await owner('DELETE', bookingPath, undefined, 200)).status, 'cancelled');
      assert.equal(
        (await owner('DELETE', bookingPath, undefined, 200)).payments.filter(
          (row) => row.kind === 'refund',
        ).length,
        1,
      );
    },
    () => outsider('DELETE', bookingPath, undefined, 404),
  );

  const reportQuery =
    '?routeId=' + trip.route_id + '&from=' + getTodayDateStr() + '&to=' + getTodayDateStr();
  await endpoint(
    23,
    'Doanh thu',
    async () => {
      const result = await admin('GET', '/api/reports/revenue' + reportQuery, undefined, 200);
      assert.ok(result.total.collected >= 460000);
      assert.ok(result.total.refunded >= 460000);
      assert.equal(result.total.net, result.total.collected - result.total.refunded);
    },
    () => customer('GET', '/api/reports/revenue', undefined, 403),
  );
  await endpoint(
    24,
    'Lấp đầy',
    async () => {
      const day = departure.slice(0, 10);
      const result = await admin(
        'GET',
        '/api/reports/occupancy?from=' + day + '&to=' + day + '&routeId=' + trip.route_id,
        undefined,
        200,
      );
      assert.ok(result.total.capacity > 0);
      assert.equal(result.total.occupied, 0);
    },
    () => admin('GET', '/api/reports/occupancy?routeId=wrong', undefined, 400),
  );
  await endpoint(
    25,
    'Chi tiêu của khách',
    async () => {
      const result = await admin(
        'GET',
        '/api/reports/customers' + reportQuery + '&limit=100',
        undefined,
        200,
      );
      assert.ok(
        result.items.some((row) => row.id === ownerId && row.orders >= 1 && row.seats >= 2),
      );
    },
    () => admin('GET', '/api/reports/customers?limit=0', undefined, 400),
  );
  await endpoint(
    5,
    'Vô hiệu hóa tài khoản',
    async () => {
      assert.equal(
        (await admin('DELETE', '/api/users/' + user.id, undefined, 200)).is_active,
        false,
      );
      await other('GET', '/api/bookings', undefined, 401);
    },
    () => admin('DELETE', '/api/users/' + adminId, undefined, 409),
  );
  await endpoint(
    22,
    'Đăng xuất',
    async () => {
      await admin('POST', '/api/auth/logout', undefined, 200);
      await admin('GET', '/api/users', undefined, 401);
    },
    async () => {
      await visitor('GET', '/api/auth/csrf', undefined, 200);
      await visitor('POST', '/api/auth/logout', undefined, 401);
    },
  );

  const documented = Object.values(spec.paths)
    .flatMap(Object.values)
    .map((operation) => operation.operationId)
    .filter((operationId) => operationId?.startsWith('projectApi'));
  assert.equal(documented.length, 25);
  assert.deepEqual(new Set(documented), done);
});
