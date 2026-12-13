/**
 * Đọc và chuẩn hóa biến môi trường. Mọi nơi khác chỉ dùng `config` này,
 * KHÔNG đọc process.env trực tiếp.
 */
const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env'), quiet: true });

const toBool = (value, fallback = false) =>
  value === undefined || value === ''
    ? fallback
    : ['true', '1', 'yes'].includes(String(value).toLowerCase());
const toInt = (value, fallback) => {
  const n = Number.parseInt(value, 10);
  return Number.isNaN(n) ? fallback : n;
};

const env = process.env.NODE_ENV || 'development';
const port = toInt(process.env.PORT, 3000);
const chatbotAiEnabled = toBool(process.env.CHATBOT_AI_ENABLED);

const resendApiKey = (process.env.RESEND_API_KEY || '').trim();
const brevoApiKey = (process.env.BREVO_API_KEY || '').trim();
const gmailAppsScriptUrl = (process.env.GMAIL_APPS_SCRIPT_URL || '').trim();
const gmailAppsScriptSecret = (process.env.GMAIL_APPS_SCRIPT_SECRET || '').trim();
const rawMailFrom = (process.env.MAIL_FROM || '')
  .trim()
  .replace(/^["']|["']$/g, '')
  .trim();
const defaultMailFrom = resendApiKey
  ? 'Bus Ticket <onboarding@resend.dev>'
  : 'Bus Ticket <no-reply@busticket.local>';

const config = {
  env,
  isProduction: env === 'production',
  isTest: env === 'test',
  port,
  host: process.env.APP_HOST || (chatbotAiEnabled ? '127.0.0.1' : undefined),
  appUrl: process.env.APP_URL || `http://localhost:${port}`,

  session: {
    secret: process.env.SESSION_SECRET || 'dev-only-secret',
    cookieSecure: toBool(process.env.COOKIE_SECURE),
    maxAgeMinutes: toInt(process.env.SESSION_MAX_AGE_MINUTES, 120),
  },

  db: {
    host: process.env.DB_HOST || 'localhost',
    port: toInt(process.env.DB_PORT, 5432),
    database: process.env.DB_NAME || 'bus_ticket',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
  },

  mail: {
    host: process.env.SMTP_HOST || 'localhost',
    port: toInt(process.env.SMTP_PORT, 1025),
    secure: toBool(process.env.SMTP_SECURE),
    user: process.env.SMTP_USER || '',
    password: process.env.SMTP_PASSWORD || '',
    from: rawMailFrom || defaultMailFrom,
    brevoApiKey,
    resendApiKey,
    gmailAppsScriptUrl,
    gmailAppsScriptSecret,
  },

  upload: {
    maxSizeMB: toInt(process.env.UPLOAD_MAX_SIZE_MB, 5),
  },

  rateLimit: {
    max: toInt(process.env.RATE_LIMIT_MAX, 1000),
  },

  chatbot: {
    enabled: chatbotAiEnabled,
    apiKey: (process.env.GEMINI_API_KEY || '').trim(),
  },

  seedOnStart: toBool(process.env.SEED_ON_START),
};

if (config.isProduction && config.session.secret === 'dev-only-secret') {
  throw new Error('SESSION_SECRET phải được đặt khi chạy production.');
}

module.exports = config;
