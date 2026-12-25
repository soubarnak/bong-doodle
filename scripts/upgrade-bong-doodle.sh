#!/usr/bin/env bash
set -euo pipefail

# Move a Podman (Quadlet) installation of Bong Doodle to the newest version, or back to the one before.
# Run it as the user the units belong to, from inside the checkout the image is built from.
#
#   scripts/upgrade-bong-doodle.sh            upgrade to origin/main
#   scripts/upgrade-bong-doodle.sh --back     return to the version that ran before the last upgrade
#   scripts/upgrade-bong-doodle.sh --dry-run  say what would happen, change nothing
#
# The old version keeps running while the new one is built. If the new one does not answer, the old one is
# put back. It makes no backup: scripts/backup-bong-doodle.sh does that.
#
# Environment variables:
#   APP_UNIT       systemd user unit of the app (default: bong-doodle-app)
#   IMAGE          image the unit runs (default: localhost/bong-doodle)
#   HEALTH_URL     address that answers when the app is up (default: http://127.0.0.1:4400/healthz)
#   HEALTH_WAIT_S  how long to wait for it (default: 300)

APP_UNIT="${APP_UNIT:-bong-doodle-app}"
IMAGE="${IMAGE:-localhost/bong-doodle}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:4400/healthz}"
HEALTH_WAIT_S="${HEALTH_WAIT_S:-300}"
# the checkout's commit before the last upgrade: after a reboot the image is built from the checkout again
BEFORE=refs/bong-doodle/before

fail() {
  echo "error: $*" >&2
  exit 1
}

run() {
  if [[ "$DRY_RUN" == 1 ]]; then
    echo "would run: $*"
  else
    "$@"
  fi
}

healthy() {
  [[ "$DRY_RUN" == 1 ]] && return 0
  local until=$((SECONDS + HEALTH_WAIT_S))
  while ((SECONDS < until)); do
    curl -fsS -o /dev/null --max-time 5 "$HEALTH_URL" 2>/dev/null && return 0
    sleep 2
  done
  return 1
}

go_back() {
  podman image exists "$IMAGE:previous" || fail "there is no earlier image ($IMAGE:previous) to go back to"
  git rev-parse --verify --quiet "$BEFORE" >/dev/null || fail "the checkout does not know which version ran before"
  run podman tag "$IMAGE:previous" "$IMAGE:latest"
  run git checkout --quiet --detach "$BEFORE"
  run systemctl --user restart "$APP_UNIT"
}

main() {
  DRY_RUN=0
  local back=0
  for arg in "$@"; do
    case "$arg" in
      --dry-run) DRY_RUN=1 ;;
      --back) back=1 ;;
      -h | --help)
        echo "usage: upgrade-bong-doodle.sh [--back] [--dry-run]"
        return 0
        ;;
      *) fail "unknown argument: $arg" ;;
    esac
  done

  cd "$(git rev-parse --show-toplevel 2>/dev/null)" || fail "run this inside the bong-doodle checkout"
  [[ -f Dockerfile && -d deploy/quadlets ]] || fail "$PWD is not a bong-doodle checkout"
  [[ -z "$(git status --porcelain --untracked-files=no)" ]] || fail "$PWD has changes of its own: commit or undo them first"
  systemctl --user cat "$APP_UNIT" >/dev/null 2>&1 || fail "there is no user unit called $APP_UNIT"

  if [[ "$back" == 1 ]]; then
    go_back
    healthy || fail "the earlier version does not answer either: journalctl --user -u $APP_UNIT -n 100"
    echo "Back on $(git rev-parse --short "$BEFORE")."
    return 0
  fi

  podman image exists "$IMAGE:latest" || fail "$IMAGE:latest does not exist: is this the user the app runs as?"
  local old new
  old="$(git rev-parse HEAD)"
  git fetch --quiet origin main
  new="$(git rev-parse FETCH_HEAD)"
  if [[ "$old" == "$new" ]]; then
    echo "Already on the newest version (${new:0:7})."
    return 0
  fi
  git merge-base --is-ancestor "$old" "$new" || fail "the checkout has commits that origin/main does not"

  echo "Building ${new:0:7}. ${old:0:7} keeps running meanwhile."
  run git checkout --quiet --detach "$new"
  if ! run podman build --pull=missing -t "$IMAGE:next" -f Dockerfile .; then
    run git checkout --quiet --detach "$old"
    fail "the build failed. Nothing changed: ${old:0:7} is still running"
  fi

  run git update-ref "$BEFORE" "$old"
  run podman tag "$IMAGE:latest" "$IMAGE:previous"
  run podman tag "$IMAGE:next" "$IMAGE:latest"
  if run systemctl --user restart "$APP_UNIT" && healthy; then
    [[ "$DRY_RUN" == 1 ]] || echo "Running ${new:0:7}. To return to ${old:0:7}: $0 --back"
    return 0
  fi
  echo "${new:0:7} does not answer. Putting ${old:0:7} back." >&2
  go_back
  healthy || fail "${old:0:7} does not answer either: journalctl --user -u $APP_UNIT -n 100"
  fail "${new:0:7} did not start, so ${old:0:7} is running again"
}

# all in one function, so that the checkout may replace this file while it runs
main "$@"
exit
