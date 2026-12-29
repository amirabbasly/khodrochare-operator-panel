'use strict';

const express = require('express');
const { createHash, timingSafeEqual } = require('node:crypto');
const { z } = require('zod');
const config = require('../config');
const { getDb } = require('../db');
const { ApiError, asyncHandler } = require('../utils/http');
const { parse } = require('../utils/validation');
const { authRequired, adminOnly } = require('../middleware/auth');

const router = express.Router();
const incomingSchema = z.object({
  eventId: z.string().trim().min(1).max(120).regex(/^[A-Za-z0-9._:-]+$/),
  eventType: z.string().trim().min(2).max(120).regex(/^[A-Za-z0-9._:-]+$/),
  occurredAt: z.string().datetime({ offset: true }).optional(),
  data: z.record(z.unknown()),
}).strict();

function safeKeyEqual(received, expected) {
  if (typeof received !== 'string' || typeof expected !== 'string') return false;
  return timingSafeEqual(createHash('sha256').update(received).digest(), createHash('sha256').update(expected).digest());
}

router.post('/:source', asyncHandler(async (req, res) => {
  const source = String(req.params.source || '');
  if (!/^[a-z0-9_-]{2,40}$/.test(source)) throw ApiError.notFound();
  const expected = config.panelWebhookKeys[source];
  if (!expected) throw new ApiError(503, 'وب‌هوک این سامانه هنوز پیکربندی نشده است.', 'WEBHOOK_NOT_CONFIGURED');
  const received = req.get('X-API-Key') || req.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!safeKeyEqual(received, expected)) throw ApiError.unauthorized('کلید وب‌هوک معتبر نیست.');
  const input = parse(incomingSchema, req.body);
  if (Buffer.byteLength(JSON.stringify(input), 'utf8') > 65536) throw ApiError.badRequest('اندازه داده وب‌هوک بیش از حد مجاز است.');
  const db = await getDb();
  const inserted = await db.one(
    `INSERT INTO panel_webhook_events (source,event_id,event_type,occurred_at,payload)
     VALUES ($1,$2,$3,$4,$5::jsonb) ON CONFLICT (source,event_id) DO NOTHING RETURNING id,received_at`,
    [source, input.eventId, input.eventType, input.occurredAt || null, JSON.stringify(input.data)]
  );
  if (inserted) return res.status(202).json({ accepted: true, duplicate: false, id: inserted.id });
  const existing = await db.one('SELECT id FROM panel_webhook_events WHERE source=$1 AND event_id=$2', [source, input.eventId]);
  return res.status(200).json({ accepted: true, duplicate: true, id: existing?.id || null });
}));

router.get('/', authRequired, adminOnly, asyncHandler(async (req, res) => {
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
  const db = await getDb();
  const items = await db.many(
    'SELECT id,source,event_id AS "eventId",event_type AS "eventType",occurred_at AS "occurredAt",payload,received_at AS "receivedAt" FROM panel_webhook_events ORDER BY received_at DESC,id DESC LIMIT $1',
    [limit]
  );
  res.set('Cache-Control', 'no-store').json({ items });
}));

module.exports = router;
