#!/usr/bin/env bash
# Deploy to Cloud Run. Usage: scripts/deploy.sh <gcp-project-id> [region]
# Reads GEMINI_API_KEY from .env without printing it.
set -euo pipefail
cd "$(dirname "$0")/.."

PROJECT="${1:?usage: scripts/deploy.sh <gcp-project-id> [region]}"
REGION="${2:-asia-northeast3}"
SERVICE=afk-meeting

[ -f .env ] || { echo ".env not found (needs GEMINI_API_KEY=...)" >&2; exit 1; }
KEY="$(grep -E '^GEMINI_API_KEY=' .env | head -1 | cut -d= -f2-)"
[ -n "$KEY" ] || { echo "GEMINI_API_KEY missing in .env" >&2; exit 1; }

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
  --min-instances 1 \
  --quiet

gcloud run services describe "$SERVICE" --project "$PROJECT" --region "$REGION" --format='value(status.url)'
