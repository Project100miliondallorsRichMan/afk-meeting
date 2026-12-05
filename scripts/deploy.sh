#!/usr/bin/env bash
# Deploy to Cloud Run with Vertex AI (no API key). Usage: scripts/deploy.sh <gcp-project-id> [region]
set -euo pipefail
cd "$(dirname "$0")/.."

PROJECT="${1:?usage: scripts/deploy.sh <gcp-project-id> [region]}"
REGION="${2:-asia-northeast3}"
SERVICE=afk-meeting

# Cloud Run runs as the default compute service account; it needs Vertex AI access.
NUM="$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')"
gcloud projects add-iam-policy-binding "$PROJECT" \
  --member "serviceAccount:${NUM}-compute@developer.gserviceaccount.com" \
  --role roles/aiplatform.user --condition=None --quiet >/dev/null

gcloud run deploy "$SERVICE" \
  --project "$PROJECT" \
  --region "$REGION" \
  --source . \
  --allow-unauthenticated \
  --set-env-vars "GOOGLE_CLOUD_PROJECT=${PROJECT},GEMINI_MODEL=${GEMINI_MODEL:-gemini-3-flash-preview}" \
  --min-instances 1 \
  --quiet

gcloud run services describe "$SERVICE" --project "$PROJECT" --region "$REGION" --format='value(status.url)'
