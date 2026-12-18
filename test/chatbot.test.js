const assert = require('node:assert/strict');
const { once } = require('node:events');
const http = require('node:http');
const { test } = require('node:test');
const express = require('express');
const session = require('express-session');
const config = require('../src/config/env');
const csrf = require('../src/middlewares/csrf');
const { errorHandler } = require('../src/middlewares/errorHandler');
const logger = require('../src/utils/logger');
const Trip = require('../src/modules/trips/trips/trips.model');
const Faq = require('../src/modules/catalog/faqs/faqs.model');
const router = require('../src/modules/operations/chatbot/chatbot.routes');

test('Chatbot tiếng Việt qua HTTP với Gemini giả lập', async (t) => {
  const app = express();
  app.use(express.json());
  app.use(session({ secret: 'chatbot-test', resave: false, saveUninitialized: false }));
  app.use(csrf);
  app.get('/session', (req, res) => res.json({ csrf: req.csrfToken() }));
  app.use(router);
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');

  const httpFetch = globalThis.fetch;
  const baseUrl = 'http://127.0.0.1:' + server.address().port;
  const page = await httpFetch(baseUrl + '/session');
  const cookie = page.headers.getSetCookie()[0].split(';', 1)[0];
  const sessionToken = (await page.json()).csrf;
  async function send(message, { path = 'message', csrfToken = sessionToken, headers } = {}) {
    return new Promise((resolve, reject) => {
      const req = http.request(
        baseUrl + '/api/chatbot/' + path,
        {
          method: 'POST',
          headers: {
            cookie,
            'content-type': 'application/json',
            'x-csrf-token': csrfToken,
            ...headers,
          },
        },
        async (res) => {
          try {
            const chunks = [];
            for await (const chunk of res) chunks.push(chunk);
            resolve({ status: res.statusCode, ...JSON.parse(Buffer.concat(chunks).toString()) });
          } catch (error) {
            reject(error);
          }
        },
      );
      req.on('error', reject);
      req.end(JSON.stringify(path === 'message' ? { message } : message));
    });
  }

  const requestLog = [];
  const metadataLog = [];
  let outcome;
  t.mock.method(logger, 'info', (_label, metadata) => metadataLog.push(metadata));
  t.mock.method(logger, 'warn', (_label, metadata) => metadataLog.push(metadata));
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(
      url,
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent',
    );
    assert.equal(options.headers['x-goog-api-key'], 'fake-test-key');
    const body = JSON.parse(options.body);
    assert.equal(body.generationConfig.responseMimeType, 'application/json');
    assert.equal(body.generationConfig.responseJsonSchema.additionalProperties, false);
    assert.ok(body.generationConfig.responseJsonSchema.properties.topic.enum.includes('overview'));
    requestLog.push(body.contents[0].parts[0].text);
    if (outcome === 429 || outcome === 503) return new Response(null, { status: outcome });
    if (outcome === 'timeout') {
      await new Promise((_resolve, reject) => {
        options.signal.addEventListener('abort', () => reject(options.signal.reason), {
          once: true,
        });
      });
    }
    const text = typeof outcome === 'string' ? outcome : JSON.stringify(outcome);
    return Response.json({
      candidates: [{ finishReason: 'STOP', content: { parts: [{ text }] } }],
      usageMetadata: { totalTokenCount: 81 },
    });
  });
  const trips = t.mock.method(Trip, 'searchPublic', async () => ({
    data: [
      {
        id: 1,
        origin_station_name: 'Bến xe Miền Đông',
        destination_station_name: 'Bến xe Đà Lạt',
        departure_time: '2026-12-09T00:00:00Z',
        price: 230000,
        total_seats: 24,
        booked_seats: 2,
      },
    ],
  }));
  t.mock.method(Faq, 'getActiveFaqs', async () => [
    { id: 10, category: 'luggage', question: 'Hỏi về hành lý', answer: 'Tối đa 20 kg ký gửi.' },
    { id: 11, category: 'general', question: 'Có cần in vé không?', answer: 'Dùng mã QR.' },
    { id: 12, category: 'booking', question: 'Làm thế nào để đặt vé?', answer: 'Chọn chuyến xe.' },
  ]);

  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-08T16:59:50Z') });
  const start = Date.now();
  const advance = (minutes) => t.mock.timers.setTime(start + minutes * 60_000);
  config.chatbot.enabled = false;
  config.chatbot.apiKey = '';

  await t.test('CSRF, giới hạn tin nhắn, chế độ tắt và ba đường dẫn cũ', async () => {
    assert.equal((await send('Hành lý?', { csrfToken: '' })).status, 403);
    for (const invalid of ['', '  ', 123, ['hello'], 'a'.repeat(301)]) {
      assert.equal((await send(invalid)).status, 422);
    }
    assert.equal((await send('Hành lý?')).status, 503);
    assert.equal((await send({ from: 'Sài Gòn', to: 'Đà Lạt' }, { path: 'trips' })).status, 200);
    assert.equal((await send({ question: 'hanh ly' }, { path: 'policy' })).status, 200);
    assert.equal((await send({ code: 'A'.repeat(24) }, { path: 'booking' })).status, 401);
    assert.deepEqual(requestLog, []);

    config.chatbot.enabled = true;
    assert.equal((await send('Hành lý?')).status, 503);
    config.chatbot.apiKey = 'fake-test-key';
    assert.equal((await send('Hành lý?', { headers: { host: 'demo.example.test' } })).status, 503);
    assert.deepEqual(requestLog, []);
  });

  await t.test('Câu có dấu, không dấu, thiếu điểm đến và ngày Việt Nam', async () => {
    outcome = { intent: 'trips', from: 'Sài Gòn', to: 'Đà Lạt', date: 'tomorrow' };
    const result = await send('Xe từ Sài Gòn đi Đà Lạt mai?');
    assert.equal(result.status, 200);
    assert.deepEqual(result.data.entries[0].details.slice(1), ['22 ghế trống']);
    assert.match(result.data.entries[0].details[0], /230[.\s]000/);
    assert.equal(trips.mock.calls.at(-1).arguments[0].date, '2026-12-09');

    const calls = trips.mock.callCount();
    outcome = { intent: 'trips', from: 'Sai Gon', date: 'day_after_tomorrow' };
    const missing = await send('tim chuyen tu sai gon ngay kia');
    assert.deepEqual(missing.data, {
      mode: 'trips',
      fields: { from: 'Sai Gon', to: '', date: '2026-12-10' },
    });
    assert.equal(trips.mock.callCount(), calls);

    advance(1);
    outcome = { intent: 'trips', from: 'Sài Gòn', date: 'today' };
    const today = await send('Xe từ Sài Gòn hôm nay?');
    assert.equal(today.data.fields.date, '2026-12-09');
    assert.deepEqual(requestLog, [
      'Xe từ Sài Gòn đi Đà Lạt mai?',
      'tim chuyen tu sai gon ngay kia',
      'Xe từ Sài Gòn hôm nay?',
    ]);
  });

  await t.test(
    'Tổng quan chính sách ưu tiên điều khoản và FAQ liên quan khi Gemini quá tải',
    async () => {
      const calls = requestLog.length;
      outcome = 503;
      const question = 'tôi muốn tìm hiểu về những chính sách quan trọng nhất hiện tại';
      const natural = await send(question);
      const manual = await send({ question }, { path: 'policy' });
      const noAccents = await send('tong hop cac chinh sach hien hanh');
      assert.equal(natural.status, 200);
      assert.deepEqual(manual, natural);
      assert.deepEqual(noAccents, natural);
      assert.deepEqual(
        natural.data.entries.map(({ href }) => href),
        [
          '/pages/terms#hoan-huy-ve',
          '/pages/terms#giu-ghe',
          '/pages/terms#soat-ve',
          '/pages/faq#heading_10',
        ],
      );
      assert.match(natural.data.entries[0].details[0], /24 giờ.*100%/);
      assert.match(natural.data.entries[1].details[0], /10 phút/);
      assert.match(natural.data.entries[2].details[0], /30 phút.*mã vé điện tử/);
      assert.match(natural.data.entries[3].details[0], /20 kg/);
      const specific = await send({ question: 'Tóm tắt quy định hành lý' }, { path: 'policy' });
      assert.equal(specific.data.entries[0].href, '/pages/faq#heading_10');
      assert.equal(requestLog.length, calls);
    },
  );

  await t.test('Chuyển thông tin riêng tư sang tra cứu trước Gemini', async () => {
    const calls = requestLog.length;
    const code = 'a1b2c3d4e5f6a1b2c3d4e5f6';
    const withCode = await send('Kiểm tra vé của tôi ' + code);
    assert.deepEqual(withCode.data.fields, { code: code.toUpperCase() });
    const withEmail = await send('Tìm vé cho khách test@example.test');
    assert.equal(withEmail.data.links[0].href, '/lookup');
    for (const phone of ['sdt0901234567', '+84 (90) 123-4567', '０９０ １２３ ４５６７']) {
      const withPhone = await send('Tìm vé theo số ' + phone);
      assert.equal(withPhone.data.mode, 'booking');
    }
    const withQr = await send('Tìm vé theo mã QR ' + '-' + 'A'.repeat(30) + '-');
    assert.equal(withQr.data.mode, 'booking');
    assert.equal(requestLog.length, calls);
    assert.doesNotMatch(
      JSON.stringify(metadataLog),
      /fake-test-key|Sài Gòn|example\.test|0901234567/,
    );
  });

  await t.test('Dùng nguồn FAQ và điều khoản, xử lý thiếu căn cứ và ngoài phạm vi', async () => {
    advance(2);
    outcome = { intent: 'policy', topic: 'luggage' };
    const faq = await send('Hành lý được mấy kg?');
    assert.deepEqual(faq.data.entries[0].details, ['Tối đa 20 kg ký gửi.']);
    assert.equal(faq.data.entries[0].href, '/pages/faq#heading_10');
    outcome = { intent: 'policy', topic: 'cancellation' };
    const terms = await send('Hủy vé thế nào?');
    assert.equal(terms.data.entries[0].href, '/pages/terms#hoan-huy-ve');
    outcome = { intent: 'policy', topic: 'payment' };
    const noSource = await send('Thanh toán bằng gì?');
    assert.deepEqual(noSource.data.entries, []);
    assert.equal(noSource.data.links[1].href, '/pages/contact');
    outcome = { intent: 'booking' };
    const booking = await send('Mở vé tôi đã đặt');
    assert.equal(booking.data.mode, 'booking');
    outcome = { intent: 'unsupported' };
    assert.match((await send('Cho mình dự báo thời tiết')).message, /Tìm chuyến/);
  });

  await t.test(
    'Gemini quá tải vẫn tra cứu câu rõ nghĩa từ PostgreSQL và FAQ',
    async () => {
      advance(3);
      const calls = requestLog.length;
      outcome = 503;
      const policy = await send('Hành lý ký gửi được mấy kg?');
      assert.equal(policy.status, 200);
      assert.deepEqual(policy.data.entries[0].details, ['Tối đa 20 kg ký gửi.']);

      const trip = await send('Xe từ Sài Gòn đi Đà Lạt mai?');
      assert.equal(trip.status, 200);
      const filters = trips.mock.calls.at(-1).arguments[0];
      assert.equal(filters.from, 'Sài Gòn');
      assert.equal(filters.to, 'Đà Lạt');
      assert.equal(filters.date, '2026-12-10');

      const unsupported = await send('Xe từ Sài Gòn đi Đà Lạt ngày 30/2');
      assert.equal(unsupported.status, 503);
      assert.equal(requestLog.length - calls, 3);
      assert.equal(metadataLog.at(-1).providerStatus, 503);
    },
  );

  await t.test(
    'JSON lỗi, ngày sai, quota nhà cung cấp và timeout mỗi lần chỉ gọi một lượt',
    async () => {
      advance(4);
      const calls = requestLog.length;
      outcome = '{JSON sai}';
      assert.equal((await send('Tìm chuyến đi Đà Lạt')).status, 502);
      outcome = { intent: 'trips', date: '2026-02-30' };
      assert.equal((await send('Tìm chuyến ngày 30/2')).status, 502);
      outcome = 429;
      assert.equal((await send('Hỏi hành lý')).status, 429);
      outcome = 'timeout';
      assert.equal((await send('Xem tình hình chuyến xe')).status, 504);
      assert.equal(requestLog.length - calls, 4);
      assert.deepEqual(
        metadataLog.slice(-4).map(({ error }) => error),
        ['invalid_output', 'invalid_output', 'provider_quota', 'timeout'],
      );
      assert.ok(metadataLog.at(-1).durationMs >= 11_900);
      assert.equal(metadataLog.at(-4).tokens, 81);
    },
  );

  await t.test(
    'Quota tiến trình, giới hạn theo IP kết nối và reset lúc nửa đêm Việt Nam',
    async () => {
      advance(5);
      outcome = { intent: 'unsupported' };
      for (let i = 1; i <= 5; i += 1) assert.equal((await send('Ngoài phạm vi')).status, 200);
      assert.equal(
        (await send('Vượt hạn mức phút', { headers: { 'x-forwarded-for': '127.0.0.2' } })).status,
        429,
      );
      const callsFromToday = requestLog.length - 2;
      for (let i = callsFromToday; i < 30; i += 1) {
        advance(i);
        assert.equal((await send('Ngoài phạm vi')).status, 200);
      }
      advance(40);
      assert.equal((await send('Vượt hạn mức ngày')).status, 429);
      assert.equal(requestLog.length, 32);
      assert.equal((await send('Tra cứu test@example.test')).status, 200);
      advance(24 * 60 + 1);
      assert.equal((await send('Ngày tiếp theo')).status, 200);
      assert.equal(requestLog.length, 33);
    },
  );
});
