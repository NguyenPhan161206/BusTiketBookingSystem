const dns = require('node:dns').promises;
const { sendMail } = require('../../../config/mailer');
const config = require('../../../config/env');
const logger = require('../../../utils/logger');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isValidEmailFormat(email) {
  if (typeof email !== 'string') return false;
  return EMAIL_REGEX.test(email.trim());
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function resolveMxWithTimeout(domain, timeoutMs = 5000) {
  let timer;
  try {
    return await Promise.race([
      dns.resolveMx(domain),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          const err = new Error('DNS MX lookup timeout');
          err.code = 'ETIMEOUT';
          reject(err);
        }, timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Kiểm tra tên miền email có bản ghi MX hợp lệ để nhận thư hay không.
 */
async function hasValidMailDomain(email) {
  const normalized = String(email || '')
    .trim()
    .toLowerCase();
  const atIndex = normalized.lastIndexOf('@');
  if (atIndex === -1) {
    return { valid: false, reason: 'Địa chỉ email không đúng định dạng.' };
  }

  const domain = normalized.slice(atIndex + 1);
  if (!domain || !domain.includes('.')) {
    return {
      valid: false,
      reason: 'Tên miền email không hợp lệ.',
    };
  }

  try {
    const records = await resolveMxWithTimeout(domain);
    const hasExchange =
      Array.isArray(records) && records.some((record) => record.exchange && record.exchange.trim());
    if (!hasExchange) {
      return {
        valid: false,
        reason: 'Tên miền email không tồn tại hoặc không thể nhận thư xác thực.',
      };
    }
    return { valid: true };
  } catch (err) {
    if (err.code === 'ENOTFOUND' || err.code === 'ENODATA' || err.code === 'EBADNAME') {
      return {
        valid: false,
        reason: 'Tên miền email không tồn tại hoặc không thể nhận thư xác thực.',
      };
    }

    // Lỗi DNS tạm thời (timeout, mạng chập chờn...) -> ghi log và để bước gửi SMTP kiểm tra tiếp
    logger.warn(`Không thể tra cứu MX cho domain "${domain}": ${err.code || err.message}`);
    return { valid: true };
  }
}

/**
 * Gửi email chứa liên kết xác thực tài khoản.
 * Ném lỗi nếu SMTP không gửi được email.
 */
async function sendVerificationEmail({ to, fullName, token }) {
  const recipient = String(to || '').trim();
  const safeName = escapeHtml(fullName || 'bạn');
  const verifyUrl = `${config.appUrl}/auth/verify-email?token=${encodeURIComponent(token)}`;

  return sendMail({
    to: recipient,
    subject: '[Bus Ticket] Xác thực tài khoản của bạn',
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px;">
        <h2 style="color: #0d6efd; margin-top: 0;">Chào mừng bạn đến với Bus Ticket!</h2>
        <p>Xin chào <strong>${safeName}</strong>,</p>
        <p>Cảm ơn bạn đã đăng ký tài khoản. Để kích hoạt tài khoản và sử dụng đầy đủ các dịch vụ, vui lòng nhấn vào nút bên dưới để xác thực địa chỉ email:</p>
        <p style="text-align: center; margin: 30px 0;">
          <a href="${verifyUrl}" style="background-color: #0d6efd; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 6px; font-weight: bold; display: inline-block;">Xác thực tài khoản</a>
        </p>
        <p style="color: #64748b; font-size: 14px;">Hoặc dán liên kết sau vào trình duyệt của bạn:<br>
          <a href="${verifyUrl}" style="color: #0d6efd; word-break: break-all;">${verifyUrl}</a>
        </p>
        <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
        <p style="color: #94a3b8; font-size: 12px; margin-bottom: 0;">Nếu bạn không thực hiện đăng ký này, vui lòng bỏ qua email này.</p>
      </div>
    `,
  });
}

module.exports = {
  isValidEmailFormat,
  hasValidMailDomain,
  sendVerificationEmail,
};
