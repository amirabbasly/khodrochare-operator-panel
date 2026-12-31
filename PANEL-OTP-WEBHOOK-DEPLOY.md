# Panel phone OTP and inbound webhook deployment

## Required environment settings

Set these values in the operator-panel backend `.env` (not in the Next.js frontend):

```dotenv
# Used only to fill the first existing administrator record if its phone is empty.
# For a fresh database it is required to create the first OTP-enabled administrator.
PANEL_ADMIN_PHONE=09XXXXXXXXX

# Use a private random secret, independent of the JWT secret.
OPERATOR_OTP_HMAC_SECRET=REPLACE_WITH_A_PRIVATE_RANDOM_SECRET
OPERATOR_OTP_TTL_SECONDS=120
OPERATOR_OTP_COOLDOWN_SECONDS=60

# Paste the output of scripts/generate-webhook-keys.js here.
PANEL_WEBHOOK_KEYS=website:REPLACE_WITH_KEY,app:REPLACE_WITH_KEY,safir:REPLACE_WITH_KEY
```

Generate three independent webhook keys from the backend folder:

```sh
node scripts/generate-webhook-keys.js
```

Copy the complete output to `PANEL_WEBHOOK_KEYS`. Keep these values only in backend environment settings and in the sending systems' secret stores. Do not put them in the browser or a public repository.

## OTP login behavior

An administrator creates an operator/admin record with a unique phone number in Panel → Operators. The person requests an OTP at the panel login page, and the backend sends the code through the configured NiazPardaz SMS service. Codes expire after two minutes by default, can be requested once per minute, and allow at most five verification attempts. Existing administrators whose phone field is empty can have it filled on the next backend migration using `PANEL_ADMIN_PHONE`; an existing non-empty phone is left unchanged.

Configure the SMS settings already used by this backend (`NIAZPARDAZ_API_KEY`, `NIAZPARDAZ_SENDER`, and `NIAZPARDAZ_BASE_URL`) before enabling OTP login.

### First administrator setup

1. In the project-root `.env`, set `PANEL_ADMIN_PHONE` to the manager's real mobile number in `09XXXXXXXXX` format. Also set the actual `DB_USER`, `DB_NAME`, and `DB_PASSWORD` for the existing panel database.
2. Run `docker compose up -d --build`. The API runs migrations on startup. It creates an admin on an empty database, fills an unassigned admin phone, or promotes the active account already using the configured phone. An inactive account with that phone is left unchanged and reported as an error.
3. Open `https://panel.khodrochare.ir`, enter that exact number and request the login code. For later managers/operators, an existing admin creates their account with a unique phone under Operators; each person then requests their own code.

The SMS body now matches the customer app's OTP template. Register/use this exact body in the SMS provider's approved template if your sender requires provider-side template approval:

```text
کد تأیید شما برای ورود به اپلیکیشن خودروچاره:
{code}
لطفاً این کد را در اختیار دیگران قرار ندهید.
```

`{code}` is replaced by the one-time code. The panel code expires after two minutes by default, while the message intentionally stays identical to the app template.

## Webhook request

The endpoint is proxied on the panel host:

```text
POST https://panel.khodrochare.ir/api/webhooks/{source}
X-API-Key: {secret-for-this-source}
Content-Type: application/json
```

Example payload:

```json
{
  "eventId": "order-2026-0001",
  "eventType": "order.created",
  "occurredAt": "2026-12-29T10:00:00Z",
  "data": {
    "orderId": "2026-0001",
    "status": "created"
  }
}
```

Use `website`, `app`, or `safir` as the source name, matching the corresponding key. The same `(source, eventId)` is idempotent: a retry is accepted without creating a duplicate. The endpoint accepts JSON bodies up to 64 KiB. Administrators can review the latest 100 events under Webhook inbox in the panel.

## Deploy

1. Back up the operator-panel database.
2. Add the environment values to the backend `.env`; keep the current administrator phone if it is already populated, or set `PANEL_ADMIN_PHONE` if it is empty.
3. Deploy backend and frontend changes.
4. Run the existing backend migration so the OTP and webhook tables are created: `npm run migrate`.
5. Restart the backend and frontend processes.
6. Request and verify an OTP, then send one webhook event and confirm it appears in Webhook inbox.

The legacy database username/password columns are retained for existing reporting and migration compatibility, but no login or password-change endpoint uses them.
