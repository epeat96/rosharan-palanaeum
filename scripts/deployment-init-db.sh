#!/bin/sh
set -eu
# Runs only for an EMPTY Docker Postgres volume. Existing databases need an
# explicit administrator provisioning step; startup never rewrites passwords.
case "${POSTGRES_RUNTIME_USER:-}" in
  ''|*[!a-z0-9_]*) echo 'POSTGRES_RUNTIME_USER must be a safe lowercase role name' >&2; exit 1 ;;
esac
for deployment_value in "${POSTGRES_PASSWORD:-}" "${POSTGRES_RUNTIME_PASSWORD:-}"; do
  case "$deployment_value" in
    *replace*|*change_me*|*secret_pass*|*password*|*placeholder*|'') echo 'Postgres requires non-placeholder deployment passwords' >&2; exit 1 ;;
  esac
  if [ "${#deployment_value}" -lt 16 ]; then echo 'Postgres deployment passwords must be at least 16 characters' >&2; exit 1; fi
done
if [ "$POSTGRES_RUNTIME_USER" = "$POSTGRES_USER" ]; then echo 'Runtime and migration roles must differ' >&2; exit 1; fi
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
\getenv runtime_user POSTGRES_RUNTIME_USER
\getenv runtime_password POSTGRES_RUNTIME_PASSWORD
\getenv db_name POSTGRES_DB
CREATE ROLE :"runtime_user" LOGIN PASSWORD :'runtime_password' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT CONNECT ON DATABASE :"db_name" TO :"runtime_user";
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
SQL
