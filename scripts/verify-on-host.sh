#!/bin/sh
# Runs every variant of both apps directly on this machine and checks the
# exploit expectations, without Docker. Use it when Docker is not available.
# `node runner/run.mjs` is the normal way to run the benchmark.
#
# Needs Node 22, pnpm, PHP 8.3 or newer with pdo_pgsql, Composer, and a
# PostgreSQL server where the current user may create databases. The usual
# libpq variables choose the server:
#
#   PGHOST (default 127.0.0.1)  PGPORT (default 5432)  PGUSER (default $USER)  PGPASSWORD
#
# Each variant gets a scratch copy of the app and a scratch database named
# authz_bench_host_*, both removed at the end. The two apps use different ports
# and databases, so you can run one of each at the same time.
#
#   scripts/verify-on-host.sh                  both apps
#   scripts/verify-on-host.sh nextjs-prisma    one app
set -eu

root=$(cd "$(dirname "$0")/.." && pwd)
apps=${*:-"nextjs-prisma laravel-eloquent"}
variants="fixed cross-tenant-read bola-update non-idempotent-payment illegal-state-transition"

export PGHOST="${PGHOST:-127.0.0.1}"
export PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-$(id -un)}"
next_port=${NEXT_PORT:-3101}
laravel_port=${LARAVEL_PORT:-3102}

work=$(mktemp -d "${TMPDIR:-/tmp}/authz-bench-host.XXXXXX")
server_pid=""
databases=""
failed=0
ran=0

stop_server() {
  if [ -n "$server_pid" ]; then
    kill "$server_pid" 2>/dev/null || true
    wait "$server_pid" 2>/dev/null || true
    server_pid=""
  fi
}

cleanup() {
  stop_server
  for database in $databases; do
    dropdb --if-exists "$database" 2>/dev/null || true
  done
  rm -rf "$work"
}
trap cleanup EXIT INT TERM

wait_for() {
  i=0
  until curl -fsS -o /dev/null "$1/api/health" 2>/dev/null; do
    i=$((i + 1))
    if [ "$i" -gt 60 ]; then
      echo "server at $1 did not become healthy" >&2
      return 1
    fi
    sleep 1
  done
}

fresh_db() {
  databases="$databases $1"
  dropdb --if-exists "$1"
  createdb "$1"
}

run_exploits() {
  ran=$((ran + 1))
  node "$root/runner/run.mjs" --base-url "$1" --app "$2" --variant "$3" || failed=$((failed + 1))
}

run_next() {
  variant=$1
  dir="$work/next"
  rm -rf "$dir"
  "$root/scripts/materialize.sh" nextjs-prisma "$variant" "$dir" >/dev/null
  fresh_db authz_bench_host_next
  (
    cd "$dir"
    export DATABASE_URL="postgresql://$PGUSER${PGPASSWORD:+:$PGPASSWORD}@$PGHOST:$PGPORT/authz_bench_host_next"
    export SEED_FILE="$root/seed/seed.json" NEXT_TELEMETRY_DISABLED=1 PRISMA_HIDE_UPDATE_MESSAGE=1
    pnpm install --frozen-lockfile --prefer-offline --silent
    pnpm prisma generate >/dev/null
    pnpm build >/dev/null
    pnpm prisma migrate deploy >/dev/null
    pnpm tsx prisma/seed.ts >/dev/null
  )
  (
    cd "$dir"
    export DATABASE_URL="postgresql://$PGUSER${PGPASSWORD:+:$PGPASSWORD}@$PGHOST:$PGPORT/authz_bench_host_next"
    exec node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port "$next_port" >"$work/next.log" 2>&1
  ) &
  server_pid=$!
  wait_for "http://127.0.0.1:$next_port"
  run_exploits "http://127.0.0.1:$next_port" nextjs-prisma "$variant"
  stop_server
}

run_laravel() {
  variant=$1
  dir="$work/laravel"
  rm -rf "$dir"
  "$root/scripts/materialize.sh" laravel-eloquent "$variant" "$dir" >/dev/null
  fresh_db authz_bench_host_laravel
  export APP_KEY=base64:YXV0aHotYmVuY2gtdGVzdC1rZXktMDAwMDAwMDAwMDA= APP_ENV=production APP_DEBUG=false
  export LOG_CHANNEL=stderr SESSION_DRIVER=array CACHE_STORE=array QUEUE_CONNECTION=sync
  export DB_CONNECTION=pgsql DB_HOST="$PGHOST" DB_PORT="$PGPORT" DB_DATABASE=authz_bench_host_laravel
  export DB_USERNAME="$PGUSER" DB_PASSWORD="${PGPASSWORD:-}" SEED_FILE="$root/seed/seed.json"
  (
    cd "$dir"
    composer install --no-dev --no-interaction --prefer-dist --quiet
    php artisan migrate --force >/dev/null
    php artisan db:seed --force >/dev/null
  )
  (
    cd "$dir/public"
    exec php -S "127.0.0.1:$laravel_port" ../vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php >"$work/laravel.log" 2>&1
  ) &
  server_pid=$!
  wait_for "http://127.0.0.1:$laravel_port"
  run_exploits "http://127.0.0.1:$laravel_port" laravel-eloquent "$variant"
  stop_server
}

for app in $apps; do
  for variant in $variants; do
    case "$app" in
      nextjs-prisma) run_next "$variant" ;;
      laravel-eloquent) run_laravel "$variant" ;;
      *) echo "unknown app: $app" >&2; exit 2 ;;
    esac
  done
done

echo
echo "host run: $((ran - failed)) of $ran variants met every expectation"
[ "$failed" -eq 0 ]
