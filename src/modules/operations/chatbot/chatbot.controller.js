const { ok, fail } = require('../../../utils/apiResponse');
const { formatDate, formatCurrency } = require('../../../helpers/handlebars');
const logger = require('../../../utils/logger');
const Trip = require('../../trips/trips/trips.model');
const { enrichTripForView, removeVietnameseTones } = require('../../trips/utils/trip-formatters');
const Faq = require('../../catalog/faqs/faqs.model');
const {
  cancellationPolicy,
  seatHoldPolicy,
  checkInPolicy,
} = require('../../catalog/static-pages/ticket-terms');
const { getBooking } = require('../../bookings/booking.service');
const { parseDay } = require('../date-range');
const {
  classify,
  classifyLocally,
  isChatbotAiAvailable,
  privateBookingDetails,
  useQuota,
} = require('./chatbot-ai');

const text = (value) => (typeof value === 'string' ? value.trim() : '');
const commonWords = new Set([
  'toi',
  'the',
  'co',
  'cho',
  'khong',
  'nao',
  'nhu',
  'duoc',
  'can',
  'khi',
  'xe',
  'hay',
  'lam',
  've',
]);

async function trips(req, res) {
  const from = text(req.body?.from);
  const to = text(req.body?.to);
  const date = text(req.body?.date);
  if (!from || !to || from.length > 120 || to.length > 120) {
    return fail(res, 'Nhập điểm đi và điểm đến, mỗi ô tối đa 120 ký tự.', 422);
  }
  if (date) parseDay(date);
  return tripReply(res, { from, to, date });
}

async function tripReply(res, filters) {
  const { data } = await Trip.searchPublic({ ...filters, perPage: 4, page: 1 });
  const entries = data.map(enrichTripForView).map((trip) => ({
    title: `${trip.origin_station_name} → ${trip.destination_station_name}`,
    details: [
      `${formatDate(trip.departure_time, 'datetime')} · ${formatCurrency(trip.price)}`,
      `${trip.availableSeats} ghế trống`,
    ],
    href: '/trips/' + trip.id,
  }));
  const links = [{ label: 'Mở trang tìm chuyến', href: '/trips?' + new URLSearchParams(filters) }];
  return ok(
    res,
    { entries, links },
    entries.length
      ? 'Mình tìm được các chuyến sau.'
      : 'Chưa có chuyến phù hợp. Bạn có thể thử một ngày khác.',
  );
}

async function policy(req, res) {
  const question = text(req.body?.question);
  if (!question || question.length > 200) {
    return fail(res, 'Nhập câu hỏi về chính sách, tối đa 200 ký tự.', 422);
  }
  if (asksForPolicyOverview(question)) return policyReply(res, 'overview');
  const normalized = removeVietnameseTones(question);
  const terms = [
    ...new Set(
      normalized.split(/[^a-z0-9]+/).filter((word) => word.length >= 2 && !commonWords.has(word)),
    ),
  ];
  if (terms.includes('huy') || /\bhoan\s+(tien|ve)\b/.test(normalized)) {
    return policyReply(res, 'cancellation');
  }
  return policyReply(res, null, terms);
}

function asksForPolicyOverview(question) {
  const normalized = removeVietnameseTones(question)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  const isPolicy = /\b(chinh sach|quy dinh|dieu khoan)\b/.test(normalized);
  const specific =
    /\b(huy|hoan tien|hoan ve|doi ve|hanh ly|thanh toan|bao mat|check in|soat ve|giu ghe|ve dien tu)\b/.test(
      normalized,
    );
  const overview =
    /\b(tom tat|tong quan|tong hop|liet ke|quan trong|can biet|hien hanh)\b|\b(chinh sach|quy dinh|dieu khoan)( hien tai| nao| gi)?$/.test(
      normalized,
    );
  return isPolicy && overview && !specific;
}

function termEntry({ title, rules, href }) {
  return { title, details: rules, href };
}

function faqEntry(faq) {
  return { title: faq.question, details: [faq.answer], href: '/pages/faq#heading_' + faq.id };
}

async function policyReply(res, topic, terms = []) {
  const links = [{ label: 'Câu hỏi thường gặp', href: '/pages/faq' }];
  if (topic === 'cancellation') {
    return ok(
      res,
      { entries: [termEntry(cancellationPolicy)], links },
      'Đây là chính sách hoàn và hủy vé.',
    );
  }
  const faqs = topic === 'other' ? [] : await Faq.getActiveFaqs();
  if (topic === 'overview') {
    const entries = [cancellationPolicy, seatHoldPolicy, checkInPolicy].map(termEntry);
    const luggage = faqs.find((faq) => faq.category === 'luggage');
    if (luggage) entries.push(faqEntry(luggage));
    links.unshift({ label: 'Xem toàn bộ điều khoản', href: '/pages/terms' });
    return ok(res, { entries, links }, 'Đây là những quy định quan trọng khi đặt vé và đi xe.');
  }
  const entries = faqs
    .map((faq) => {
      const title = removeVietnameseTones(faq.question.toLowerCase());
      const body = removeVietnameseTones(faq.answer.toLowerCase());
      if (topic === 'e_ticket') {
        const score =
          faq.category === 'general' && /\b(in ve|ve dien tu|ma qr)\b/.test(title + ' ' + body);
        return { faq, score };
      }
      if (topic) return { faq, score: Number(faq.category === topic) };
      return {
        faq,
        score: terms.reduce(
          (sum, word) => sum + (title.includes(word) ? 2 : body.includes(word) ? 1 : 0),
          0,
        ),
      };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(({ faq }) => faqEntry(faq));
  if (!entries.length) links.push({ label: 'Liên hệ hỗ trợ', href: '/pages/contact' });
  return ok(
    res,
    { entries, links },
    entries.length
      ? 'Đây là thông tin từ chính sách và FAQ của nhà xe.'
      : 'Mình chưa tìm thấy câu trả lời phù hợp.',
  );
}

async function booking(req, res) {
  const code = text(req.body?.code).toUpperCase();
  if (!/^[A-F0-9]{24}$/.test(code)) return fail(res, 'Nhập mã đặt chỗ gồm 24 ký tự.', 422);
  try {
    const { booking } = await getBooking(code, req.session.user.id);
    return ok(
      res,
      {
        entries: [
          { title: booking.trip_name, details: [formatDate(booking.departure_time, 'datetime')] },
        ],
        links: [{ label: 'Mở chi tiết vé', href: '/bookings/' + booking.code }],
      },
      'Mình đã tìm thấy vé trong tài khoản của bạn.',
    );
  } catch (error) {
    if (error.status !== 404) throw error;
    return fail(res, 'Không tìm thấy đơn trong tài khoản của bạn.', 404);
  }
}

function bookingForm(res, { code, email } = {}) {
  return ok(
    res,
    {
      mode: 'booking',
      fields: code ? { code } : {},
      links: email ? [{ label: 'Tra cứu bằng mã đặt chỗ và email', href: '/lookup' }] : [],
    },
    'Bạn có thể tra cứu vé trong tài khoản bằng mã đặt chỗ.',
  );
}

const aiErrors = {
  provider_quota: [429, 'Gemini đã hết hạn mức.'],
  provider_unavailable: [503, 'Gemini đang quá tải.'],
  provider_error: [502, 'Gemini đang gặp lỗi.'],
  invalid_output: [502, 'Gemini trả dữ liệu không hợp lệ.'],
  timeout: [504, 'Gemini phản hồi quá thời gian chờ.'],
};

async function message(req, res) {
  const started = performance.now();
  const input = req.body?.message;
  if (typeof input !== 'string' || input.length > 300 || !input.trim()) {
    return fail(res, 'Nhập tin nhắn từ 1 đến 300 ký tự.', 422);
  }
  if (!isChatbotAiAvailable(req)) return fail(res, 'Ô nhập tự nhiên chưa được bật.', 503);
  const inputText = input.trim();
  const privateDetails = privateBookingDetails(inputText);
  if (privateDetails) return bookingForm(res, privateDetails);
  try {
    if (asksForPolicyOverview(inputText)) return await policyReply(res, 'overview');
    if (!useQuota(req.socket.remoteAddress)) {
      logger.warn('chatbot_ai', {
        error: 'local_quota',
        durationMs: Math.round(performance.now() - started),
      });
      return fail(res, 'Chatbot đã hết lượt hỏi trong hạn mức demo.', 429);
    }

    const result = await classify(inputText);
    const { error } = result;
    const intent =
      error === 'provider_unavailable' || error === 'timeout'
        ? classifyLocally(inputText)
        : result.intent;
    if (!intent) {
      const [status, reply] = aiErrors[error];
      return fail(res, reply, status);
    }
    switch (intent.intent) {
      case 'trips': {
        const { from = '', to = '', date = '' } = intent;
        const fields = { from, to, date };
        if (!from || !to) {
          const missing = from ? 'điểm đến' : to ? 'điểm đi' : 'điểm đi và điểm đến';
          return ok(res, { mode: 'trips', fields }, `Bạn điền thêm ${missing} nhé.`);
        }
        return await tripReply(res, fields);
      }
      case 'policy':
        return await policyReply(res, intent.topic);
      case 'booking':
        return bookingForm(res);
      default:
        return ok(res, {}, 'Bạn có thể dùng Tìm chuyến, Hỏi chính sách hoặc Tra cứu vé.');
    }
  } catch {
    logger.warn('chatbot_ai', {
      error: 'lookup_error',
      durationMs: Math.round(performance.now() - started),
    });
    return fail(res, 'Chatbot chưa tra cứu được dữ liệu.', 500);
  }
}

module.exports = { trips, policy, booking, message };
