#!/usr/bin/env bash
# Takes a backup of the live database and proves it can be restored.
#
#   DATABASE_URL='postgres://…' ./scripts/backup-and-verify.sh
#
# Use the direct or session-pooler address (port 5432); the transaction pooler
# (6543) cannot run pg_dump. The source is only read. The backup is restored
# into a throwaway LOCAL database, every table's row count is compared, and the
# throwaway database is dropped.
#
# The file holds children's records: it is written outside the repository,
# readable only by you. Keep it on an encrypted disk and never commit it.
set -euo pipefail

: "${DATABASE_URL:?Set DATABASE_URL to the database to back up}"
OUT_DIR="${BACKUP_DIR:-$HOME/EduNova-backups}"
SCRATCH="edunova_restore_$(date +%s)_$$"
umask 077
mkdir -p "$OUT_DIR"
FILE="$OUT_DIR/edunova-$(date +%Y%m%d-%H%M%S).dump"
WORK="$(mktemp -d)"
cleanup() { rm -rf "$WORK"; dropdb --if-exists "$SCRATCH" >/dev/null 2>&1 || true; }
trap cleanup EXIT

# Exact counts, not planner estimates, for every table in the public schema.
counts() {
  psql "$@" -X -qAt -v ON_ERROR_STOP=1 -c "
    select c.relname || ' ' || (xpath('/row/n/text()',
             query_to_xml(format('select count(*) as n from public.%I', c.relname), false, true, '')))[1]::text
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('r', 'p') order by 1"
}

echo "Backing up…"
pg_dump "$DATABASE_URL" --format=custom --schema=public --no-owner --file="$FILE"
counts "$DATABASE_URL" > "$WORK/source"

echo "Restoring into a throwaway local database…"
createdb "$SCRATCH"
psql -X -q -d "$SCRATCH" -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
do $$ declare r text; begin
  foreach r in array array['erp_app', 'anon', 'authenticated', 'service_role', 'supabase_admin'] loop
    if not exists (select 1 from pg_roles where rolname = r) then execute format('create role %I nologin', r); end if;
  end loop;
end $$;
SQL
# A one-schema dump leaves extensions out, so put the ones the tables use back
# in the same schema they have at the source.
psql "$DATABASE_URL" -X -qAt -v ON_ERROR_STOP=1 -c "
  select format('create schema if not exists %I; create extension if not exists %I with schema %I;', n.nspname, e.extname, n.nspname)
    from pg_extension e join pg_namespace n on n.oid = e.extnamespace
   where e.extname in ('citext', 'pgcrypto')" > "$WORK/extensions.sql"
psql -X -q -d "$SCRATCH" -v ON_ERROR_STOP=1 -f "$WORK/extensions.sql"
pg_restore --list "$FILE" | grep -v ' SCHEMA - public ' > "$WORK/contents"
pg_restore --dbname="$SCRATCH" --no-owner --exit-on-error --use-list="$WORK/contents" "$FILE"
counts -d "$SCRATCH" > "$WORK/restored"

if ! diff "$WORK/source" "$WORK/restored"; then
  echo "FAILED: row counts differ (source on the left). If people were using the system, run it again." >&2
  exit 1
fi
echo "OK: $(wc -l < "$WORK/source" | tr -d ' ') tables, $(awk '{n+=$2} END {print n}' "$WORK/source") rows restored and matched."
echo "Backup: $FILE"
