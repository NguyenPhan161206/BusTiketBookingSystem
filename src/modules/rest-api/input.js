const createError = require('http-errors');
const { parsePageParams } = require('../../utils/paginate');

function invalid(field) {
  throw createError(400, 'Giá trị không hợp lệ: ' + field + '.');
}

function integer(value, field, min = 1, max = 2147483647) {
  if (!['number', 'string'].includes(typeof value) || !/^\d+$/.test(String(value))) {
    invalid(field);
  }
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < min || number > max) invalid(field);
  return number;
}

function optionalId(value, field) {
  return value === undefined || value === '' ? undefined : integer(value, field);
}

function string(value, field, max, required = false) {
  if (value === undefined && !required) return '';
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) {
    invalid(field);
  }
  return value.trim();
}

function choice(value, field, options, fallback) {
  if (value === undefined || value === '') {
    if (fallback !== undefined) return fallback;
    invalid(field);
  }
  if (!options.includes(value)) invalid(field);
  return value;
}

function boolean(value, field) {
  if (value === true || value === '1' || value === 'on') return true;
  if (value === false || value === '0' || value === '') return false;
  return invalid(field);
}

function pagination(query, defaultSize) {
  if (query.page !== undefined) integer(query.page, 'page');
  if (query.perPage !== undefined) integer(query.perPage, 'perPage', 1, 100);
  return parsePageParams(query, defaultSize);
}

function databaseError(error) {
  if (error.code === '23505') throw createError(409, 'Dữ liệu này đã tồn tại.');
  if (error.code === '23503')
    throw createError(409, 'Dữ liệu đang được tham chiếu hoặc đã thay đổi.');
  throw error;
}

module.exports = {
  invalid,
  integer,
  optionalId,
  string,
  choice,
  boolean,
  pagination,
  databaseError,
};
