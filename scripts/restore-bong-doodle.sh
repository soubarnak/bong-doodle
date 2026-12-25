#!/usr/bin/env bash
set -euo pipefail
umask 077

# Restore a bundle made by backup-bong-doodle.sh into an EMPTY database and an
# EMPTY data directory. It never writes over an installation: a target that
# already holds something is refused. Use it to rehearse a restore beside the
# running server, or to rebuild on a new machine.
#
# Usage: restore-bong-doodle.sh [--check] BUNDLE.tar.gz
#   --check         Only verify the bundle: checksums, and that both archives read
#
# Environment variables:
#   DATA_DIR        Empty or missing directory for the uploads and fonts
#   DATABASE_URL    Postgres connection string (used when PG_CONTAINER is unset)
#   PG_CONTAINER    Optional container name to run pg_restore inside
#   CONTAINER_CLI   Container runtime for PG_CONTAINER (default: podman, or docker)
#   PGUSER          Database user when PG_CONTAINER is set (default: postgres)
#   PGDATABASE      Database name when PG_CONTAINER is set (no default: name it)

CHECK=0
BUNDLE=""
for arg in "$@"; do
  case "$arg" in
    --check) CHECK=1 ;;
    -h|--help)
      sed -n '5,20p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    -*)
      echo "error: unknown argument: $arg" >&2
      exit 2
      ;;
    *) BUNDLE="$arg" ;;
  esac
done
if [[ -z "$BUNDLE" || ! -f "$BUNDLE" ]]; then
  echo "error: name a backup bundle that exists" >&2
  exit 2
fi

DATA_DIR="${DATA_DIR:-}"
PG_CONTAINER="${PG_CONTAINER:-}"
PGUSER="${PGUSER:-postgres}"
CONTAINER_CLI="${CONTAINER_CLI:-$(command -v podman >/dev/null 2>&1 && echo podman || echo docker)}"

STAGING="$(mktemp -d "${TMPDIR:-/tmp}/bong-doodle-restore.XXXXXX")"
trap 'rm -f "$STAGING/postgres.dump" "$STAGING/data.tar.gz" "$STAGING/SHA256SUMS" "$STAGING/manifest.json"; rmdir "$STAGING"' EXIT

# Named members only, so a bundle cannot write anywhere else.
tar -xzf "$BUNDLE" -C "$STAGING" postgres.dump data.tar.gz SHA256SUMS manifest.json
if command -v sha256sum >/dev/null 2>&1; then SUM=(sha256sum); else SUM=(shasum -a 256); fi
(cd "$STAGING" && "${SUM[@]}" -c SHA256SUMS >/dev/null) || {
  echo "error: the bundle is damaged: its checksums do not match" >&2
  exit 1
}

pg() {
  local tool="$1"
  shift
  if [[ -n "$PG_CONTAINER" ]]; then
    "$CONTAINER_CLI" exec -i "$PG_CONTAINER" "$tool" -U "$PGUSER" -d "${PGDATABASE:?set PGDATABASE to the empty database}" "$@"
  else
    "$tool" -d "${DATABASE_URL:?set DATABASE_URL or PG_CONTAINER}" "$@"
  fi
}

tar -tzf "$STAGING/data.tar.gz" >/dev/null
echo "Bundle is whole: $(basename "$BUNDLE")"
if [[ "$CHECK" == 1 ]]; then exit 0; fi

if [[ -z "$DATA_DIR" ]]; then
  echo "error: set DATA_DIR to an empty directory" >&2
  exit 2
fi
if [[ -d "$DATA_DIR" && -n "$(ls -A "$DATA_DIR")" ]]; then
  echo "error: DATA_DIR already holds files, and a restore never writes over them: $DATA_DIR" >&2
  exit 1
fi
TABLES="$(pg psql -XAtc "select count(*) from pg_tables where schemaname not in ('pg_catalog', 'information_schema')")"
if [[ "$TABLES" != 0 ]]; then
  echo "error: the database already holds $TABLES tables, and a restore never writes over them" >&2
  exit 1
fi

echo "Restoring the database..."
pg pg_restore --no-owner --no-privileges --exit-on-error --single-transaction < "$STAGING/postgres.dump"
echo "Restoring uploads and fonts..."
mkdir -p "$DATA_DIR"
tar -xzf "$STAGING/data.tar.gz" -C "$DATA_DIR"
echo "Restored: start Bong Doodle on this database and data directory, with the same SECRETS_ENCRYPTION_KEYS."
