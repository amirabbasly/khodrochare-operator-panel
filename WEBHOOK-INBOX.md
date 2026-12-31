# Webhook Inbox

## Configure

Generate independent keys in the backend folder:

```sh
node scripts/generate-webhook-keys.js
```

Store the generated keys only in the API environment and in the sending systems' secret stores:

```dotenv
PANEL_WEBHOOK_KEYS=website:REPLACE_WITH_KEY,app:REPLACE_WITH_KEY,safir:REPLACE_WITH_KEY
```

Do not put these keys in browser code or a public repository.

## Send an event

```text
POST https://panel.khodrochare.ir/api/webhooks/{source}
X-API-Key: {secret-for-this-source}
Content-Type: application/json
```

Example body:

```json
{
  "eventId": "order-2026-0001",
  "eventType": "order.created",
  "occurredAt": "2026-12-29T10:00:00Z",
  "data": { "orderId": "order-2026-0001", "status": "created" }
}
```

The `(source, eventId)` pair is idempotent. Supported source names are `website`, `app`, and `safir`, matching their configured keys. Administrators can review recent events under Webhook Inbox in the panel.

Deploy the API and web services with:

```sh
docker compose --env-file .env.docker up -d --build
```
