const { randomBytes } = require('node:crypto');
const QRCode = require('qrcode');
const createError = require('http-errors');
const db = require('../../../db/knex');
const { sendMail } = require('../../../config/mailer');
const logger = require('../../../utils/logger');

const ticketToken = () => randomBytes(24).toString('base64url');
const bookingSeats = (connection, id) => connection('booking_seats').where({ booking_id: id });

async function issue(connection, bookingId) {
  const missing = await bookingSeats(connection, bookingId).whereNull('ticket_token').select('id');
  for (const seat of missing) {
    await connection('booking_seats')
      .where({ id: seat.id })
      .whereNull('ticket_token')
      .update({ ticket_token: ticketToken() });
  }
}

async function issueForBooking(booking, { resend = false } = {}) {
  return db.transaction(async (trx) => {
    const current = await trx('bookings').where({ id: booking.id }).forUpdate().first();
    if (current?.status !== 'paid')
      throw createError(409, 'Vé phải được thanh toán và còn hiệu lực.');
    await issue(trx, current.id);
    if (resend) {
      if (!current.contact_email) throw createError(422, 'Đơn chưa có email liên hệ.');
      const queued = await trx('ticket_emails')
        .where({ booking_id: current.id })
        .whereIn('status', ['pending', 'sending'])
        .first('id');
      if (!queued) await trx('ticket_emails').insert({ booking_id: current.id });
    }
    return bookingSeats(trx, current.id).orderBy('id');
  });
}

async function onPaid(trx, bookingId) {
  await issue(trx, bookingId);
  await trx('ticket_emails')
    .insert({ booking_id: bookingId, delivery_key: 'initial' })
    .onConflict(['booking_id', 'delivery_key'])
    .ignore();
}

function qrImage(token) {
  return QRCode.toBuffer(token, { width: 256, margin: 3, errorCorrectionLevel: 'M' });
}

async function claimDelivery(now) {
  return db.transaction(async (trx) => {
    const job = await trx('ticket_emails')
      .where('available_at', '<=', now)
      .where((query) =>
        query
          .where('status', 'pending')
          .orWhere((stale) => stale.where('status', 'sending').where('claimed_until', '<=', now)),
      )
      .orderBy('id')
      .forUpdate()
      .skipLocked()
      .first();
    if (!job) return null;
    const [claimed] = await trx('ticket_emails')
      .where({ id: job.id })
      .update({
        status: 'sending',
        attempts: job.attempts + 1,
        claim_token: ticketToken(),
        claimed_until: new Date(now.getTime() + 180_000),
        updated_at: now,
      })
      .returning('*');
    return claimed;
  });
}

async function processDelivery(deliver = sendMail, now = new Date()) {
  const job = await claimDelivery(now);
  if (!job) return false;
  const finish = (fields) =>
    db('ticket_emails')
      .where({ id: job.id, claim_token: job.claim_token })
      .update({ ...fields, claim_token: null, claimed_until: null, updated_at: new Date() });
  try {
    const booking = await db('bookings').where({ id: job.booking_id }).first();
    if (booking?.status !== 'paid' || !booking.contact_email) {
      await finish({ status: 'skipped' });
      return true;
    }
    const seats = await bookingSeats(db, booking.id).orderBy('id');
    const attachments = await Promise.all(
      seats.map(async (seat, index) => ({
        filename: `ve-hanh-khach-${index + 1}.png`,
        content: await qrImage(seat.ticket_token),
        contentType: 'image/png',
      })),
    );
    const departure = new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(booking.departure_time);
    await deliver({
      to: booking.contact_email,
      subject: `Vé điện tử Bus Ticket ${booking.code}`,
      text: [
        `Mã đặt chỗ: ${booking.code}`,
        `Chuyến: ${booking.trip_name} · ${departure}`,
        `Điểm đón: ${booking.pickup_name || '—'} · Điểm trả: ${booking.dropoff_name || '—'}`,
        ...seats.map(
          (seat, index) =>
            `${index + 1}. ${seat.passenger_name || 'Hành khách'} · ghế ${seat.seat_code} · mã ${seat.ticket_token}`,
        ),
        'Mỗi ảnh đính kèm là mã QR của một hành khách. Xem ghế hiện tại trong lịch sử đặt vé nếu nhân viên đã đổi ghế.',
      ].join('\n'),
      attachments,
    });
    await finish({ status: 'sent', sent_at: new Date() });
  } catch {
    const status = job.attempts < 5 ? 'pending' : 'failed';
    await finish({ status, available_at: new Date(now.getTime() + 30_000 * job.attempts) });
    logger.warn(`Gửi vé điện tử thất bại cho yêu cầu #${job.id}, lần ${job.attempts}.`);
  }
  return true;
}

function startDeliveryWorker() {
  let active = Promise.resolve();
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    active = processDelivery()
      .catch((error) => {
        logger.error('Không thể xử lý hàng đợi vé điện tử:', error.message);
      })
      .finally(() => {
        running = false;
      });
  }, 2_000);
  timer.unref();
  return () => {
    clearInterval(timer);
    return active;
  };
}

module.exports = { onPaid, issueForBooking, qrImage, processDelivery, startDeliveryWorker };
