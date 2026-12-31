#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR="${APP_DIR:-/var/www/khodrochare-panel}"
cd "$APP_DIR"

if [[ "${1:-}" == "--pull" ]]; then
  git pull --ff-only
elif [[ $# -gt 0 ]]; then
  echo "Usage: bash deploy/docker-up.sh [--pull]" >&2
  exit 2
fi

[[ -f .env ]] || { echo "خطا: فایل .env در ریشه پروژه پیدا نشد." >&2; exit 1; }
[[ -f .env.docker ]] || { echo "خطا: فایل .env.docker پیدا نشد؛ پورت‌های وب و API را در آن تنظیم کنید." >&2; exit 1; }

# .env is loaded automatically by Compose. This file only overrides Docker host ports.
set -a
# shellcheck disable=SC1091
source .env.docker
set +a

require_env() {
  local key="$1"
  if ! grep -Eq "^${key}=.+$" .env .env.docker; then
    echo "خطا: مقدار ${key} در .env یا .env.docker تنظیم نشده است." >&2
    exit 1
  fi
}

for key in JWT_SECRET DB_PASSWORD PANEL_ADMIN_PHONE NIAZPARDAZ_API_KEY; do
  require_env "$key"
done

API_PORT="${API_PORT:-4100}"
WEB_PORT="${WEB_PORT:-3100}"
if [[ ! "$API_PORT" =~ ^[0-9]+$ || ! "$WEB_PORT" =~ ^[0-9]+$ ]]; then
  echo "خطا: API_PORT و WEB_PORT باید فقط شماره پورت باشند (مثلاً 4100 و 3200)، نه آدرس IP." >&2
  exit 1
fi
if [[ "$API_PORT" == "4000" ]]; then
  echo "خطا: پورت ۴۰۰۰ متعلق به بک‌اند اصلی است؛ برای پنل API_PORT=4100 بگذارید." >&2
  exit 1
fi

echo "بالا آوردن دیتابیس، API و وب پنل..."
docker compose up -d --build

echo "انتظار برای سلامت API..."
api_ready=false
for _ in $(seq 1 40); do
  if curl --silent --fail "http://127.0.0.1:${API_PORT}/api/health" >/dev/null; then
    api_ready=true
    break
  fi
  sleep 2
done
if [[ "$api_ready" != true ]]; then
  docker compose ps
  docker compose logs --tail=80 api
  echo "خطا: API سالم بالا نیامد؛ لاگ بالا را بررسی کنید." >&2
  exit 1
fi

echo "اجرای migration (قابل تکرار و بدون حذف داده‌ها)..."
docker compose exec -T api npm run migrate

if ! curl --silent --fail "http://127.0.0.1:${WEB_PORT}/login" >/dev/null; then
  docker compose ps
  docker compose logs --tail=80 web
  echo "خطا: صفحه ورود وب پاسخ سالم نداد." >&2
  exit 1
fi

docker compose ps
echo "پنل آماده است: https://panel.khodrochare.ir"
