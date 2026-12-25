# Fatboy Podman Quadlet Deployment (`bong-doodle-*`)

These Quadlet unit templates deploy `bong-doodle` on Fatboy with rootless Podman and systemd. All production cutover steps, secrets, DNS, and reverse-proxy changes are **human-owned**.

## Files

| Unit                        | Purpose                                                                |
| --------------------------- | ---------------------------------------------------------------------- |
| `bong-doodle.network`       | Private bridge network connecting app and database (`bong-doodle`)     |
| `bong-doodle-pg.volume`     | Persistent PostgreSQL 16 data volume (`/var/lib/postgresql/data`)      |
| `bong-doodle-data.volume`   | Persistent application uploads and fonts volume (`/app/data`)          |
| `bong-doodle.build`         | Builds `localhost/bong-doodle:latest` from the repository `Dockerfile` |
| `bong-doodle-db.container`  | PostgreSQL 16 database service (`bong-doodle-db`)                      |
| `bong-doodle-app.container` | `bong-doodle` server bound to `127.0.0.1:4400:4400` (`StopTimeout=20`) |

## Prerequisites

1. **Podman 5.2+**: Quadlet `.build` units require Podman 5.2 or newer. Verify on Fatboy:
   ```bash
   podman --version
   ```
2. **Rootless user lingering**: Enable lingering so user systemd units start at boot and stay running after logout:
   ```bash
   loginctl enable-linger "$USER"
   ```

## 1. Create Podman Secrets

Never commit or inline credentials in `.container` unit files. Create the required Podman secrets as the deployment user:

```bash
# Database password (must match the password inside DATABASE_URL)
PG_PASS="$(openssl rand -hex 24)"
printf '%s' "$PG_PASS" | podman secret create bong-doodle-pg-password -
printf '%s' "postgres://bong_doodle:${PG_PASS:?set PG_PASS}@bong-doodle-db:5432/bong_doodle" \
  | podman secret create bong-doodle-database-url -
unset PG_PASS

# Session/token signing secret
openssl rand -hex 32 | tr -d '\n' | podman secret create bong-doodle-better-auth-secret -

# Encryption key for stored user credentials (format: <id>:<base64-32-bytes>)
ENC_KEY="k1:$(openssl rand -base64 32)"
printf '%s' "$ENC_KEY" | podman secret create bong-doodle-secrets-encryption-keys -
```

> **Off-server `SECRETS_ENCRYPTION_KEYS` backup (required):** Immediately store a copy of `ENC_KEY` in an off-server secret manager or encrypted backup vault, then `unset ENC_KEY`. Losing `SECRETS_ENCRYPTION_KEYS` makes encrypted user credentials in PostgreSQL unrecoverable.

Optional SMTP secrets (uncomment the matching `Secret=` lines in `bong-doodle-app.container`):

```bash
printf '%s' 'smtp.example.com' | podman secret create bong-doodle-smtp-host -
printf '%s' '587' | podman secret create bong-doodle-smtp-port -
printf '%s' 'mailer' | podman secret create bong-doodle-smtp-user -
read -rs SMTP_PASS && printf '%s' "$SMTP_PASS" | podman secret create bong-doodle-smtp-pass - && unset SMTP_PASS
```

## 2. Configure and Install Quadlet Units

Copy the 6 unit files into the user's Quadlet directory:

```bash
mkdir -p ~/.config/containers/systemd
cp deploy/quadlets/bong-doodle*.{network,volume,build,container} ~/.config/containers/systemd/
```

Before starting, edit the installed copies in `~/.config/containers/systemd/`:

- `bong-doodle.build`: Set `SetWorkingDirectory=` to the absolute path of the `bong-doodle` checkout on Fatboy.
- `bong-doodle-app.container`:
  - Replace `BETTER_AUTH_URL=https://doodle.example.com` with the real public HTTPS origin.
  - Set `ADMIN_EMAILS=` to the comma-separated list of operator/admin email addresses. Sign-ups remain closed by default, so configure `ADMIN_EMAILS` and SMTP credentials to invite users and send verification emails.
  - Set `EMAIL_FROM=` to a valid sender address matching your SMTP provider.
  - **Chromium sandbox (`CHROME_NO_SANDBOX`)**: The container runs as the non-root `node` user with Chromium sandboxing enabled by default (`CHROME_NO_SANDBOX=0`). If rootless Podman on Fatboy lacks unprivileged user namespace sandbox support and screenshots or PDF exports fail to launch Chromium, uncomment `Environment=CHROME_NO_SANDBOX=1` in `bong-doodle-app.container`.

Reload systemd and start the stack:

```bash
systemctl --user daemon-reload
systemctl --user start bong-doodle-db
systemctl --user start bong-doodle-app
systemctl --user status bong-doodle-db bong-doodle-app
```

## 3. Reverse Proxy & WebSockets

`bong-doodle-app.container` publishes only to `127.0.0.1:4400:4400`. Put your existing Fatboy reverse proxy (Caddy, Nginx, or Traefik) in front of it with:

- TLS termination for the public `BETTER_AUTH_URL` hostname.
- Forwarded headers (`Host`, `X-Forwarded-For`, `X-Forwarded-Proto`).
- **WebSocket upgrade support** (`Upgrade` / `Connection` headers and long read timeouts) so live multiplayer canvas rooms and agent updates stay connected.

## 4. Single-Instance Constraint

Run strictly a **single-instance** (single-replica) `bong-doodle-app` container against `bong-doodle-db` and `bong-doodle-data.volume`. In-memory canvas state and WebSocket room coordination assume one app process owns the database and `/app/data` volume.

## 5. Upgrade (`scripts/upgrade-bong-doodle.sh`)

As the user the units belong to, inside the checkout:

```bash
scripts/upgrade-bong-doodle.sh --dry-run   # says what it would do
scripts/upgrade-bong-doodle.sh             # moves to the newest origin/main
scripts/upgrade-bong-doodle.sh --back      # returns to the version that ran before
```

It builds the new image while the old one keeps running, restarts the app and waits for `/healthz`. If the new version does not answer, it puts the old one back. It does not take a backup: do that first with the next section. The script itself first arrived in this version, so [docs/deploy-2026-12.md](../../docs/deploy-2026-12.md) says how to run it from an older checkout.

## 6. Pre-Upgrade Backup (`scripts/backup-bong-doodle.sh`)

Always take a verified backup before upgrading the image, rotating secrets, or applying database migrations:

```bash
DATA_MOUNT="$(podman volume inspect bong-doodle-data --format '{{.Mountpoint}}')"

# Optional dry-run check first
PG_CONTAINER=bong-doodle-db \
  PGUSER=bong_doodle \
  PGDATABASE=bong_doodle \
  DATA_DIR="$DATA_MOUNT" \
  BACKUP_DIR=/srv/backups/bong-doodle \
  ./scripts/backup-bong-doodle.sh --dry-run

# Create atomic backup bundle (postgres.dump + data.tar.gz + SHA256SUMS + manifest.json)
PG_CONTAINER=bong-doodle-db \
  PGUSER=bong_doodle \
  PGDATABASE=bong_doodle \
  DATA_DIR="$DATA_MOUNT" \
  BACKUP_DIR=/srv/backups/bong-doodle \
  ./scripts/backup-bong-doodle.sh
```

Store backup bundles off-server alongside your encrypted copy of `SECRETS_ENCRYPTION_KEYS`.

### Try a restore

A backup counts once it has been restored. `scripts/restore-bong-doodle.sh` puts a bundle into an empty database and an empty directory, beside the running installation, and refuses a target that already holds something:

```bash
./scripts/restore-bong-doodle.sh --check /srv/backups/bong-doodle/bong-doodle-backup-….tar.gz # checksums only

podman exec bong-doodle-db createdb -U bong_doodle restore_test
PG_CONTAINER=bong-doodle-db \
  PGUSER=bong_doodle \
  PGDATABASE=restore_test \
  DATA_DIR=/srv/restore-test \
  ./scripts/restore-bong-doodle.sh /srv/backups/bong-doodle/bong-doodle-backup-….tar.gz
```
