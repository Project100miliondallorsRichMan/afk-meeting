#!/usr/bin/env bash
# Deploy to Cloud Run. Usage: scripts/deploy.sh dev|prod [region]
#   prod = judging project (the URL submitted to the judges), dev = team testing.
# Reads GEMINI_API_KEY from .env.dev or .env.prod (separate keys, separate quotas) without printing it.
set -euo pipefail
cd "$(dirname "$0")/.."

case "${1:-}" in
  prod) PROJECT=gdp-event-m2qm7k; MIN=1 ;;        # warm instance so the judge robot never hits a cold start
  dev)  PROJECT=afk-meeting-dev-12051623; MIN=0 ;; # scales to zero, costs nothing when idle
  *) echo "usage: scripts/deploy.sh dev|prod [region]" >&2; exit 1 ;;
esac
REGION="${2:-asia-northeast3}"
SERVICE=afk-meeting

ENV_SRC=".env.$1"
[ -f "$ENV_SRC" ] || { echo "$ENV_SRC not found (needs GEMINI_API_KEY=...)" >&2; exit 1; }
KEY="$(grep -E '^GEMINI_API_KEY=' "$ENV_SRC" | head -1 | cut -d= -f2-)"
[ -n "$KEY" ] || { echo "GEMINI_API_KEY missing in $ENV_SRC" >&2; exit 1; }

# Pass the key through a temp file, not the command line, so it never shows in ps.
ENVFILE="$(mktemp)"
trap 'rm -f "$ENVFILE"' EXIT
printf 'GEMINI_API_KEY: "%s"\n' "$KEY" > "$ENVFILE"
[ -n "${GEMINI_MODEL:-}" ] && printf 'GEMINI_MODEL: "%s"\n' "$GEMINI_MODEL" >> "$ENVFILE"

gcloud run deploy "$SERVICE" \
  --project "$PROJECT" \
  --region "$REGION" \
  --source . \
  --allow-unauthenticated \
  --env-vars-file "$ENVFILE" \
  --min-instances "$MIN" \
  --quiet

gcloud run services describe "$SERVICE" --project "$PROJECT" --region "$REGION" --format='value(status.url)'
