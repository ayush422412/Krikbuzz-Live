#!/usr/bin/env bash
set -euo pipefail
mkdir -p /data/redis /data/uploads /config/caddy
chown node:node /data/redis /data/uploads
redis_pid= app_pid= caddy_pid=
shutdown() {
  trap - EXIT TERM INT
  for pid in "$caddy_pid" "$app_pid" "$redis_pid"; do
    if [[ -n "$pid" ]]; then kill -TERM "$pid" 2>/dev/null || true; fi
  done
  wait || true
}
trap shutdown EXIT
trap 'exit 0' TERM INT
setpriv --reuid=node --regid=node --init-groups redis-server \
  --bind 127.0.0.1 --protected-mode yes --port 6379 \
  --dir /data/redis --appendonly yes --maxmemory-policy noeviction &
redis_pid=$!
for _ in {1..50}; do
  if redis-cli -h 127.0.0.1 ping 2>/dev/null | grep -q PONG; then break; fi
  sleep 0.2
done
redis-cli -h 127.0.0.1 ping | grep -q PONG
setpriv --reuid=node --regid=node --init-groups node dist/server.js &
app_pid=$!
caddy run --config /etc/caddy/Caddyfile --adapter caddyfile &
caddy_pid=$!
wait -n "$redis_pid" "$app_pid" "$caddy_pid" || exit $?
exit 1
