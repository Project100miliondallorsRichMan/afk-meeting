#!/usr/bin/env bash
# Deploy to Cloud Run (Claude API). Needs Secret Manager secret `anthropic-api-key`:
#   printf '%s' "$ANTHROPIC_API_KEY" | gcloud secrets create anthropic-api-key --data-file=- --project <id>
# Usage: scripts/deploy.sh <gcp-project-id> [region]
set -euo pipefail
cd "$(dirname "$0")/.."

PROJECT="${1:?usage: scripts/deploy.sh <gcp-project-id> [region]}"
REGION="${2:-asia-northeast3}"
SERVICE=afk-meeting

# Cloud Run's default service account must read the secret.
NUM="$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')"
gcloud secrets add-iam-policy-binding anthropic-api-key --project "$PROJECT" \
  --member "serviceAccount:${NUM}-compute@developer.gserviceaccount.com" \
  --role roles/secretmanager.secretAccessor --quiet >/dev/null

gcloud run deploy "$SERVICE" \
  --project "$PROJECT" \
  --region "$REGION" \
  --source . \
  --allow-unauthenticated \
  --set-secrets ANTHROPIC_API_KEY=anthropic-api-key:latest \
  --set-env-vars "ANTHROPIC_MODEL=${ANTHROPIC_MODEL:-claude-haiku-5-5}" \
  --min-instances 1 \
  --quiet

gcloud run services describe "$SERVICE" --project "$PROJECT" --region "$REGION" --format='value(status.url)'
