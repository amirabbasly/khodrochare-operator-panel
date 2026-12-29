'use strict';

const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('dotenv');

// فایل‌های .env ممکن است در ریشه‌ی پروژه یا پوشه‌ی backend باشند
// (dotenv مقادیر موجود را بازنویسی نمی‌کند، پس ترتیب اهمیت دارد)
for (const candidate of [
  path.resolve(process.cwd(), '.env'),
  path.resolve(__dirname, '../../.env'),
  path.resolve(__dirname, '../.env'),
]) {
  if (fs.existsSync(candidate)) dotenv.config({ path: candidate });
}

const env = process.env.NODE_ENV || 'development';
const isProd = env === 'production';

const DEFAULT_JWT_SECRET = 'change-me-in-production-khodrochare-crm-secret';

const config = {
  env,
  isProd,
  isTest: env === 'test',
  port: Number(process.env.PORT || 4000),
  timezone: process.env.APP_TIMEZONE || 'Asia/Tehran',
  loadSms: {
    enabled: (process.env.LOAD_SMS_ENABLED || 'true').trim().toLowerCase() !== 'false',
    key: (process.env.NIAZPARDAZ_API_KEY || '').trim(),
    sender: (process.env.NIAZPARDAZ_SENDER || '10009611').trim(),
    baseUrl: (process.env.NIAZPARDAZ_BASE_URL || 'https://login.niazpardaz.ir/api/v2/RestWebApi').trim(),
  },
  operatorOtp: {
    hmacSecret: (process.env.OPERATOR_OTP_HMAC_SECRET || process.env.JWT_SECRET || DEFAULT_JWT_SECRET).trim(),
    ttlSeconds: Number(process.env.OPERATOR_OTP_TTL_SECONDS || 120),
    cooldownSeconds: Number(process.env.OPERATOR_OTP_COOLDOWN_SECONDS || 60),
  },
  panelWebhookKeys: Object.fromEntries((process.env.PANEL_WEBHOOK_KEYS || '').split(',').map((entry) => {
    const splitAt = entry.indexOf(':');
    if (splitAt < 1) return ['', ''];
    return [entry.slice(0, splitAt).trim(), entry.slice(splitAt + 1).trim()];
  }).filter(([source, key]) => /^[a-z0-9_-]{2,40}$/.test(source) && /^[A-Za-z0-9_-]{40,}$/.test(key))),
  superApp: {
    url: process.env.SUPERAPP_API_URL || 'https://api.khodrochare.ir',
    secret: process.env.OPERATOR_BRIDGE_SECRET || '',
  },

  jwt: {
    secret: process.env.JWT_SECRET || DEFAULT_JWT_SECRET,
    expiresIn: process.env.JWT_EXPIRES_IN || '12h',
  },

  db: {
    // pg  → PostgreSQL واقعی (پیش‌فرض)   |   pgmem → حافظه‌ای برای دمو/تست
    driver: process.env.DB_DRIVER === 'pgmem' ? 'pgmem' : 'pg',
    connectionString: process.env.DATABASE_URL || '',
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 5432),
    user: process.env.DB_USER || 'khodrochare',
    password: process.env.DB_PASSWORD || 'khodrochare',
    database: process.env.DB_NAME || 'khodrochare_crm',
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
    poolMax: Number(process.env.DB_POOL_MAX || 10),
  },

  cors: {
    origins: [...new Set([
      ...(process.env.CORS_ORIGINS || '').split(',').map((o) => o.trim()).filter(Boolean),
      'https://khodrochare.ir',
      'https://crm.khodrochare.ir',
      'https://app.khodrochare.ir',
      'https://safir.khodrochare.ir',
      'https://panel.khodrochare.ir',
    ])],
  },

  // بذر داده‌ی نمایشی هنگام بالا آمدن سرویس (فقط برای دمو / محیط توسعه)
  autoSeed: process.env.AUTO_SEED === 'true' || process.env.DB_DRIVER === 'pgmem',

  defaultAdmin: {
    firstName: process.env.ADMIN_FIRST_NAME || 'مدیر',
    lastName: process.env.ADMIN_LAST_NAME || 'سیستم',
    phone: (process.env.PANEL_ADMIN_PHONE || '').trim(),
  },

  // حساب تله‌ی صفحه‌ی ورود: هر کسی با این مشخصات وارد شود، IP او مسدود می‌شود

  // مسدودسازی خودکار IP بعد از چند تلاش ناموفق ورود
  autoBanAfterFailures: Number(process.env.AUTO_BAN_AFTER_FAILURES || 12),

  loginRateLimit: {
    windowMs: Number(process.env.LOGIN_WINDOW_MS || 10 * 60 * 1000),
    max: Number(process.env.LOGIN_MAX_ATTEMPTS || 30),
  },
};

if (isProd && config.jwt.secret === DEFAULT_JWT_SECRET) {
  throw new Error(
    'JWT_SECRET تعریف نشده است. برای محیط production باید یک کلید امن در متغیرهای محیطی تنظیم شود.'
  );
}

module.exports = config;
