#!/usr/bin/env bash
set -euo pipefail
umask 077

# Atomically back up Postgres (pg_dump) and /app/data uploads/fonts into a
# single timestamped tar.gz bundle containing a checksum manifest.
#
# Environment variables:
#   BACKUP_DIR      Destination directory for bundles (default: ./backups)
#   DATA_DIR        Path to uploaded assets/fonts directory (default: /app/data)
#   DATABASE_URL    Postgres connection string (used when PG_CONTAINER is unset)
#   PG_CONTAINER    Optional container name to exec pg_dump inside (e.g. bong-doodle-db)
#   CONTAINER_CLI   Container runtime for PG_CONTAINER (default: podman, or docker)
#   PGUSER          Database user when PG_CONTAINER is set (default: postgres)
#   PGDATABASE      Database name when PG_CONTAINER is set (default: bong_doodle)
#   PG_DUMP_BIN     pg_dump executable path/name (default: pg_dump)
#   BUNDLE_PREFIX   Filename prefix (default: bong-doodle-backup)
#   TIMESTAMP       UTC timestamp override (default: YYYYMMDDTHHMMSSZ)
#   DRY_RUN         Set to 1/true/yes to print actions without writing files
#   RETENTION_DAYS  If > 0, delete older bundles matching BUNDLE_PREFIX-*.tar.gz

BACKUP_DIR="${BACKUP_DIR:-./backups}"
DATA_DIR="${DATA_DIR:-/app/data}"
DATABASE_URL="${DATABASE_URL:-}"
PG_CONTAINER="${PG_CONTAINER:-}"
CONTAINER_CLI="${CONTAINER_CLI:-}"
PGUSER="${PGUSER:-postgres}"
PGDATABASE="${PGDATABASE:-bong_doodle}"
PG_DUMP_BIN="${PG_DUMP_BIN:-pg_dump}"
BUNDLE_PREFIX="${BUNDLE_PREFIX:-bong-doodle-backup}"
TIMESTAMP="${TIMESTAMP:-$(date -u +%Y%m%dT%H%M%SZ)}"
DRY_RUN="${DRY_RUN:-0}"
RETENTION_DAYS="${RETENTION_DAYS:-0}"

for arg in "$@"; do
  case "$arg" in
    --dry-run)
      DRY_RUN=1
      ;;
    -h|--help)
      sed -n '5,20p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "error: unknown argument: $arg" >&2
      exit 2
      ;;
  esac
done

is_truthy() {
  case "${1,,}" in
    1|true|yes|on) return 0 ;;
    *) return 1 ;;
  esac
}

redact_url() {
  local value="$1"
  if [[ -z "$value" ]]; then
    echo "(unset)"
    return
  fi
  printf '%s' "$value" | sed -E 's|(://[^:@/]+):[^@/]+@|\1:***@|g'
}

sha256_file() {
  local file="$1"
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$file"
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$file"
  else
    echo "error: neither sha256sum nor shasum is installed" >&2
    exit 1
  fi
}

if [[ ! "$BUNDLE_PREFIX" =~ ^[A-Za-z0-9._-]+$ ]]; then
  echo "error: invalid BUNDLE_PREFIX: $BUNDLE_PREFIX" >&2
  exit 2
fi

if [[ ! "$TIMESTAMP" =~ ^[A-Za-z0-9._-]+$ ]]; then
  echo "error: invalid TIMESTAMP: $TIMESTAMP" >&2
  exit 2
fi

if [[ ! "$RETENTION_DAYS" =~ ^[0-9]+$ ]]; then
  echo "error: RETENTION_DAYS must be a non-negative integer" >&2
  exit 2
fi

if [[ -n "$PG_CONTAINER" && -z "$CONTAINER_CLI" ]]; then
  if command -v podman >/dev/null 2>&1; then
    CONTAINER_CLI="podman"
  elif command -v docker >/dev/null 2>&1; then
    CONTAINER_CLI="docker"
  else
    CONTAINER_CLI="podman"
  fi
fi

BUNDLE_NAME="${BUNDLE_PREFIX}-${TIMESTAMP}"
BUNDLE_FILE="${BACKUP_DIR}/${BUNDLE_NAME}.tar.gz"

if [[ -n "$PG_CONTAINER" ]]; then
  DB_MODE="container:${CONTAINER_CLI}:${PG_CONTAINER}"
  DB_TARGET="${PGUSER}@${PGDATABASE}"
elif [[ -n "$DATABASE_URL" ]]; then
  DB_MODE="url"
  DB_TARGET="$(redact_url "$DATABASE_URL")"
elif [[ -n "${PGHOST:-}" && -n "${PGDATABASE:-}" ]]; then
  DB_MODE="pg-env"
  DB_TARGET="${PGUSER:-}@${PGHOST}/${PGDATABASE}"
else
  DB_MODE="missing"
  DB_TARGET="(unset)"
fi

if is_truthy "$DRY_RUN"; then
  echo "[dry-run] bundle: ${BUNDLE_FILE}"
  echo "[dry-run] data_dir: ${DATA_DIR}"
  echo "[dry-run] db_mode: ${DB_MODE}"
  echo "[dry-run] db_target: ${DB_TARGET}"
  echo "[dry-run] pg_dump_bin: ${PG_DUMP_BIN}"
  echo "[dry-run] steps: dump postgres -> archive data -> write SHA256SUMS & manifest.json -> tar.gz -> atomic mv"
  if [[ "$RETENTION_DAYS" -gt 0 ]]; then
    echo "[dry-run] retention: prune ${BUNDLE_PREFIX}-*.tar.gz older than ${RETENTION_DAYS} days in ${BACKUP_DIR}"
  fi
  exit 0
fi

if [[ "$DB_MODE" == "missing" ]]; then
  echo "error: set DATABASE_URL, PG_CONTAINER, or PGHOST+PGDATABASE (or DRY_RUN=1)" >&2
  exit 1
fi

if [[ ! -d "$DATA_DIR" ]]; then
  echo "error: DATA_DIR does not exist or is not a directory: $DATA_DIR" >&2
  exit 1
fi

if ! command -v tar >/dev/null 2>&1; then
  echo "error: tar is required" >&2
  exit 1
fi

if [[ "$DB_MODE" == container:* ]]; then
  if ! command -v "$CONTAINER_CLI" >/dev/null 2>&1; then
    echo "error: container CLI not found: $CONTAINER_CLI" >&2
    exit 1
  fi
else
  if ! command -v "$PG_DUMP_BIN" >/dev/null 2>&1; then
    echo "error: pg_dump binary not found: $PG_DUMP_BIN" >&2
    exit 1
  fi
fi

mkdir -p "$BACKUP_DIR"
STAGING_DIR="$(mktemp -d "${BACKUP_DIR}/.staging.${BUNDLE_NAME}.XXXXXX")"
cleanup() {
  if [[ -n "${STAGING_DIR:-}" && -d "$STAGING_DIR" ]]; then
    rm -rf "$STAGING_DIR"
  fi
}
trap cleanup EXIT

DUMP_FILE="${STAGING_DIR}/postgres.dump"
DATA_ARCHIVE="${STAGING_DIR}/data.tar.gz"
CHECKSUMS_FILE="${STAGING_DIR}/SHA256SUMS"
MANIFEST_FILE="${STAGING_DIR}/manifest.json"
STAGED_BUNDLE="${STAGING_DIR}/${BUNDLE_NAME}.tar.gz"

echo "Dumping Postgres (${DB_MODE})..."
if [[ "$DB_MODE" == container:* ]]; then
  "$CONTAINER_CLI" exec "$PG_CONTAINER" \
    pg_dump --format=custom --no-owner --no-privileges -U "$PGUSER" -d "$PGDATABASE" \
    > "$DUMP_FILE"
elif [[ "$DB_MODE" == "url" ]]; then
  "$PG_DUMP_BIN" --format=custom --no-owner --no-privileges --file="$DUMP_FILE" "$DATABASE_URL"
else
  "$PG_DUMP_BIN" --format=custom --no-owner --no-privileges --file="$DUMP_FILE"
fi

echo "Archiving data directory (${DATA_DIR})..."
tar -czf "$DATA_ARCHIVE" -C "$DATA_DIR" .

echo "Writing checksum manifest..."
(
  cd "$STAGING_DIR"
  {
    sha256_file "postgres.dump"
    sha256_file "data.tar.gz"
  } > "$CHECKSUMS_FILE"
)

cat > "$MANIFEST_FILE" <<EOF
{
  "bundle": "${BUNDLE_NAME}.tar.gz",
  "timestamp": "${TIMESTAMP}",
  "db_mode": "${DB_MODE}",
  "artifacts": ["postgres.dump", "data.tar.gz", "SHA256SUMS", "manifest.json"]
}
EOF

echo "Creating bundle archive..."
tar -czf "$STAGED_BUNDLE" -C "$STAGING_DIR" postgres.dump data.tar.gz SHA256SUMS manifest.json

mv -f "$STAGED_BUNDLE" "$BUNDLE_FILE"
echo "Backup complete: ${BUNDLE_FILE}"

if [[ "$RETENTION_DAYS" -gt 0 ]]; then
  echo "Pruning bundles older than ${RETENTION_DAYS} days..."
  find "$BACKUP_DIR" -maxdepth 1 -type f -name "${BUNDLE_PREFIX}-*.tar.gz" -mtime +"$RETENTION_DAYS" -delete
fi
