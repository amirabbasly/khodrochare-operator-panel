'use strict';

const bcrypt = require('bcryptjs');
const config = require('../config');
const { getDb, closeDb, runSchema } = require('./index');
const { backfillSearchText } = require('../services/searchIndex');
const { BCRYPT_ROUNDS, hashPassword } = require('../services/passwords');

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

  if (userCount === 0) {
    const { username, password, firstName, lastName } = config.defaultAdmin;
    await db.query(
      `INSERT INTO users (first_name, last_name, username, password_hash, role, is_active)
       VALUES ($1, $2, $3, $4, 'admin', TRUE)`,
      [firstName, lastName, username, hashPassword(password)]
    );
    createdAdmin = true;
  }

  if (!quiet) {
    console.log('✅ مهاجرت پایگاه داده با موفقیت انجام شد.');
    if (createdAdmin) {
      console.log(`👤 حساب مدیر پیش‌فرض ساخته شد → نام کاربری: ${config.defaultAdmin.username}`);
      console.log(`🔑 رمز عبور پیش‌فرض: ${config.defaultAdmin.password}  (حتماً تغییر دهید)`);
    }
  }

  return { createdAdmin };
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
