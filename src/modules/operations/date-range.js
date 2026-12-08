const createError = require('http-errors');
const { getTodayDateStr } = require('../trips/utils/trip-formatters');

function parseDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw createError(422, 'Ngày phải có định dạng YYYY-MM-DD.');
  }
  const check = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(check.getTime()) || check.toISOString().slice(0, 10) !== value) {
    throw createError(422, 'Ngày không hợp lệ.');
  }
  return new Date(value + 'T00:00:00+07:00');
}

function dateRange(query, defaultDays = 30) {
  const from = query.from || getTodayDateStr(1 - defaultDays);
  const to = query.to || getTodayDateStr();
  const start = parseDay(from);
  const end = new Date(parseDay(to).getTime() + 86400000);
  if (end <= start) throw createError(422, 'Ngày kết thúc phải từ ngày bắt đầu trở đi.');
  return { from, to, start, end };
}

module.exports = { dateRange, parseDay };
