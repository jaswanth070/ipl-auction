#!/usr/bin/env bash
# Runs every minute. Installs the newest build, checks it, and goes back if it fails.
set -euo pipefail
ROOT=/opt/bidbuild; HEALTH=http://127.0.0.1:8787/api/health
healthy() { for _ in $(seq 30); do curl -fsS -m 3 "$HEALTH" >/dev/null 2>&1 && return 0; sleep 1; done; return 1; }

new="$(git ls-remote "$REPO" refs/heads/deploy | cut -f1)"
[ -n "$new" ] || { echo "No build published yet"; exit 0; }
old="$(readlink "$ROOT/current" 2>/dev/null || true)"
[ "$old" != "releases/$new" ] || exit 0
[ "$(cat "$ROOT/failed" 2>/dev/null || true)" != "$new" ] || exit 0
if curl -fsS -m 3 "$HEALTH" 2>/dev/null | grep -q '"live":true'; then echo "Auction is live. $new will wait"; exit 0; fi

dir="$ROOT/releases/$new"; rm -rf "$dir"
git -c advice.detachedHead=false clone -q --depth 1 --branch deploy "$REPO" "$dir"
[ "$(git -C "$dir" rev-parse HEAD)" = "$new" ] || { echo "Build changed while downloading. Trying again next time"; rm -rf "$dir"; exit 0; }

switch() { ln -sfn "$1" "$ROOT/next"; mv -T "$ROOT/next" "$ROOT/current"; sudo /usr/bin/systemctl restart bidbuild.service; }
switch "releases/$new"
if healthy; then
  echo "Deployed $new"
  ls -1dt "$ROOT"/releases/* | tail -n +6 | xargs -r rm -rf
else
  echo "$new" > "$ROOT/failed"
  echo "$new failed its health check"
  if [ -n "$old" ]; then switch "$old"; healthy && echo "Went back to $old"; fi
  exit 1
fi
