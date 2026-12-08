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
  const { toDateTimeLocalInput } = require('../src/modules/trips/utils/trip-formatters');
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
    async function request(path, fields, headers = {}) {
      if (cookie) headers = { ...headers, cookie };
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
      return {
        status: response.status,
        body,
        to: response.headers.get('location'),
        contentType: response.headers.get('content-type'),
      };
    }
    return request;
  };
  async function signIn(
    browser,
    credentials = {
      email: 'customer@busticket.local',
      password: 'Customer@123',
    },
  ) {
    await browser('/auth/login');
    const result = await browser('/auth/login', credentials);
    assert.ok([302, 303].includes(result.status), result.body);
    return result;
  }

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
    const visitor = client();
    const search = await visitor(
      '/trips?date=' +
        new Intl.DateTimeFormat('sv-SE', {
          timeZone: 'Asia/Ho_Chi_Minh',
          dateStyle: 'short',
        }).format(trip.departure_time),
    );
    assert.equal(search.status, 200, search.body);
    assert.ok(search.body.includes('/booking/' + trip.id));
    const tripPage = await visitor('/trips/' + trip.id);
    assert.equal(tripPage.status, 200, tripPage.body);
    assert.ok(tripPage.body.includes('/booking/' + trip.id));

    const mapPath = '/booking/' + trip.id;
    const map = await visitor(mapPath);
    assert.equal(map.status, 200, map.body);
    assert.match(map.body, /Đăng nhập để đặt vé/);
    assert.doesNotMatch(map.body, /name="seatCodes"|Giữ ghế và tiếp tục/);
    const initial = await seatStates(visitor, trip.id);
    const seatCodes = initial
      .filter((seat) => seat.state === 'available')
      .slice(0, 2)
      .map((seat) => seat.code);
    assert.equal(seatCodes.length, 2);
    assert.equal((await visitor(mapPath + '/hold', { seatCodes })).to, '/auth/login');
    assert.deepEqual(await db('bookings').where({ trip_id: trip.id }), []);
    assert.deepEqual(await seatStates(visitor, trip.id), initial);

    const browser = client();
    await signIn(browser);
    const signedInMap = await browser(mapPath);
    assert.equal(signedInMap.status, 200, signedInMap.body);
    assert.match(signedInMap.body, /name="seatCodes"/);
    assert.match(signedInMap.body, /Giữ ghế và tiếp tục/);
    const path = await hold(browser, trip.id, seatCodes);
    const code = path.split('/')[2];
    const bookingPath = '/bookings/' + code;
    const seatsAfterHold = await seatStates(browser, trip.id);
    assert.equal(seatsAfterHold.filter((seat) => seat.state === 'pending').length, 2);
    const stored = await db('bookings').where({ code }).first();
    const account = await db('users').where({ email: 'customer@busticket.local' }).first('id');
    assert.equal(stored.user_id, account.id);
    assert.ok(stored.hold_expires_at - stored.created_at >= 9.9 * 60 * 1000);
    await assert.rejects(
      TripService.updateTrip(trip.id, {
        route_id: trip.route_id,
        bus_id: trip.bus_id,
        departure_time: toDateTimeLocalInput(new Date(trip.departure_time.getTime() + hour)),
        arrival_time: toDateTimeLocalInput(new Date(trip.arrival_time.getTime() + hour)),
        price: trip.price,
      }),
      { status: 409 },
    );
    assert.equal(
      (await db('trips').where({ id: trip.id }).first('departure_time')).departure_time.getTime(),
      trip.departure_time.getTime(),
    );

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
    await assert.rejects(TripService.removeTripStop(trip.id, tripFixture.pickupStopId), {
      status: 409,
    });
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

    for (const privatePath of [path, payment, bookingPath, '/lookup', '/account/bookings']) {
      assert.equal((await visitor(privatePath)).to, '/auth/login');
    }
    assert.equal((await visitor(path, {})).to, '/auth/login');
    assert.equal((await visitor(payment, { outcome: 'success' })).to, '/auth/login');
    assert.equal((await visitor(bookingPath + '/cancel', {})).to, '/auth/login');
    assert.equal(
      (await visitor('/lookup', { code, email: 'booking@example.test' })).to,
      '/auth/login',
    );
    assert.equal((await db('bookings').where({ code }).first()).status, 'paid');
    assert.equal((await browser('/lookup', { code, email: 'wrong@example.test' })).status, 404);
    assert.equal(
      (await browser('/lookup', { code: code.toLowerCase(), email: 'BOOKING@example.test' })).to,
      bookingPath,
    );
    assert.match((await browser(bookingPath)).body, /Đã thanh toán/);
    assert.equal((await browser(bookingPath + '/cancel', {})).to, bookingPath);
    assert.equal((await browser(bookingPath + '/cancel', {})).status, 303);
    const cancelled = await browser(bookingPath);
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
    await Promise.all([signIn(left), signIn(right)]);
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
    await signIn(browser);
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
    const other = client();
    await signIn(other, { email: 'staff@busticket.local', password: 'Staff@123' });
    const code = payment.split('/').at(-1);
    const lookup = { code, email: 'booking@example.test' };
    for (const privatePath of [path, payment, paid.to]) {
      assert.equal((await other(privatePath)).status, 404);
    }
    assert.equal((await other(path, {})).status, 404);
    assert.equal((await other(payment, { outcome: 'success' })).status, 404);
    assert.equal((await other(paid.to + '/cancel', {})).status, 404);
    assert.equal((await other('/lookup', lookup)).status, 404);
    assert.equal((await browser(paid.to + '/cancel', {})).status, 409);
    await assert.rejects(TripService.removeTripStop(trip.id, tripFixture.pickupStopId), {
      status: 409,
    });
    await TripService.transitionStatus(trip.id, 'cancelled');
    assert.match((await browser(paid.to)).body, /Hoàn tiền giả lập/);

    await db('bookings').where({ code }).update({ user_id: null, guest_session_hash: 'legacy' });
    assert.equal((await browser(paid.to)).status, 404);
    assert.equal((await browser('/lookup', lookup)).status, 404);
    assert.equal((await db('bookings').where({ code }).first()).status, 'cancelled');
  });

  await t.test('Phân công theo chuyến, soát từng hành khách và đổi ghế', async (staffTest) => {
    const tripFixture = await fixture(51);
    const outsideFixture = await fixture(55);
    const { trip } = tripFixture;
    const tripPath = '/staff/trips/' + trip.id;
    const assignmentPath = '/admin/trips/' + trip.id + '/staff';
    const originalStaff = await db('users').where({ email: 'staff@busticket.local' }).first();
    const assistantEmail = 'staff-check-in-' + trip.id + '@example.test';
    const [assistant] = await db('users')
      .insert({
        email: assistantEmail,
        full_name: 'Lơ xe thử nghiệm',
        password_hash: originalStaff.password_hash,
        role: 'staff',
        is_active: true,
        email_verified_at: new Date(),
      })
      .returning('id');
    staffTest.after(() => db('users').where({ id: assistant.id }).del());
    const staff = client();
    const secondStaff = client();
    const admin = client();
    const customer = client();
    const outsider = client();

    assert.equal((await outsider('/staff')).to, '/auth/login');
    assert.equal(
      (await signIn(staff, { email: originalStaff.email, password: 'Staff@123' })).to,
      '/staff',
    );
    await signIn(secondStaff, { email: assistantEmail, password: 'Staff@123' });
    await signIn(admin, { email: 'admin@busticket.local', password: 'Admin@123' });
    await signIn(customer);
    assert.equal((await customer(tripPath)).status, 403);
    assert.equal((await staff(tripPath)).status, 404);
    assert.equal((await staff(assignmentPath)).status, 403);
    assert.match((await admin('/admin/trips/' + trip.id)).body, /Nhân viên phụ trách/);
    assert.match((await admin(assignmentPath)).body, /Nhân viên phụ trách/);
    for (const userId of [originalStaff.id, assistant.id]) {
      assert.equal((await admin(assignmentPath, { userId, action: 'add' })).to, assignmentPath);
    }
    assert.match((await staff('/staff')).body, new RegExp(tripPath));
    assert.match((await secondStaff(tripPath)).body, /Sơ đồ ghế/);
    assert.equal((await staff('/staff/trips/' + outsideFixture.trip.id)).status, 404);

    await customer('/booking/' + trip.id);
    const [first, second, third, empty, held, contested] = (await seatStates(customer, trip.id))
      .filter(({ state }) => state === 'available')
      .map(({ code }) => code);
    async function paidOrder(tripData, codes, names) {
      const checkoutPath = await hold(customer, tripData.trip.id, codes);
      const paymentPath = await checkout(customer, checkoutPath, tripData, names);
      const confirmation = await customer(paymentPath, { outcome: 'success' });
      return db('bookings')
        .where({ code: confirmation.to.split('/').at(-1) })
        .first();
    }
    const order = await paidOrder(
      tripFixture,
      [first, second],
      ['Hành khách thứ nhất', 'Hành khách thứ hai'],
    );
    const otherOrder = await paidOrder(tripFixture, third, 'Hành khách thứ ba');
    const outsideSeat = (await seatStates(customer, outsideFixture.trip.id)).find(
      ({ state }) => state === 'available',
    );
    const outsideOrder = await paidOrder(outsideFixture, outsideSeat.code, 'Khách chuyến khác');
    const heldPath = await hold(customer, trip.id, held);
    const heldCode = heldPath.split('/')[2];
    const heldBooking = await db('bookings').where({ code: heldCode }).first();
    const heldSeat = await db('booking_seats').where({ booking_id: heldBooking.id }).first();
    const [passenger, companion] = await db('booking_seats')
      .where({ booking_id: order.id })
      .orderBy('id');
    const another = await db('booking_seats').where({ booking_id: otherOrder.id }).first();
    const bookingPath = tripPath + '/bookings/' + order.code;
    const seatPath = tripPath + '/seats/' + passenger.id;
    assert.match((await staff(tripPath)).body, /0 \/ 3 đã soát/);
    assert.equal((await staff(tripPath + '?code=' + order.code.toLowerCase())).to, bookingPath);
    assert.equal((await staff(tripPath + '/bookings/' + outsideOrder.code)).status, 404);
    assert.equal((await staff(tripPath + '/seats/' + heldSeat.id + '/check-in', {})).status, 409);
    assert.match((await staff(bookingPath)).body, /Hành khách thứ nhất/);
    assert.equal((await customer(seatPath + '/check-in', {})).status, 403);

    const checked = await Promise.all([
      staff(seatPath + '/check-in', { sourceCode: first }),
      secondStaff(seatPath + '/check-in', { sourceCode: first }),
    ]);
    assert.ok(checked.every(({ to }) => to === bookingPath));
    const checkIn = await db('booking_seats').where({ id: passenger.id }).first();
    assert.ok([originalStaff.id, assistant.id].includes(checkIn.checked_in_by));
    assert.match((await staff(tripPath)).body, /1 \/ 3 đã soát/);
    await secondStaff(seatPath + '/check-in', {});
    assert.deepEqual(await db('booking_seats').where({ id: passenger.id }).first(), checkIn);

    const preview = await staff(seatPath + '/preview', { sourceCode: first, targetCode: second });
    assert.equal(preview.status, 200, preview.body);
    assert.match(preview.body, /Xác nhận hoán đổi ghế/);
    assert.match(preview.body, /Hành khách thứ hai/);
    assert.equal(
      (await staff(seatPath + '/move', { sourceCode: first, targetCode: held, targetSeatId: '' }))
        .status,
      409,
    );
    assert.equal(
      (
        await staff(seatPath + '/move', {
          sourceCode: first,
          targetCode: second,
          targetSeatId: companion.id,
        })
      ).to,
      bookingPath,
    );
    assert.equal((await db('booking_seats').where({ id: companion.id }).first()).seat_code, first);
    assert.equal(
      (
        await staff(seatPath + '/move', {
          sourceCode: second,
          targetCode: third,
          targetSeatId: another.id,
        })
      ).to,
      bookingPath,
    );
    assert.equal(
      (await staff(seatPath + '/move', { sourceCode: third, targetCode: empty, targetSeatId: '' }))
        .to,
      bookingPath,
    );
    const moved = await db('booking_seats').where({ id: passenger.id }).first();
    assert.deepEqual(moved, { ...checkIn, seat_code: empty });
    assert.match(checkIn.ticket_token, /^[A-Za-z0-9_-]{32}$/);
    assert.equal(
      (await staff(tripPath + '/ticket', { token: checkIn.ticket_token })).to,
      bookingPath + '#passenger-' + passenger.id,
    );
    assert.equal(
      (await seatStates(customer, trip.id)).find(({ code }) => code === third).state,
      'available',
    );
    assert.equal(
      (await seatStates(customer, trip.id)).find(({ code }) => code === empty).state,
      'paid',
    );
    assert.match((await customer('/bookings/' + order.code)).body, new RegExp(empty));
    assert.equal(
      (await db('bookings').where({ id: order.id }).first()).total_amount,
      order.total_amount,
    );
    const changes = await db('booking_seat_changes')
      .where({ booking_seat_id: passenger.id })
      .orderBy('id');
    assert.deepEqual(
      changes.map(({ from_code, to_code }) => [from_code, to_code]),
      [
        [first, second],
        [second, third],
        [third, empty],
      ],
    );
    assert.ok(changes.every(({ changed_by }) => changed_by === originalStaff.id));

    const [move, reserve] = await Promise.all([
      staff(seatPath + '/move', { sourceCode: empty, targetCode: contested, targetSeatId: '' }),
      customer('/booking/' + trip.id + '/hold', { seatCodes: contested }),
    ]);
    assert.notEqual(move.status === 303, reserve.to?.endsWith('/checkout'));
    assert.equal(
      (await staff(tripPath + '/seats/' + companion.id + '/check-in', { sourceCode: second }))
        .status,
      409,
    );
    const [moveWhileCancelling, cancel] = await Promise.all([
      staff(tripPath + '/seats/' + another.id + '/move', {
        sourceCode: second,
        targetCode: third,
        targetSeatId: '',
      }),
      customer('/bookings/' + otherOrder.code + '/cancel', {}),
    ]);
    assert.ok([303, 409].includes(moveWhileCancelling.status));
    assert.equal(cancel.status, 303);
    assert.equal((await db('bookings').where({ id: otherOrder.id }).first()).status, 'cancelled');
    assert.ok(
      (await seatStates(customer, trip.id))
        .filter(({ code }) => [second, third].includes(code))
        .every(({ state }) => state === 'available'),
    );
    assert.equal(
      (await admin(assignmentPath, { userId: assistant.id, action: 'remove' })).to,
      assignmentPath,
    );
    assert.equal((await secondStaff(bookingPath)).status, 404);
    assert.equal((await secondStaff(seatPath + '/check-in', {})).status, 404);
    await TripService.transitionStatus(trip.id, 'departed');
    const current = await db('booking_seats').where({ id: passenger.id }).first();
    assert.equal(
      (
        await staff(seatPath + '/move', {
          sourceCode: current.seat_code,
          targetCode: third,
          targetSeatId: '',
        })
      ).to,
      bookingPath,
    );
    await TripService.transitionStatus(trip.id, 'completed');
    assert.equal((await staff(bookingPath)).status, 200);
    assert.equal((await staff(seatPath + '/check-in', {})).status, 409);
  });

  await t.test('Lập lịch đồng thời khóa theo xe và công bố sức chứa', async () => {
    const day = new Date(Date.now() + 100 * 24 * hour).toISOString().slice(0, 10);
    const payload = {
      route_id: template.route_id,
      bus_id: template.bus_id,
      departure_time: day + 'T01:00',
      arrival_time: day + 'T02:00',
      price: 225000,
      publish_now: true,
    };
    const results = await Promise.allSettled([
      TripService.createTrip(payload),
      TripService.createTrip(payload),
    ]);
    for (const result of results)
      if (result.status === 'fulfilled') fixtureIds.push(result.value.id);
    const created = results.filter((result) => result.status === 'fulfilled');
    assert.equal(created.length, 1);
    assert.equal(results.find((result) => result.status === 'rejected').reason.status, 409);
    assert.ok(created[0].value.seat_capacity_at_publish > 0);
    const batch = await TripService.generateSchedules({
      route_id: template.route_id,
      bus_id: template.bus_id,
      price: 225000,
      start_date: day,
      end_date: day,
      days_of_week: [new Date(day + 'T12:00:00Z').getUTCDay()],
      departure_times: '01:30, 18:00',
      publish_now: true,
    });
    fixtureIds.push(...batch.createdTrips.map(({ id }) => id));
    assert.equal(batch.createdCount, 1);
    assert.equal(batch.skippedCount, 1);
    assert.equal(batch.conflicts[0].time, '01:30');
  });

  await t.test('QR từng hành khách, thử lại email, chatbot và báo cáo thu hoàn', async () => {
    const tickets = require('../src/modules/operations/e-tickets/tickets.service');
    const tripFixture = await fixture(90 * 24);
    const { trip } = tripFixture;
    const capacity = template.seat_capacity_at_publish;
    await db('trips').where({ id: trip.id }).update({ seat_capacity_at_publish: capacity });
    const customer = client();
    const admin = client();
    const staff = client();
    const guest = client();
    await Promise.all([
      signIn(customer),
      signIn(admin, { email: 'admin@busticket.local', password: 'Admin@123' }),
      signIn(staff, { email: 'staff@busticket.local', password: 'Staff@123' }),
    ]);
    await customer('/booking/' + trip.id);
    const codes = (await seatStates(customer, trip.id))
      .filter(({ state }) => state === 'available')
      .slice(0, 2)
      .map(({ code }) => code);
    const checkoutPath = await hold(customer, trip.id, codes);
    const paymentPath = await checkout(customer, checkoutPath, tripFixture, [
      'Khách QR thứ nhất',
      'Khách QR thứ hai',
    ]);
    const attempts = await Promise.all([
      customer(paymentPath, { outcome: 'success' }),
      customer(paymentPath, { outcome: 'success' }),
    ]);
    assert.ok(attempts.every((row) => row.status === 303));
    const bookingPath = attempts[0].to;
    const code = bookingPath.split('/').at(-1);
    const booking = await db('bookings').where({ code }).first();
    const passengers = await db('booking_seats').where({ booking_id: booking.id }).orderBy('id');
    assert.equal(new Set(passengers.map(({ ticket_token }) => ticket_token)).size, 2);
    assert.match(passengers[0].ticket_token, /^[A-Za-z0-9_-]{32}$/);
    const imagePath = bookingPath + '/tickets/' + passengers[0].id;
    assert.equal((await customer(imagePath)).contentType, 'image/png');
    assert.equal((await staff(imagePath)).status, 404);
    assert.equal((await guest(imagePath)).to, '/auth/login');
    const jobs = () => db('ticket_emails').where({ booking_id: booking.id });
    assert.equal((await jobs()).length, 1);
    const job = await jobs().first();
    await db('ticket_emails')
      .where({ id: job.id })
      .update({ available_at: new Date(0) });

    const fakeNow = new Date(Date.now() + 60_000);
    // Drain earlier eligible jobs without affecting the behavior asserted for this booking.
    for (let i = 0; i < 30; i += 1) {
      if ((await jobs().first()).attempts) break;
      await tickets.processDelivery(async (message) => {
        if (message.subject.includes(code)) throw new Error('SMTP tạm thời không hoạt động');
      }, fakeNow);
    }
    assert.equal((await jobs().first()).attempts, 1);
    assert.equal((await jobs().first()).status, 'pending');
    const delivered = [];
    for (let i = 0; i < 30; i += 1) {
      if ((await jobs().first()).status === 'sent') break;
      await tickets.processDelivery(
        async (message) => {
          if (message.subject.includes(code)) delivered.push(message);
        },
        new Date(fakeNow.getTime() + 31_000),
      );
    }
    assert.equal((await jobs().first()).status, 'sent');
    assert.equal(delivered.length, 1);
    assert.equal(delivered[0].attachments.length, 2);
    assert.ok(
      delivered[0].attachments.every(({ content }) => content.subarray(1, 4).toString() === 'PNG'),
    );

    assert.match((await guest('/')).body, /id="chatbot-panel"/);
    assert.equal((await guest('/assistant')).to, '/?assistant=1');
    assert.equal((await guest('/assistant/booking')).to, '/auth/login');
    assert.equal((await customer('/assistant/booking')).to, '/?assistant=booking');
    const ownerLookup = await customer('/api/chatbot/booking', { code });
    assert.equal(ownerLookup.status, 200);
    assert.equal(JSON.parse(ownerLookup.body).data.links[0].href, bookingPath);
    assert.equal((await guest('/api/chatbot/booking', { code })).status, 401);
    assert.equal((await staff('/api/chatbot/booking', { code })).status, 404);
    assert.equal((await customer('/api/chatbot/booking', { code: code + 'D' })).status, 422);
    const departureDay = toDateTimeLocalInput(trip.departure_time).slice(0, 10);
    const searchApi = await guest('/api/trips/search?date=' + departureDay);
    const publicTrip = JSON.parse(searchApi.body).data.trips.find(({ id }) => id === trip.id);
    const assistantSearch = await guest('/api/chatbot/trips', {
      from: publicTrip.origin_station_name,
      to: publicTrip.destination_station_name,
      date: departureDay,
    });
    assert.equal(assistantSearch.status, 200);
    assert.ok(
      JSON.parse(assistantSearch.body).data.entries.some(
        ({ href }) => href === '/trips/' + trip.id,
      ),
    );
    assert.match((await guest('/api/chatbot/policy', { question: 'hanh ly' })).body, /ký gửi/);
    const terms = await guest('/pages/terms');
    const answer = await guest('/api/chatbot/policy', { question: 'huy ve' });
    for (const page of [terms, answer]) {
      assert.equal(page.status, 200);
      assert.match(page.body, /trước giờ khởi hành ít nhất 24 giờ được hoàn 100%/);
    }
    assert.match(terms.body, /id="chatbot-panel"/);
    assert.equal(JSON.parse(answer.body).data.entries[0].href, '/pages/terms#hoan-huy-ve');
    assert.equal((await staff('/admin/bookings/' + code)).status, 403);
    assert.match(
      (await admin('/admin/bookings?code=' + code + '&status=paid')).body,
      new RegExp(code),
    );
    assert.match((await admin('/admin/bookings/' + code)).body, /Đã gửi/);
    assert.equal((await admin('/admin/bookings/' + code + '/resend', {})).status, 303);
    assert.equal((await jobs()).length, 2);
    async function occupancy() {
      const result = await admin(
        '/admin/reports?from=' + departureDay + '&to=' + departureDay + '&routeId=' + trip.route_id,
        undefined,
        { accept: 'application/json' },
      );
      assert.equal(result.status, 200);
      const { total } = JSON.parse(result.body);
      return [total.occupied, total.capacity];
    }
    assert.deepEqual(await occupancy(), [2, capacity]);

    const staffId = (await db('users').where({ email: 'staff@busticket.local' }).first('id')).id;
    const assignedUrl = '/admin/trips/' + trip.id + '/staff';
    await admin(assignedUrl, { action: 'add', userId: staffId });
    const qrUrl = '/staff/trips/' + trip.id + '/ticket';
    assert.match(
      (await staff(qrUrl, { token: passengers[0].ticket_token })).to,
      new RegExp('#passenger-' + passengers[0].id + '$'),
    );
    const otherTrip = (await fixture(82)).trip;
    await admin('/admin/trips/' + otherTrip.id + '/staff', { action: 'add', userId: staffId });
    assert.equal(
      (
        await staff('/staff/trips/' + otherTrip.id + '/ticket', {
          token: passengers[0].ticket_token,
        })
      ).status,
      404,
    );
    assert.equal((await admin('/admin/bookings/' + code + '/cancel', {})).status, 303);
    assert.equal((await staff(qrUrl, { token: passengers[0].ticket_token })).status, 404);
    assert.equal((await customer(imagePath)).status, 404);
    assert.deepEqual(await occupancy(), [0, capacity]);
    await TripService.transitionStatus(trip.id, 'cancelled');
    assert.deepEqual(await occupancy(), [0, 0]);

    await db('booking_payments')
      .where({ booking_id: booking.id })
      .update({ created_at: new Date('2024-03-12T18:00:00Z') });
    const report = await admin(
      '/admin/reports?from=2024-03-13&to=2024-03-13&routeId=' + trip.route_id,
    );
    assert.equal(report.status, 200, report.body);
    assert.match(report.body, /Thu 460[.]000/);
    assert.match(report.body, /Hoàn 460[.]000/);
    assert.match(report.body, /2024-03-13/);
  });
});
