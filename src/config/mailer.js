/**
 * Gửi email dùng chung (xác thực tài khoản, vé điện tử...).
 *   const { sendMail } = require('../../../config/mailer');
 *   await sendMail({ to, subject, html, text, attachments });
 * - Nếu đặt GMAIL_APPS_SCRIPT_URL: gửi qua Google Apps Script Web App (HTTPS cổng 443, chạy tốt trên Render Free bằng Gmail cá nhân).
 * - Nếu đặt RESEND_API_KEY: gửi qua Resend HTTPS API (cổng 443, chạy tốt trên Render Free).
 * - Nếu đặt BREVO_API_KEY: gửi qua Brevo HTTPS API (cổng 443, chạy tốt trên Render Free).
 * - Nếu không: gửi qua SMTP (dev dùng Mailpit http://localhost:8025).
 */
const nodemailer = require('nodemailer');
const config = require('./env');
const logger = require('../utils/logger');

const transporter = nodemailer.createTransport({
  host: config.mail.host,
  port: config.mail.port,
  secure: config.mail.secure,
  connectionTimeout: 15_000,
  greetingTimeout: 15_000,
  socketTimeout: 45_000,
  auth: config.mail.user ? { user: config.mail.user, pass: config.mail.password } : undefined,
});

function parseSender(fromValue) {
  const raw = String(fromValue || '').trim();
  const match = raw.match(/^(?:"?([^"<]+)"?\s*)?<([^>]+)>$/);
  if (match) {
    const name = (match[1] || '').trim();
    const email = match[2].trim();
    return name ? { name, email } : { email };
  }
  return { email: raw };
}

function normalizeBrevoAttachments(attachments) {
  if (!Array.isArray(attachments) || attachments.length === 0) return undefined;
  return attachments
    .map((item) => {
      if (!item || !item.filename || !item.content) return null;
      const content = Buffer.isBuffer(item.content)
        ? item.content.toString('base64')
        : Buffer.from(String(item.content)).toString('base64');
      return { name: item.filename, content };
    })
    .filter(Boolean);
}

async function sendViaBrevo({ to, subject, html, text, attachments }) {
  const recipients = (Array.isArray(to) ? to : String(to || '').split(','))
    .map((email) => email.trim())
    .filter(Boolean)
    .map((email) => ({ email }));

  const payload = {
    sender: parseSender(config.mail.from),
    to: recipients,
    subject,
    htmlContent: html,
    textContent: text,
  };

  const brevoAttachments = normalizeBrevoAttachments(attachments);
  if (brevoAttachments && brevoAttachments.length > 0) {
    payload.attachment = brevoAttachments;
  }

  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': config.mail.brevoApiKey,
      'content-type': 'application/json',
      accept: 'application/json',
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    const errorBody = await response.text().catch(() => '');
    throw new Error(`Brevo API error (${response.status}): ${errorBody || response.statusText}`);
  }

  const data = await response.json().catch(() => ({}));
  logger.info(`Mail sent via Brevo API to ${to}: ${subject}`);
  return data;
}

async function sendViaResend({ to, subject, html, text, attachments }) {
  const recipients = (Array.isArray(to) ? to : String(to || '').split(','))
    .map((email) => email.trim())
    .filter(Boolean);

  const payload = {
    from: config.mail.from,
    to: recipients,
    subject,
    html,
  };
  if (text) {
    payload.text = text;
  }

  const resendAttachments = normalizeBrevoAttachments(attachments)?.map((item) => ({
    filename: item.name,
    content: item.content,
  }));
  if (resendAttachments && resendAttachments.length > 0) {
    payload.attachments = resendAttachments;
  }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${config.mail.resendApiKey}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    const errorBody = await response.text().catch(() => '');
    throw new Error(
      `Resend API error (${response.status}) [from=${config.mail.from}]: ${errorBody || response.statusText}`,
    );
  }

  const data = await response.json().catch(() => ({}));
  logger.info(`Mail sent via Resend API to ${to}: ${subject}`);
  return data;
}

async function sendViaGmailAppsScript({ to, subject, html, text, attachments }) {
  const recipients = (Array.isArray(to) ? to : String(to || '').split(','))
    .map((email) => email.trim())
    .filter(Boolean)
    .join(',');

  const sender = parseSender(config.mail.from);
  const payload = {
    secret: config.mail.gmailAppsScriptSecret,
    to: recipients,
    subject,
    html,
    text,
    name: sender.name || 'Bus Ticket',
  };

  if (Array.isArray(attachments) && attachments.length > 0) {
    payload.attachments = attachments
      .map((item) => {
        if (!item || !item.filename || !item.content) return null;
        const content = Buffer.isBuffer(item.content)
          ? item.content.toString('base64')
          : Buffer.from(String(item.content)).toString('base64');
        return {
          name: item.filename,
          contentType: item.contentType || 'application/octet-stream',
          content,
        };
      })
      .filter(Boolean);
  }

  const response = await fetch(config.mail.gmailAppsScriptUrl, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
    },
    body: JSON.stringify(payload),
    redirect: 'follow',
    signal: AbortSignal.timeout(20_000),
  });

  const rawBody = await response.text().catch(() => '');
  if (!response.ok) {
    throw new Error(
      `Gmail Apps Script error (${response.status}): ${rawBody.slice(0, 300) || response.statusText}`,
    );
  }

  let data;
  try {
    data = rawBody ? JSON.parse(rawBody) : {};
  } catch {
    throw new Error(
      'Gmail Apps Script không trả về JSON hợp lệ. Hãy kiểm tra URL Web App (/exec) và quyền truy cập "Anyone".',
    );
  }

  if (data.ok === false) {
    throw new Error(`Gmail Apps Script error: ${data.error || 'Unknown error'}`);
  }

  logger.info(`Mail sent via Gmail Apps Script to ${to}: ${subject}`);
  return data;
}

async function sendMail({ to, subject, html, text, attachments }) {
  if (config.mail.gmailAppsScriptUrl) {
    return sendViaGmailAppsScript({ to, subject, html, text, attachments });
  }

  if (config.mail.resendApiKey) {
    return sendViaResend({ to, subject, html, text, attachments });
  }

  if (config.mail.brevoApiKey) {
    return sendViaBrevo({ to, subject, html, text, attachments });
  }

  const info = await transporter.sendMail({
    from: config.mail.from,
    to,
    subject,
    html,
    text,
    attachments,
  });
  logger.info(`Mail sent to ${to}: ${subject}`);
  return info;
}

module.exports = { transporter, sendMail };
