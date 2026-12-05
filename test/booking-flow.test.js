const assert = require('node:assert/strict');
const { once } = require('node:events');
const { test } = require('node:test');

test('Luồng đặt vé qua HTTP và PostgreSQL', async (t) => {
  assert.match(
    process.env.DB_NAME || '',
    /_test$/,
    'Đặt DB_NAME thành database riêng có đuôi _test.',
  );
  process.env.NODE_ENV = 'test';
  process.env.COOKIE_SECURE = 'false';
  const db = require('../src/db/knex');
  const app = require('../src/app');
  const TripService = require('../src/modules/trips/trips/trips.service');
  const fixtureIds = [];
  let server;

  t.after(async () => {
    if (server?.listening) {
      await new Promise((resolve) => server.close(resolve));
    }
    try {
      if (fixtureIds.length) {
        await db('bookings').whereIn('trip_id', fixtureIds).del();
        await db('trips').whereIn('id', fixtureIds).del();
      }
    } finally {
      await db.destroy();
    }
  });

  await db.migrate.latest();
  if (!(await db('trips').first('id'))) await db.seed.run();
  const template = await db('trips').where({ status: 'active' }).whereNotNull('bus_id').first();
  assert.ok(template, 'Cần ít nhất một chuyến mẫu đang mở bán.');
  const stops = await db('trip_stops').where({ trip_id: template.id }).orderBy('stop_order');
  const hour = 60 * 60 * 1000;

  async function fixture(hoursUntilDeparture) {
    const [trip] = await db('trips')
      .insert({
        route_id: template.route_id,
        bus_id: template.bus_id,
        departure_time: new Date(Date.now() + hoursUntilDeparture * hour),
        arrival_time: new Date(Date.now() + (hoursUntilDeparture + 3) * hour),
        price: 230000,
        status: 'active',
      })
      .returning('*');
    fixtureIds.push(trip.id);
    const seededStops = await db('trip_stops')
      .insert(
        stops.map((stop) => ({
          trip_id: trip.id,
          station_point_id: stop.station_point_id,
          stop_type: stop.stop_type,
          stop_order: stop.stop_order,
        })),
      )
      .returning('*');
    return {
      trip,
      pickupStopId: seededStops.find((stop) => stop.stop_type !== 'dropoff').id,
      dropoffStopId: seededStops.find((stop) => stop.stop_type !== 'pickup').id,
    };
  }

  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const baseUrl = 'http://127.0.0.1:' + server.address().port;
  const client = () => {
    let cookie = '';
    let csrf = '';
    async function request(path, fields) {
      const headers = cookie ? { cookie } : {};
      const options = { headers, redirect: 'manual' };
      if (fields) {
        options.method = 'POST';
        const body = new URLSearchParams({ _csrf: csrf });
        for (const [key, value] of Object.entries(fields)) {
          for (const item of [value].flat()) body.append(key, item);
        }
        options.body = body;
      }
      const response = await fetch(baseUrl + path, options);
      for (const value of response.headers.getSetCookie()) {
        if (value.startsWith('bts.sid=')) cookie = value.split(';', 1)[0];
      }
      const body = await response.text();
      const token = body.match(/name="csrf-token" content="([^"]+)"/)?.[1];
      if (token) csrf = token;
      return { status: response.status, body, to: response.headers.get('location') };
    }
    return request;
  };
  async function seatStates(browser, tripId) {
    const page = await browser('/api/seats/' + tripId);
    assert.equal(page.status, 200, page.body);
    return JSON.parse(page.body).data;
  }
  async function hold(browser, tripId, seatCodes) {
    const result = await browser('/booking/' + tripId + '/hold', { seatCodes });
    assert.equal(result.status, 303, result.body);
    assert.match(result.to, /^\/bookings\/[A-F0-9]{24}\/checkout$/);
    return result.to;
  }
  async function checkout(browser, path, tripFixture, passengerNames = 'Nguyễn Văn A') {
    const form = await browser(path);
    assert.equal(form.status, 200, form.body);
    assert.match(form.body, /Thông tin đặt vé/);
    const result = await browser(path, {
      pickupStopId: tripFixture.pickupStopId,
      dropoffStopId: tripFixture.dropoffStopId,
      contactName: 'Nguyễn Văn A',
      contactEmail: 'booking@example.test',
      contactPhone: '0901234567',
      passengerNames,
    });
    assert.equal(result.status, 303, result.body);
    assert.match(result.to, /^\/payment\//);
    return result.to;
  }

  await t.test('Tìm chuyến, giữ hai ghế, thanh toán, tra cứu và hủy', async () => {
    const tripFixture = await fixture(49);
    const { trip } = tripFixture;
    const browser = client();
    const search = await browser(
      '/trips?date=' +
        new Intl.DateTimeFormat('sv-SE', {
          timeZone: 'Asia/Ho_Chi_Minh',
          dateStyle: 'short',
        }).format(trip.departure_time),
    );
    assert.equal(search.status, 200, search.body);
    assert.ok(search.body.includes('/booking/' + trip.id));
    const tripPage = await browser('/trips/' + trip.id);
    assert.equal(tripPage.status, 200, tripPage.body);
    assert.ok(tripPage.body.includes('/booking/' + trip.id));

    const mapPath = '/booking/' + trip.id;
    const map = await browser(mapPath);
    assert.equal(map.status, 200, map.body);
    const initial = await seatStates(browser, trip.id);
    const seatCodes = initial
      .filter((seat) => seat.state === 'available')
      .slice(0, 2)
      .map((seat) => seat.code);
    assert.equal(seatCodes.length, 2);
    const path = await hold(browser, trip.id, seatCodes);
    const code = path.split('/')[2];
    const bookingPath = '/bookings/' + code;
    const seatsAfterHold = await seatStates(browser, trip.id);
    assert.equal(seatsAfterHold.filter((seat) => seat.state === 'pending').length, 2);
    const stored = await db('bookings').where({ code }).first();
    assert.ok(stored.hold_expires_at - stored.created_at >= 9.9 * 60 * 1000);

    const invalid = await browser(path, {
      pickupStopId: tripFixture.dropoffStopId,
      dropoffStopId: tripFixture.pickupStopId,
      contactName: 'Nguyễn Văn A',
      contactEmail: 'booking@example.test',
      contactPhone: '0901234567',
      passengerNames: ['Nguyễn Văn A', 'Trần Văn B'],
    });
    assert.equal(invalid.status, 422);
    const payment = await checkout(browser, path, tripFixture, ['Nguyễn Văn A', 'Trần Văn B']);
    assert.match((await browser(payment)).body, /Thanh toán giả lập/);
    assert.equal((await browser(payment, { outcome: 'failure' })).to, payment);
    assert.match((await browser(payment)).body, /Thanh toán giả lập thất bại/);
    assert.equal((await db('bookings').where({ code }).first()).status, 'pending');

    const payments = await Promise.all([
      browser(payment, { outcome: 'success' }),
      browser(payment, { outcome: 'success' }),
    ]);
    assert.ok(payments.every((result) => result.status === 303 && result.to === bookingPath));
    assert.match((await browser(bookingPath)).body, /Đã thanh toán/);
    assert.equal(
      (await db('booking_payments').where({ booking_id: stored.id, kind: 'charge' })).length,
      1,
    );
    assert.equal(
      (await seatStates(browser, trip.id)).filter((seat) => seat.state === 'paid').length,
      2,
    );
    const searchApi = JSON.parse((await browser('/api/trips/search?perPage=100')).body);
    assert.equal(searchApi.data.trips.find((result) => result.id === trip.id)?.bookedSeats, 2);
    const filtered = JSON.parse(
      (await browser('/api/trips/search?perPage=100&minSeats=' + initial.length)).body,
    );
    assert.equal(
      filtered.data.trips.some((result) => result.id === trip.id),
      false,
    );

    const visitor = client();
    assert.equal((await visitor(bookingPath)).status, 404);
    assert.equal((await visitor('/lookup', { code, email: 'wrong@example.test' })).status, 404);
    assert.equal(
      (await visitor('/lookup', { code: code.toLowerCase(), email: 'BOOKING@example.test' })).to,
      bookingPath,
    );
    assert.match((await visitor(bookingPath)).body, /Đã thanh toán/);
    assert.equal((await visitor(bookingPath + '/cancel', {})).to, bookingPath);
    assert.equal((await visitor(bookingPath + '/cancel', {})).status, 303);
    const cancelled = await visitor(bookingPath);
    assert.match(cancelled.body, /Đã hủy/);
    assert.match(cancelled.body, /Hoàn tiền giả lập/);
    assert.equal(
      (await db('booking_payments').where({ booking_id: stored.id, kind: 'refund' })).length,
      1,
    );
    assert.equal(
      (await seatStates(browser, trip.id)).filter((seat) => seat.state === 'available').length,
      initial.length,
    );
  });

  await t.test('Giữ ghế đồng thời và giải phóng khi hết hạn', async () => {
    const tripFixture = await fixture(50);
    const { trip } = tripFixture;
    const left = client();
    const right = client();
    const page = '/booking/' + trip.id;
    await Promise.all([left(page), right(page)]);
    const seat = (await seatStates(left, trip.id)).find(({ state }) => state === 'available').code;
    const attempts = await Promise.all([
      left(page + '/hold', { seatCodes: seat }),
      right(page + '/hold', { seatCodes: seat }),
    ]);
    assert.equal(attempts.filter((result) => result.to === page).length, 1);
    const winnerIndex = attempts.findIndex((result) => result.to !== page);
    const winner = [left, right][winnerIndex];
    const other = [right, left][winnerIndex];
    const payment = await checkout(winner, attempts[winnerIndex].to, tripFixture);
    const code = payment.split('/').at(-1);
    await db('bookings')
      .where({ code })
      .update({ hold_expires_at: new Date(Date.now() - 1000) });
    assert.equal((await winner(payment, { outcome: 'success' })).status, 409);
    assert.equal(
      (await seatStates(other, trip.id)).find(({ code }) => code === seat).state,
      'available',
    );
    await hold(other, trip.id, seat);
    assert.equal((await db('bookings').where({ code }).first()).status, 'expired');
  });

  await t.test('Lịch sử tài khoản, mốc hủy 24 giờ và hoàn tiền khi nhà xe hủy chuyến', async () => {
    const tripFixture = await fixture(23);
    const { trip } = tripFixture;
    const browser = client();
    await browser('/auth/login');
    const signedIn = await browser('/auth/login', {
      email: 'customer@busticket.local',
      password: 'Customer@123',
    });
    assert.ok([302, 303].includes(signedIn.status), signedIn.body);
    await browser('/booking/' + trip.id);
    const seat = (await seatStates(browser, trip.id)).find(
      ({ state }) => state === 'available',
    ).code;
    const path = await hold(browser, trip.id, seat);
    const payment = await checkout(browser, path, tripFixture);
    const paid = await browser(payment, { outcome: 'success' });
    assert.match((await browser('/account/bookings')).body, new RegExp(paid.to));
    await assert.rejects(db.seed.run(), /Đã có lịch sử đặt vé/);
    assert.match((await browser('/account/bookings')).body, new RegExp(paid.to));
    const anonymous = client();
    await anonymous('/lookup');
    assert.equal(
      (
        await anonymous('/lookup', {
          code: payment.split('/').at(-1),
          email: 'booking@example.test',
        })
      ).status,
      404,
    );
    assert.equal((await browser(paid.to + '/cancel', {})).status, 409);
    await assert.rejects(TripService.removeTripStop(trip.id, tripFixture.pickupStopId), {
      status: 409,
    });
    await TripService.transitionStatus(trip.id, 'cancelled');
    assert.match((await browser(paid.to)).body, /Hoàn tiền giả lập/);
  });
});
