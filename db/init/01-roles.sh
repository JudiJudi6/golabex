#!/bin/sh
if [ -z "${DB_MIGRATOR_PASSWORD:-}" ] || [ -z "${DB_APP_PASSWORD:-}" ]; then
  echo "CONFIG_INVALID DB_MIGRATOR_PASSWORD or DB_APP_PASSWORD: is required. Fix: run pnpm env:init" >&2
  exit 1
fi

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
  -v migrator_password="$DB_MIGRATOR_PASSWORD" \
  -v app_password="$DB_APP_PASSWORD" <<'SQL'
CREATE ROLE golabex_migrator LOGIN PASSWORD :'migrator_password';
CREATE ROLE golabex_app LOGIN PASSWORD :'app_password';
CREATE DATABASE golabex OWNER golabex_migrator;
CREATE DATABASE golabex_test OWNER golabex_migrator;
CREATE DATABASE golabex_test_2 OWNER golabex_migrator;
CREATE DATABASE golabex_shadow OWNER golabex_migrator;
REVOKE ALL ON DATABASE postgres, template1, golabex, golabex_test, golabex_test_2, golabex_shadow FROM PUBLIC;
GRANT CONNECT ON DATABASE golabex, golabex_test, golabex_test_2 TO golabex_app;
SQL
