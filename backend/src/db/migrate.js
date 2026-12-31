'use strict';

const bcrypt = require('bcryptjs');
const config = require('../config');
const { getDb, closeDb, runSchema } = require('./index');
const { backfillSearchText } = require('../services/searchIndex');
const { hashPassword } = require('../services/passwords');

/** اگر ستون وجود نداشت، آن را اضافه می‌کند (مهاجرت سازگار با نسخه‌های قبلی) */
async function ensureColumn(db, table, column, definition) {
  try {
    await db.query(`SELECT ${column} FROM ${table} LIMIT 1`);
    return false;
  } catch (error) {
    await db.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    return true;
  }
}

/**
 * اجرای مهاجرت اسکیما + ساخت حساب مدیر پیش‌فرض (اگر هیچ کاربری وجود نداشته باشد)
 */
async function migrate({ quiet = false } = {}) {
  const db = await getDb();
  await runSchema(db);
  await require('../services/iranGeography').seedIranGeography(db);

  await ensureColumn(db, 'rescuers', 'merged_work_types', 'TEXT');
  await ensureColumn(db, 'rescuers', 'working_hours', 'TEXT');
  await ensureColumn(db, 'rescuers', 'activity_latitude', 'DOUBLE PRECISION');
  await ensureColumn(db, 'rescuers', 'activity_longitude', 'DOUBLE PRECISION');
  await ensureColumn(db, 'rescuers', 'activity_radius_km', 'INTEGER NOT NULL DEFAULT 60');
  // Keep legacy province-prefixed city values, but normalize them to the actual city name.
  const legacyCities = (await db.many('SELECT id,name FROM cities ORDER BY id')).filter(row => /^(استان|شهرستان|شهر)\s+/u.test(row.name));
  for (const legacy of legacyCities) {
    const cityName = legacy.name.replace(/^(استان|شهرستان|شهر)\s+/u, '').trim();
    if (!cityName || cityName === legacy.name) continue;
    await db.transaction(async tx => {
      const current = await tx.one('SELECT id FROM cities WHERE id=$1 FOR UPDATE', [legacy.id]);
      if (!current) return;
      const existing = await tx.one('SELECT id FROM cities WHERE name=$1 AND id<>$2', [cityName, legacy.id]);
      if (existing) {
        await tx.query('UPDATE rescuers SET city_id=$1 WHERE city_id=$2', [existing.id, legacy.id]);
        await tx.query('UPDATE loads SET city_id=$1 WHERE city_id=$2', [existing.id, legacy.id]);
        await tx.query('DELETE FROM cities WHERE id=$1', [legacy.id]);
      } else await tx.query('UPDATE cities SET name=$1 WHERE id=$2', [cityName, legacy.id]);
    });
  }
  await ensureColumn(db, 'partner_locations', 'working_hours', 'TEXT');
  const addedLoadSearch = await ensureColumn(db, 'loads', 'search_text', 'TEXT');
  await ensureColumn(db, 'loads', 'origin_latitude', 'DOUBLE PRECISION');
  await ensureColumn(db, 'loads', 'origin_longitude', 'DOUBLE PRECISION');
  const addedRescuerSearch = await ensureColumn(db, 'rescuers', 'search_text', 'TEXT');
  if (addedLoadSearch || addedRescuerSearch) {
    const backfilled = await backfillSearchText(db, {
      tables: [
        ...(addedLoadSearch ? ['loads'] : []),
        ...(addedRescuerSearch ? ['rescuers'] : []),
      ],
    });
    if (!quiet) {
      console.log(
        `🔎 ایندکس جست‌وجو بازسازی شد (${backfilled.loads} بار، ${backfilled.rescuers} امدادگر).`
      );
    }
  }

  // ستون‌های امنیتی نسخه‌های جدید (برای پایگاه‌داده‌های قدیمی)
  await ensureColumn(db, 'users', 'token_version', 'INTEGER NOT NULL DEFAULT 0');
  await ensureColumn(db, 'users', 'failed_attempts', 'INTEGER NOT NULL DEFAULT 0');
  await ensureColumn(db, 'users', 'locked_until', 'TIMESTAMPTZ');
  await ensureColumn(db, 'users', 'password_changed_at', 'TIMESTAMPTZ');

  // ستون‌های مالی بارها (سازگار با پایگاه‌داده‌ی نسخه‌های قبلی)
  await ensureColumn(db, 'loads', 'amount_received', 'BIGINT NOT NULL DEFAULT 0');
  await ensureColumn(db, 'loads', 'load_type', "VARCHAR(20) NOT NULL DEFAULT 'transport'");
  await ensureColumn(db, 'loads', 'garage_dispatched', 'BOOLEAN NOT NULL DEFAULT FALSE');
  await ensureColumn(db, 'loads', 'commission_rate', 'NUMERIC(5,2) NOT NULL DEFAULT 0');
  await ensureColumn(db, 'loads', 'commission_amount', 'BIGINT NOT NULL DEFAULT 0');
  await ensureColumn(db, 'loads', 'is_paid', 'BOOLEAN NOT NULL DEFAULT FALSE');
  await ensureColumn(db, 'loads', 'paid_at', 'TIMESTAMPTZ');
  await ensureColumn(db, 'loads', 'paid_by', 'INTEGER');
  await ensureColumn(db, 'loads', 'paid_amount', 'BIGINT');

  // جدول IPهای مسدود برای پایگاه‌داده‌های قدیمی
  await db.query(`CREATE TABLE IF NOT EXISTS banned_ips (
    ip VARCHAR(64) PRIMARY KEY,
    reason VARCHAR(40) NOT NULL DEFAULT 'decoy_credentials',
    username VARCHAR(60),
    user_agent TEXT,
    attempts INTEGER NOT NULL DEFAULT 1,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);

  const userCount = Number(await db.scalar('SELECT COUNT(*)::int AS count FROM users'));
  let createdAdmin = false;
  let promotedAdmin = false;
  const bootstrapPhone = config.defaultAdmin.phone;
  if (bootstrapPhone && !/^09\d{9}$/.test(bootstrapPhone)) {
    throw new Error('PANEL_ADMIN_PHONE must be a mobile number in 09XXXXXXXXX format.');
  }

  if (userCount === 0 && !bootstrapPhone) {
    throw new Error('PANEL_ADMIN_PHONE is required to create the first OTP-enabled panel administrator.');
  }

  if (bootstrapPhone) {
    const result = await db.transaction(async (tx) => {
      const phoneOwner = await tx.one(
        'SELECT id,role,is_active FROM users WHERE phone=$1 ORDER BY id LIMIT 1 FOR UPDATE',
        [bootstrapPhone]
      );

      // The configured bootstrap number may already belong to an operator
      // created earlier. Treat the explicit environment setting as the owner's
      // instruction to use that same account as the initial administrator.
      if (phoneOwner) {
        if (!phoneOwner.is_active) {
          throw new Error('PANEL_ADMIN_PHONE belongs to an inactive panel account. Activate that account before bootstrapping the administrator.');
        }
        if (phoneOwner.role !== 'admin') {
          await tx.query("UPDATE users SET role='admin',updated_at=NOW() WHERE id=$1", [phoneOwner.id]);
          return { promotedAdmin: true };
        }
        return {};
      }

      const unassignedAdmin = await tx.one(
        "SELECT id FROM users WHERE role='admin' AND phone IS NULL ORDER BY id LIMIT 1 FOR UPDATE"
      );
      if (unassignedAdmin) {
        await tx.query('UPDATE users SET phone=$1,updated_at=NOW() WHERE id=$2', [bootstrapPhone, unassignedAdmin.id]);
        return {};
      }

      const { firstName, lastName } = config.defaultAdmin;
      await tx.query(
        `INSERT INTO users (first_name, last_name, username, password_hash, phone, role, is_active)
         VALUES ($1, $2, $3, $4, $5, 'admin', TRUE)`,
        [firstName, lastName, `staff_${Date.now()}`, hashPassword(require('node:crypto').randomBytes(48).toString('base64url')), bootstrapPhone]
      );
      return { createdAdmin: true };
    });
    createdAdmin = Boolean(result?.createdAdmin);
    promotedAdmin = Boolean(result?.promotedAdmin);
  }

  if (!quiet) {
    console.log('✅ مهاجرت پایگاه داده با موفقیت انجام شد.');
    if (createdAdmin) console.log('OTP-enabled default administrator created.');
    if (promotedAdmin) console.log('Configured bootstrap phone account promoted to administrator.');
  }

  return { createdAdmin, promotedAdmin };
}

if (require.main === module) {
  migrate()
    .then(() => closeDb())
    .then(() => process.exit(0))
    .catch((error) => {
      console.error('❌ خطا در مهاجرت پایگاه داده:', error.message);
      process.exit(1);
    });
}

module.exports = { migrate, ensureColumn };
