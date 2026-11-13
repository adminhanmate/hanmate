#!/bin/sh
set -eu

if [ -z "${API_SECRET:-}" ]; then
  echo "API_SECRET is required. Set DATABASE_WORKER_SECRET in the project .env file." >&2
  exit 1
fi

# Wrangler reads secrets from .dev.vars. Generate it here so the secret is not stored in the source archive.
printf 'API_SECRET=%s\n' "$API_SECRET" > /app/.dev.vars
chmod 600 /app/.dev.vars

D1_MODE="${D1_MODE:-remote}"

case "$D1_MODE" in
  remote)
    if [ -z "${CLOUDFLARE_API_TOKEN:-}" ] || [ -z "${CLOUDFLARE_ACCOUNT_ID:-}" ]; then
      echo "D1_MODE=remote requires CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID in the project .env file." >&2
      echo "Or set D1_MODE=local to use the local SQLite copy instead." >&2
      exit 1
    fi
    echo "Using Cloudflare D1 (remote) database hanmate-db"
    wrangler d1 migrations apply hanmate-db --remote
    exec wrangler dev --remote --ip 0.0.0.0 --port 8787
    ;;
  local)
    echo "Using local D1 database stored in the hanmate-worker-state volume"
    wrangler d1 migrations apply hanmate-db --local
    exec wrangler dev --ip 0.0.0.0 --port 8787
    ;;
  *)
    echo "D1_MODE must be 'remote' or 'local' (got: $D1_MODE)" >&2
    exit 1
    ;;
esac
