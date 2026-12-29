-- ============================================================
--  پنل CRM امداد خودرو — اسکیمای پایگاه داده PostgreSQL
--  همه‌ی دستورات idempotent هستند (اجرای مجدد بی‌خطر است)
-- ============================================================

CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  first_name    VARCHAR(80)  NOT NULL,
  last_name     VARCHAR(80)  NOT NULL,
  username      VARCHAR(60)  NOT NULL UNIQUE,
  password_hash TEXT         NOT NULL,
  phone         VARCHAR(20),
  national_id   VARCHAR(10),
  role          VARCHAR(20)  NOT NULL DEFAULT 'operator',
  is_active     BOOLEAN      NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  -- ستون‌های امنیتی: نسخه‌ی توکن، شمارش تلاش ناموفق و قفل موقت حساب
  password_changed_at TIMESTAMPTZ,
  token_version   INTEGER     NOT NULL DEFAULT 0,
  failed_attempts INTEGER     NOT NULL DEFAULT 0,
  locked_until    TIMESTAMPTZ,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  CONSTRAINT users_role_check CHECK (role IN ('admin', 'operator'))
);

CREATE TABLE IF NOT EXISTS panel_webhook_events (
  id BIGSERIAL PRIMARY KEY,
  source VARCHAR(40) NOT NULL,
  event_id VARCHAR(120) NOT NULL,
  event_type VARCHAR(120) NOT NULL,
  occurred_at TIMESTAMPTZ,
  payload JSONB NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (source, event_id)
);
CREATE INDEX IF NOT EXISTS panel_webhook_events_received_idx ON panel_webhook_events (received_at DESC);

CREATE TABLE IF NOT EXISTS operator_login_otps (
  id BIGSERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  phone VARCHAR(20) NOT NULL,
  code_hash CHAR(64) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'SENDING' CHECK (status IN ('SENDING','SENT','CONSUMED','INVALIDATED','LOCKED','FAILED')),
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at TIMESTAMPTZ,
  consumed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS operator_login_otps_phone_created_idx ON operator_login_otps (phone, created_at DESC);

CREATE TABLE IF NOT EXISTS zones (
  id         SERIAL PRIMARY KEY,
  name       VARCHAR(80) NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cities (
  id         SERIAL PRIMARY KEY,
  name       VARCHAR(80) NOT NULL UNIQUE,
  zone_id    INTEGER     NOT NULL REFERENCES zones (id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS iran_locations (
  id SERIAL PRIMARY KEY,
  province_name VARCHAR(80) NOT NULL,
  city_name VARCHAR(100) NOT NULL,
  area_name VARCHAR(120) NOT NULL DEFAULT '',
  aliases TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (province_name, city_name, area_name)
);
CREATE INDEX IF NOT EXISTS idx_iran_locations_city ON iran_locations(city_name);
CREATE INDEX IF NOT EXISTS idx_iran_locations_area ON iran_locations(area_name);

CREATE TABLE IF NOT EXISTS partner_locations (
 id SERIAL PRIMARY KEY,
 kind VARCHAR(30) NOT NULL CHECK(kind IN ('PARTS_DEALER','WORKSHOP')),
 name VARCHAR(150) NOT NULL,contact_name VARCHAR(120),phone VARCHAR(11),landline VARCHAR(11),
 province VARCHAR(80),city VARCHAR(80) NOT NULL,district VARCHAR(100),address TEXT NOT NULL,
 license_number VARCHAR(100),services TEXT,notes TEXT,is_active BOOLEAN NOT NULL DEFAULT TRUE,
 search_text TEXT NOT NULL DEFAULT '',version INTEGER NOT NULL DEFAULT 0,
 created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_partner_locations_kind_city ON partner_locations(kind,city,is_active);

CREATE TABLE IF NOT EXISTS rescuers (
  id          SERIAL PRIMARY KEY,
  first_name  VARCHAR(80) NOT NULL,
  last_name   VARCHAR(80) NOT NULL,
  phone       VARCHAR(20),
  vehicle     VARCHAR(80) NOT NULL,
  plate       VARCHAR(30) NOT NULL,
  zone_id     INTEGER REFERENCES zones (id) ON DELETE SET NULL,
  city_id     INTEGER REFERENCES cities (id) ON DELETE SET NULL,
  activity_latitude DOUBLE PRECISION,
  activity_longitude DOUBLE PRECISION,
  activity_radius_km INTEGER NOT NULL DEFAULT 60 CHECK (activity_radius_km BETWEEN 1 AND 60),
  work_type   VARCHAR(20) NOT NULL DEFAULT 'both',
  is_active   BOOLEAN     NOT NULL DEFAULT TRUE,
  notes       TEXT,
  search_text TEXT,
  merged_work_types TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT rescuers_work_type_check
    CHECK (work_type IN ('transport', 'onsite_repair', 'both', 'garage'))
);

CREATE TABLE IF NOT EXISTS loads (
  id             SERIAL PRIMARY KEY,
  load_date      DATE         NOT NULL DEFAULT CURRENT_DATE,
  vehicle_name   VARCHAR(120) NOT NULL,
  customer_phone VARCHAR(20)  NOT NULL,
  car_problem    VARCHAR(200) NOT NULL,
  customer_name  VARCHAR(120) NOT NULL,
  rescuer_id     INTEGER REFERENCES rescuers (id) ON DELETE SET NULL,
  rescuer_name   VARCHAR(120),
  address        TEXT,
  description    TEXT,
  zone_id        INTEGER REFERENCES zones (id) ON DELETE SET NULL,
  city_id        INTEGER REFERENCES cities (id) ON DELETE SET NULL,
  origin_latitude DOUBLE PRECISION,
  origin_longitude DOUBLE PRECISION,
  status         VARCHAR(20)  NOT NULL DEFAULT 'pending',
  cancel_reason  VARCHAR(200),
  follow_up      VARCHAR(20)  NOT NULL DEFAULT 'not_done',
  -- ---------- اطلاعات مالی ----------
  amount_received   BIGINT       NOT NULL DEFAULT 0,
  load_type         VARCHAR(20)  NOT NULL DEFAULT 'transport',
  garage_dispatched BOOLEAN      NOT NULL DEFAULT FALSE,
  commission_rate   NUMERIC(5,2) NOT NULL DEFAULT 0,
  commission_amount BIGINT       NOT NULL DEFAULT 0,
  is_paid           BOOLEAN      NOT NULL DEFAULT FALSE,
  paid_at           TIMESTAMPTZ,
  paid_by           INTEGER REFERENCES users (id) ON DELETE SET NULL,
  paid_amount       BIGINT,
  created_by     INTEGER REFERENCES users (id) ON DELETE SET NULL,
  search_text    TEXT,
  created_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  CONSTRAINT loads_status_check CHECK (status IN ('pending', 'confirmed', 'cancelled')),
  CONSTRAINT loads_follow_up_check CHECK (follow_up IN ('done', 'not_done')),
  CONSTRAINT loads_type_check CHECK (load_type IN ('transport', 'onsite_repair', 'garage_dispatch'))
);

-- ---------- امنیت: IPهای مسدودشده (تله‌ی ورود و حمله‌ی بروت‌فورس) ----------
CREATE TABLE IF NOT EXISTS banned_ips (
  ip            VARCHAR(64)  PRIMARY KEY,
  reason        VARCHAR(40)  NOT NULL DEFAULT 'decoy_credentials',
  username      VARCHAR(60),
  user_agent    TEXT,
  attempts      INTEGER      NOT NULL DEFAULT 1,
  is_active     BOOLEAN      NOT NULL DEFAULT TRUE,
  first_seen_at TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  last_seen_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS day_closures (
  day       DATE PRIMARY KEY,
  closed_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
  closed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  note      VARCHAR(200)
);

CREATE INDEX IF NOT EXISTS idx_loads_load_date ON loads (load_date);
CREATE INDEX IF NOT EXISTS idx_loads_status ON loads (status);
CREATE INDEX IF NOT EXISTS idx_loads_zone ON loads (zone_id);
CREATE INDEX IF NOT EXISTS idx_loads_city ON loads (city_id);
CREATE INDEX IF NOT EXISTS idx_loads_rescuer ON loads (rescuer_id);
CREATE INDEX IF NOT EXISTS idx_loads_paid ON loads (is_paid);
CREATE INDEX IF NOT EXISTS idx_loads_type ON loads (load_type);
CREATE INDEX IF NOT EXISTS idx_cities_zone ON cities (zone_id);
CREATE INDEX IF NOT EXISTS idx_rescuers_zone ON rescuers (zone_id);

CREATE TABLE IF NOT EXISTS rescuer_app_links (
 app_user_id VARCHAR(36) PRIMARY KEY,
 rescuer_id INTEGER NOT NULL REFERENCES rescuers(id) ON DELETE RESTRICT,
 verification_status VARCHAR(30) NOT NULL,
 activity_city VARCHAR(150), activity_district VARCHAR(150),
 is_active BOOLEAN NOT NULL DEFAULT TRUE, synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS rescuer_merge_audit (
 id SERIAL PRIMARY KEY, kept_id INTEGER NOT NULL, removed_id INTEGER NOT NULL,
 snapshot TEXT NOT NULL, actor_id INTEGER NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_loads_customer_phone ON loads(customer_phone);
CREATE INDEX IF NOT EXISTS idx_rescuer_app_links_rescuer ON rescuer_app_links(rescuer_id);
CREATE TABLE IF NOT EXISTS load_sms_outbox (
 id SERIAL PRIMARY KEY, load_id INTEGER NOT NULL REFERENCES loads(id) ON DELETE CASCADE,
 recipient_role VARCHAR(10) NOT NULL, phone VARCHAR(11) NOT NULL, message TEXT NOT NULL,
 status VARCHAR(16) NOT NULL DEFAULT 'PENDING', provider_id TEXT, error_code VARCHAR(40),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(load_id,recipient_role,phone)
);
CREATE INDEX IF NOT EXISTS idx_load_sms_status ON load_sms_outbox(status,created_at);

CREATE TABLE IF NOT EXISTS operator_payment_sms (
 id SERIAL PRIMARY KEY, link_id VARCHAR(36) NOT NULL, phone VARCHAR(11) NOT NULL,
 status VARCHAR(16) NOT NULL, provider_id TEXT, error_code VARCHAR(40),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_operator_payment_sms_link ON operator_payment_sms(link_id,created_at DESC);
