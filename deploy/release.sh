#!/usr/bin/env bash
# Run from a checked-out, verified revision. Keep user data outside runner workspaces.
set -euo pipefail
umask 077
root="${ROSA_HOME:-$HOME/.rosa}"
port="${ROSA_PORT:-3000}"
revision="$(git rev-parse HEAD)"
test "$revision" = "${GITHUB_SHA:-$revision}"
command -v pm2 >/dev/null || { echo 'Install PM2 on the runner first'; exit 1; }
mkdir -p "$root/releases"
release="$(mktemp -d "$root/releases/$revision.XXXXXX")"
git archive "$revision" | tar -xf - -C "$release"
cd "$release"
export NEXT_TELEMETRY_DISABLED=1
npm ci
if [[ -f "$root/.env.production.local" ]]; then
  ln -s "$root/.env.production.local" .env.production.local
fi
npm run build
previous="$(readlink "$root/current" || true)"
start_release() {
  local directory="$1"
  cd "$directory"
  if pm2 describe rosa-web >/dev/null 2>&1; then pm2 delete rosa-web; fi
  pm2 start "$directory/node_modules/next/dist/bin/next" --name rosa-web --cwd "$directory" -- start --hostname 127.0.0.1 --port "$port"
}
healthy() {
  for attempt in {1..30}; do
    if curl --max-time 3 -fsS "http://127.0.0.1:$port/api/account" | grep -q '"user":null' &&
       curl --max-time 5 -fsS "http://127.0.0.1:$port/chat" >/dev/null; then return 0; fi
    sleep 1
  done
  return 1
}
rollback() {
  trap - ERR INT TERM
  if [[ -n "$previous" && -d "$previous" ]]; then
    start_release "$previous"
    healthy
    ln -sfn "$previous" "$root/current"
    pm2 save
  else
    pm2 delete rosa-web || true
  fi
  exit 1
}
trap rollback ERR INT TERM
start_release "$release"
healthy
ln -sfn "$release" "$root/current"
pm2 save
trap - ERR INT TERM
echo "Deployed $revision"
