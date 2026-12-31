'use strict';

const express = require('express');
const { createHmac, randomInt, timingSafeEqual } = require('node:crypto');
const { z } = require('zod');
const config = require('../config');
const { getDb } = require('../db');
const { parse, phone } = require('../utils/validation');
const { ApiError, asyncHandler } = require('../utils/http');
const { publicUser } = require('../utils/serialize');
const { authRequired, signToken } = require('../middleware/auth');
const { verifyPassword, burnCompare } = require('../services/passwords');
const guard = require('../services/loginGuard');

const router = express.Router();
const roles = z.enum(['admin', 'operator']);
const requestSchema = z.object({ phone, role: roles.optional() }).strict();
const verifySchema = z.object({ phone, code: z.string().regex(/^\d{6}$/), role: roles.optional() }).strict();
const passwordLoginSchema = z.object({
  username: z.string().trim().min(1).max(60).transform((value) => value.toLowerCase()),
  password: z.string().min(1).max(72),
  role: roles.optional(),
}).strict();
const GENERIC_OTP_MESSAGE = 'اگر این شماره برای حساب فعال پنل ثبت شده باشد، کد ورود ارسال می‌شود.';
const OTP_FAILED = 'کد ورود معتبر نیست یا زمان آن تمام شده است. دوباره کد بگیرید.';
const OTP_SMS_TEMPLATE = 'کد تأیید شما برای ورود به اپلیکیشن خودروچاره:\n{code}\nلطفاً این کد را در اختیار دیگران قرار ندهید.';

function digest(id, phoneNumber, code) {
  return createHmac('sha256', config.operatorOtp.hmacSecret)
    .update(`${id}\n${phoneNumber}\n${code}`)
    .digest('hex');
}

function equalHex(left, right) {
  if (!/^[a-f0-9]{64}$/i.test(left || '') || !/^[a-f0-9]{64}$/i.test(right || '')) return false;
  return timingSafeEqual(Buffer.from(left, 'hex'), Buffer.from(right, 'hex'));
}

router.post('/login', asyncHandler(async (req, res) => {
  const input = parse(passwordLoginSchema, req.body);
  guard.assertIpAllowed(req);
  guard.assertPairAllowed(req, input.username);

  const db = await getDb();
  const user = await db.one('SELECT * FROM users WHERE username=$1', [input.username]);
  if (!user) {
    await burnCompare(input.password);
    guard.registerFailure(req, input.username);
    throw new ApiError(401, 'نام کاربری یا رمز عبور اشتباه است.', 'INVALID_CREDENTIALS');
  }

  const matches = await verifyPassword(input.password, user.password_hash);
  if (!matches) {
    const state = guard.nextAttemptState(user.failed_attempts);
    await db.query('UPDATE users SET failed_attempts=$1,locked_until=$2 WHERE id=$3', [state.failedAttempts, state.lockedUntil, user.id]);
    guard.registerFailure(req, input.username);
    throw new ApiError(401, 'نام کاربری یا رمز عبور اشتباه است.', 'INVALID_CREDENTIALS');
  }

  if (guard.accountLockedMinutes(user) > 0) {
    throw new ApiError(429, `به دلیل تلاش‌های ناموفق، ورود این حساب تا ${guard.accountLockedMinutes(user)} دقیقه دیگر قفل است.`, 'ACCOUNT_LOCKED');
  }
  if (!user.is_active) throw new ApiError(403, 'حساب کاربری غیرفعال است.', 'USER_DISABLED');
  if (input.role && input.role !== user.role) {
    throw new ApiError(403, `این حساب از نوع «${user.role === 'admin' ? 'مدیر' : 'اپراتور'}» است. بخش ورود درست را انتخاب کنید.`, 'ROLE_MISMATCH');
  }

  guard.registerSuccess(req, input.username);
  await db.query('UPDATE users SET last_login_at=NOW(),failed_attempts=0,locked_until=NULL WHERE id=$1', [user.id]);
  const token = signToken(user);
  res.set('Cache-Control', 'no-store').json({ token, user: publicUser({ ...user, last_login_at: new Date() }), expiresIn: config.jwt.expiresIn });
}));

router.post('/otp/request', asyncHandler(async (req, res) => {
  const { phone: phoneNumber, role } = parse(requestSchema, req.body);
  guard.assertIpAllowed(req);
  const db = await getDb();
  const users = await db.many(
    `SELECT id,phone,role FROM users WHERE phone=$1 AND role IN ('admin','operator') AND is_active=TRUE AND ($2::text IS NULL OR role=$2) ORDER BY id LIMIT 2`,
    [phoneNumber, role || null]
  );
  if (users.length !== 1) {
    guard.registerFailure(req, phoneNumber);
    return res.status(202).set('Cache-Control', 'no-store').json({ message: GENERIC_OTP_MESSAGE, retryAfterSeconds: config.operatorOtp.cooldownSeconds });
  }
  guard.assertPairAllowed(req, phoneNumber);
  if (!config.loadSms.enabled || !config.loadSms.key || !config.operatorOtp.hmacSecret) {
    throw new ApiError(503, 'ارسال کد ورود پنل پیکربندی نشده است.', 'OTP_NOT_CONFIGURED');
  }

  const challenge = await db.transaction(async (tx) => {
    const user = await tx.one('SELECT id,phone,is_active,role FROM users WHERE id=$1 FOR UPDATE', [users[0].id]);
    if (!user || !user.is_active || user.phone !== phoneNumber || !['admin', 'operator'].includes(user.role)) return null;
    if (user.role !== 'admin') {
      const latest = await tx.one("SELECT created_at FROM operator_login_otps WHERE phone=$1 AND status IN ('SENDING','SENT') ORDER BY id DESC LIMIT 1", [phoneNumber]);
      if (latest && Date.now() - Date.parse(latest.created_at) < config.operatorOtp.cooldownSeconds * 1000) {
        throw new ApiError(429, 'کمی صبر کنید و سپس دوباره کد بگیرید.', 'OTP_COOLDOWN');
      }
      const hourly = Number(await tx.scalar("SELECT COUNT(*)::int FROM operator_login_otps WHERE phone=$1 AND created_at>NOW()-INTERVAL '1 hour'", [phoneNumber]));
      if (hourly >= 6) throw new ApiError(429, 'سقف دریافت کد ورود این شماره در یک ساعت پر شده است.', 'OTP_RATE_LIMIT');
    }
    await tx.query("UPDATE operator_login_otps SET status='INVALIDATED' WHERE phone=$1 AND status IN ('SENDING','SENT')", [phoneNumber]);
    const code = String(randomInt(100000, 1000000));
    const created = await tx.one(
      `INSERT INTO operator_login_otps(user_id,phone,code_hash,expires_at)
       VALUES($1,$2,'pending',$3) RETURNING id`,
      [user.id, phoneNumber, new Date(Date.now() + config.operatorOtp.ttlSeconds * 1000)]
    );
    await tx.query('UPDATE operator_login_otps SET code_hash=$2 WHERE id=$1', [created.id, digest(created.id, phoneNumber, code)]);
    return { id: created.id, code };
  });

  if (!challenge) return res.status(202).set('Cache-Control', 'no-store').json({ message: GENERIC_OTP_MESSAGE, retryAfterSeconds: config.operatorOtp.cooldownSeconds });
  try {
    const sender = require('../services/smsHttps').createHttpsSmsClient(config.loadSms.key, { baseUrl: config.loadSms.baseUrl, timeout: 10000 });
    const message = OTP_SMS_TEMPLATE.replace('{code}', challenge.code);
    const delivery = await sender.send(config.loadSms.sender, phoneNumber, message);
    if (delivery?.resultCode !== 0 || !(Number(delivery.batchSmsId) > 0)) throw new Error('SMS provider rejected request');
    await db.query("UPDATE operator_login_otps SET status='SENT',sent_at=NOW() WHERE id=$1 AND status='SENDING'", [challenge.id]);
  } catch {
    await db.query("UPDATE operator_login_otps SET status='FAILED' WHERE id=$1 AND status='SENDING'", [challenge.id]).catch(() => {});
    throw new ApiError(503, 'ارسال پیامک انجام نشد. کمی بعد دوباره تلاش کنید.', 'OTP_DELIVERY_FAILED');
  }
  guard.registerSuccess(req, phoneNumber);
  res.status(202).set('Cache-Control', 'no-store').json({ message: GENERIC_OTP_MESSAGE, retryAfterSeconds: config.operatorOtp.cooldownSeconds, expiresInSeconds: config.operatorOtp.ttlSeconds });
}));

router.post('/otp/verify', asyncHandler(async (req, res) => {
  const input = parse(verifySchema, req.body);
  guard.assertIpAllowed(req);
  guard.assertPairAllowed(req, input.phone);
  const db = await getDb();
  const user = await db.transaction(async (tx) => {
    const challenge = await tx.one(
      `SELECT id,user_id,phone,code_hash,attempts,expires_at FROM operator_login_otps
       WHERE phone=$1 AND status='SENT' AND consumed_at IS NULL AND expires_at>NOW()
       ORDER BY id DESC LIMIT 1 FOR UPDATE`, [input.phone]
    );
    if (!challenge) return null;
    if (challenge.attempts >= 5) {
      await tx.query("UPDATE operator_login_otps SET status='LOCKED' WHERE id=$1", [challenge.id]);
      return null;
    }
    const matches = equalHex(challenge.code_hash, digest(challenge.id, input.phone, input.code));
    await tx.query('UPDATE operator_login_otps SET attempts=attempts+1 WHERE id=$1', [challenge.id]);
    if (!matches) {
      if (Number(challenge.attempts) + 1 >= 5) await tx.query("UPDATE operator_login_otps SET status='LOCKED' WHERE id=$1", [challenge.id]);
      return null;
    }
    const account = await tx.one("SELECT * FROM users WHERE id=$1 AND phone=$2 AND role IN ('admin','operator') AND is_active=TRUE AND ($3::text IS NULL OR role=$3) FOR UPDATE", [challenge.user_id, input.phone, input.role || null]);
    if (!account) return null;
    await tx.query("UPDATE operator_login_otps SET status='CONSUMED',consumed_at=NOW() WHERE id=$1", [challenge.id]);
    await tx.query('UPDATE users SET last_login_at=NOW(),failed_attempts=0,locked_until=NULL WHERE id=$1', [account.id]);
    return { ...account, last_login_at: new Date() };
  });
  if (!user) {
    guard.registerFailure(req, input.phone);
    throw ApiError.unauthorized(OTP_FAILED);
  }
  guard.registerSuccess(req, input.phone);
  const token = signToken(user);
  res.set('Cache-Control', 'no-store').json({ token, user: publicUser(user), expiresIn: config.jwt.expiresIn });
}));

router.get('/me', authRequired, asyncHandler(async (req, res) => res.json({ user: publicUser(req.user) })));
router.post('/logout', (_req, res) => res.json({ message: 'از حساب خارج شدید.' }));

module.exports = router;
module.exports.OTP_SMS_TEMPLATE = OTP_SMS_TEMPLATE;
