const createError = require('http-errors');
const { ok } = require('../../../utils/apiResponse');
const { parsePageParams } = require('../../../utils/paginate');
const { parseDay } = require('../../operations/date-range');
const tickets = require('../../operations/e-tickets/tickets.service');
const bookingService = require('../booking.service');
const bookings = require('./bookings-api.model');

const statuses = ['pending', 'expired', 'paid', 'cancelled'];
const isAdmin = (user) => user.role === 'admin';

function positiveInteger(value, field, max = 2147483647) {
  const validType = typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value));
  const number = validType ? Number(value) : NaN;
  if (!Number.isInteger(number) || number < 1 || number > max) {
    throw createError(400, `${field} phải là số nguyên từ 1 đến ${max}.`);
  }
  return number;
}

function bookingData({ guest_session_hash: _guestSessionHash, ...booking }) {
  return booking;
}

async function detailData(code, user) {
  const { booking, seats, payments, canCancel } = await bookingService.getBooking(code, user.id, {
    admin: isAdmin(user),
  });
  const activeSeats =
    booking.status === 'paid' && seats.some((seat) => !seat.ticket_token)
      ? await tickets.issueForBooking(booking)
      : seats;
  return {
    booking: bookingData(booking),
    seats: activeSeats.map(({ ticket_token, ...seat }) => ({
      ...seat,
      ticket_token: booking.status === 'paid' ? ticket_token : null,
    })),
    payments,
    canCancel,
  };
}

async function list(req, res) {
  const user = req.session.user;
  const { code, status, tripId, day, page, perPage } = req.query;
  if (page !== undefined) positiveInteger(page, 'page');
  if (perPage !== undefined) positiveInteger(perPage, 'perPage', 100);
  if (code !== undefined && (typeof code !== 'string' || !/^[A-F0-9]{1,24}$/i.test(code))) {
    throw createError(400, 'Mã đặt chỗ không hợp lệ.');
  }
  if (status !== undefined && !statuses.includes(status)) {
    throw createError(400, 'Trạng thái đơn đặt vé không hợp lệ.');
  }
  return ok(
    res,
    await bookings.list({
      ownerId: isAdmin(user) ? undefined : user.id,
      code: code?.toUpperCase(),
      status,
      tripId: tripId === undefined ? undefined : positiveInteger(tripId, 'tripId'),
      day: day === undefined ? undefined : parseDay(day),
      ...parsePageParams({ page, perPage }, 20),
    }),
  );
}

async function detail(req, res) {
  return ok(res, await detailData(req.params.code, req.session.user));
}

async function hold(req, res) {
  const tripId = positiveInteger(req.body?.tripId, 'tripId');
  const seatCodes = req.body?.seatCodes;
  if (!Array.isArray(seatCodes)) throw createError(400, 'seatCodes phải là danh sách mã ghế.');
  const booking = await bookingService.holdSeats(tripId, seatCodes, req.session.user.id);
  res.location('/api/bookings/' + booking.code);
  return ok(res, bookingData(booking), 'Đã giữ ghế.', 201);
}

async function checkout(req, res) {
  const user = req.session.user;
  const { contactName, contactEmail, contactPhone, passengerNames, pickupStopId, dropoffStopId } =
    req.body || {};
  if (!Array.isArray(passengerNames)) {
    throw createError(400, 'passengerNames phải là danh sách tên hành khách theo thứ tự ghế.');
  }
  await bookingService.checkoutAndPay(req.params.code, user.id, {
    contactName,
    contactEmail,
    contactPhone,
    passengerNames,
    pickupStopId: positiveInteger(pickupStopId, 'pickupStopId'),
    dropoffStopId: positiveInteger(dropoffStopId, 'dropoffStopId'),
  });
  return ok(res, await detailData(req.params.code, user), 'Đã thanh toán.');
}

async function cancel(req, res) {
  const user = req.session.user;
  await bookingService.cancel(req.params.code, user.id, { admin: isAdmin(user) });
  return ok(res, await detailData(req.params.code, user), 'Đã hủy đơn đặt vé.');
}

module.exports = { list, detail, hold, checkout, cancel };
