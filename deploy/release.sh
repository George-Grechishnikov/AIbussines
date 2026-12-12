#!/usr/bin/env bash
# Run from a checked-out, verified revision. Keep user data outside runner workspaces.
set -euo pipefail
umask 077
root="${ROSA_HOME:-$HOME/.rosa}"
port="${ROSA_PORT:-3000}"
[[ "$port" =~ ^[1-9][0-9]{0,4}$ && "$port" -le 65535 ]] || { echo 'Invalid ROSA_PORT' >&2; exit 1; }

migrate() {
  # Use Next's production dotenv rules, including expansion, without sourcing shell code.
  # Keep credentials in the child process. PM2 and Next load the same file on startup.
  NODE_ENV=production node <<'NODE'
const { loadEnvConfig } = require('@next/env');
const { spawnSync } = require('node:child_process');
const { isAbsolute } = require('node:path');
loadEnvConfig(process.cwd());
const { DATABASE_URL, ROSA_APP_ORIGIN, ROSA_DB } = process.env;
function fail(message) {
  console.error(message);
  process.exit(1);
}
if (!DATABASE_URL?.trim()) fail('Missing DATABASE_URL');
const origin = URL.parse(ROSA_APP_ORIGIN);
if (!origin || ![origin.origin, origin.origin + '/'].includes(ROSA_APP_ORIGIN) ||
    !(origin.protocol === 'https:' ||
      (origin.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname)))) {
  fail('Set ROSA_APP_ORIGIN to an HTTPS origin or a loopback HTTP origin');
}
if (ROSA_DB && !isAbsolute(ROSA_DB)) fail('ROSA_DB must be an absolute path');
const result = spawnSync('npm', ['run', 'db:migrate'], { stdio: 'inherit' });
process.exit(result.status ?? 1);
NODE
}

healthy() {
  local base="http://127.0.0.1:$port"
  # A well-formed unknown token makes the session handler actually query PostgreSQL.
  local probe='rosa_marketplace_session=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'
  for attempt in {1..30}; do
    if curl --max-time 3 -fsS "$base/api/account" | grep -q '"user":null' &&
       curl --max-time 8 -fsS --cookie "$probe" "$base/api/auth/session" | grep -q '"user":null' &&
       curl --max-time 5 -fsS "$base/chat" >/dev/null; then return 0; fi
    sleep 1
  done
  return 1
}

# CI exercises these same checks on its disposable PostgreSQL service, without PM2.
case "${1:-}" in
  --migrate) migrate; exit 0 ;;
  --health) healthy; exit 0 ;;
  '') ;;
  *) echo 'Usage: release.sh [--migrate|--health]' >&2; exit 2 ;;
esac

revision="$(git rev-parse HEAD)"
test "$revision" = "${GITHUB_SHA:-$revision}"
command -v pm2 >/dev/null || { echo 'Install PM2 on the runner first' >&2; exit 1; }
[[ "$root" = /* ]] || { echo 'ROSA_HOME must be absolute' >&2; exit 1; }
[[ -r "$root/.env.production.local" ]] || { echo 'Missing .env.production.local' >&2; exit 1; }
previous="$(readlink "$root/current" || true)"
if [[ -n "$previous" ]]; then
  [[ -f "$previous/node_modules/next/dist/bin/next" ]] || { echo 'Invalid previous release' >&2; exit 1; }
elif pm2 describe rosa-web >/dev/null 2>&1 || [[ -e "$root/current" ]]; then
  echo 'Missing current release pointer. Refusing to replace an unmanaged application.' >&2
  exit 1
fi

mkdir -p "$root/releases"
release="$(mktemp -d "$root/releases/$revision.XXXXXX")"
git archive "$revision" | tar -xf - -C "$release"
cd "$release"
export NEXT_TELEMETRY_DISABLED=1
npm ci
ln -s "$root/.env.production.local" .env.production.local
npm run build
# A failed migration rolls its own transaction back. The previous app is still live.
migrate

start_release() {
  local directory="$1"
  cd "$directory"
  if pm2 describe rosa-web >/dev/null 2>&1; then pm2 delete rosa-web; fi
  pm2 start "$directory/node_modules/next/dist/bin/next" --name rosa-web --cwd "$directory" -- start --hostname 127.0.0.1 --port "$port"
}
rollback() {
  trap - ERR INT TERM
  echo 'Release failed. Restoring previous application, retaining committed migrations.' >&2
  if [[ -n "$previous" ]]; then
    start_release "$previous"
    healthy
    ln -sfn "$previous" "$root/current"
    pm2 save
  else
    pm2 delete rosa-web || true
    if [[ "$(readlink "$root/current" || true)" = "$release" ]]; then unlink "$root/current"; fi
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
