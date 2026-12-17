#!/bin/sh
# crewdesk-web: runs the account service and the web client (apps/auth-api) with workerd.
# Data (accounts, sessions, avatars, generated keys) lives in $CREWDESK_DATA_DIR.
set -eu

APP_DIR=${CREWDESK_APP_DIR:-/app}
DATA_DIR=${CREWDESK_DATA_DIR:-/data}
PORT=${PORT:-3100}

: "${PUBLIC_URL:?PUBLIC_URL is required: the address people open, such as http://localhost:3100}"
: "${SIGNAL_URL:?SIGNAL_URL is required: the Signal address browsers and hosts use, such as ws://localhost:8081/v1/signal}"
: "${REMOTE_AUTH_WEBHOOK_SECRET:?REMOTE_AUTH_WEBHOOK_SECRET is required: the same value as on crewdesk-signal}"
: "${REMOTE_AUTH_WEBHOOK_URL:?REMOTE_AUTH_WEBHOOK_URL is required: Signal's /internal/auth-events, such as http://crewdesk-signal:8081/internal/auth-events}"

# Email: either a full SMTP account or development codes shown on the page.
if [ -z "${EMAIL_SMTP_HOST:-}" ]; then
  # A port alone (such as the compose default) is not an SMTP account.
  EMAIL_SMTP_PORT=
  if [ "${AUTH_EXPOSE_DEVELOPMENT_CODE:-false}" != "true" ]; then
    echo "[crewdesk-web] WARNING: no email delivery. Set EMAIL_SMTP_HOST, EMAIL_SMTP_PORT, EMAIL_SMTP_USERNAME," >&2
    echo "[crewdesk-web] EMAIL_SMTP_PASSWORD and EMAIL_FROM, or AUTH_EXPOSE_DEVELOPMENT_CODE=true for a test." >&2
    echo "[crewdesk-web] Until then, sign-in answers \"Email sign-in delivery is not configured\"." >&2
  fi
else
  for name in EMAIL_SMTP_PORT EMAIL_SMTP_USERNAME EMAIL_SMTP_PASSWORD EMAIL_FROM; do
    eval "value=\${$name:-}"
    if [ -z "$value" ]; then
      echo "[crewdesk-web] EMAIL_SMTP_HOST is set, so $name is required too" >&2
      exit 1
    fi
  done
fi
case $PUBLIC_URL in
  http://localhost:* | http://localhost | http://127.0.0.1:* | http://127.0.0.1 | https://*) ;;
  http://*) echo "[crewdesk-web] note: $PUBLIC_URL is plain HTTP. It works for a test; use HTTPS for real accounts." >&2 ;;
  *) echo "[crewdesk-web] PUBLIC_URL must start with http:// or https://" >&2; exit 1 ;;
esac

mkdir -p "$DATA_DIR/state" "$DATA_DIR/library"
WORKSPACE_DATA_DIR=${WORKSPACE_DATA_DIR:-$DATA_DIR}
umask 077

# Ticket keys and service secrets: generated on the first start unless they are given.
GENERATED="$DATA_DIR/generated.env"
if [ ! -s "$GENERATED" ]; then
  node "$APP_DIR/generate-ticket-keys.mjs" "${REMOTE_TICKET_KEY_ID:-crewdesk-1}" >"$GENERATED.tmp"
  mv "$GENERATED.tmp" "$GENERATED"
  echo "[crewdesk-web] generated ticket keys and secrets in $GENERATED"
fi
for name in REMOTE_TICKET_KEY_ID REMOTE_TICKET_PRIVATE_JWK REMOTE_TICKET_PUBLIC_JWKS SKILLS_ADMIN_TOKEN \
  SITE_REPORT_HASH_SECRET COMPANY_SIGN_IN_SECRET SERVER_CLAIMS_ADMIN_TOKEN WORKSPACE_KEY_SECRET; do
  eval "given=\${$name:-}"
  if [ -z "$given" ]; then
    value=$(sed -n "s/^$name='\(.*\)'\$/\1/p" "$GENERATED")
    eval "$name=\$value"
  fi
done
if [ -z "${WORKSPACE_KEY_SECRET:-}" ]; then
  WORKSPACE_KEY_SECRET=$(node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))")
  printf "WORKSPACE_KEY_SECRET='%s'\n" "$WORKSPACE_KEY_SECRET" >>"$GENERATED"
  echo "[crewdesk-web] added WORKSPACE_KEY_SECRET to $GENERATED"
fi
REMOTE_SIGNAL_URL=$SIGNAL_URL
export REMOTE_TICKET_KEY_ID REMOTE_TICKET_PRIVATE_JWK REMOTE_TICKET_PUBLIC_JWKS SKILLS_ADMIN_TOKEN \
  SITE_REPORT_HASH_SECRET COMPANY_SIGN_IN_SECRET SERVER_CLAIMS_ADMIN_TOKEN WORKSPACE_KEY_SECRET REMOTE_SIGNAL_URL

# Runtime settings for the Worker. wrangler reads .dev.vars next to the Worker config.
VARS="$APP_DIR/dist/server/.dev.vars"
: >"$VARS"
for name in PUBLIC_URL AUTH_EXPOSE_DEVELOPMENT_CODE EMAIL_SMTP_HOST EMAIL_SMTP_PORT EMAIL_SMTP_USERNAME \
  EMAIL_SMTP_PASSWORD EMAIL_FROM EMAIL_REPLY_TO EMAIL_LICENSE_FROM EMAIL_LICENSE_REPLY_TO \
  REMOTE_TICKET_KEY_ID REMOTE_TICKET_PRIVATE_JWK REMOTE_TICKET_PUBLIC_JWKS REMOTE_SIGNAL_URL \
  REMOTE_AUTH_WEBHOOK_URL REMOTE_AUTH_WEBHOOK_SECRET SKILLS_ADMIN_TOKEN SITE_REPORT_HASH_SECRET \
  COMPANY_SIGN_IN_SECRET SERVER_CLAIMS_ADMIN_TOKEN WORKSPACE_KEY_SECRET \
  WORKSPACE_PROVIDER_BASE_URL WORKSPACE_OLLAMA_BASE_URL WORKSPACE_OWNER_EMAIL WORKSPACE_OWNER_USER_ID WORKSPACE_DATA_DIR \
  VERTEX_LIVE_PORT BROWSER_BRIDGE_SECRET \
  GOOGLE_OAUTH_CLIENT_ID GOOGLE_OAUTH_CLIENT_SECRET; do
  eval "value=\${$name:-}"
  [ -n "$value" ] || continue
  case $value in *"'"*) echo "[crewdesk-web] $name must not contain a single quote" >&2; exit 1 ;; esac
  printf "%s='%s'\n" "$name" "$value" >>"$VARS"
done

export WRANGLER_SEND_METRICS=false
WRANGLER="$APP_DIR/node_modules/.bin/wrangler"
CONFIG="$APP_DIR/dist/server/wrangler.json"

"$WRANGLER" d1 migrations apply DB --local --persist-to "$DATA_DIR/state" -c "$CONFIG" >/dev/null
echo "[crewdesk-web] database migrations applied"

# workerd does not run cron triggers by itself: call them as Cloudflare would (see cron.mjs).
node "$APP_DIR/cron.mjs" "$PORT" &

# Vertex Gemini Live (call button) — uses GCE metadata ADC + WORKSPACE_KEY_SECRET tickets.
export VERTEX_LIVE_PORT=${VERTEX_LIVE_PORT:-3101}
export VERTEX_PROJECT=${VERTEX_PROJECT:-}
export VERTEX_LIVE_LOCATION=${VERTEX_LIVE_LOCATION:-${VERTEX_LOCATION:-us-central1}}
export VERTEX_LIVE_MODEL=${VERTEX_LIVE_MODEL:-gemini-live-2.5-flash-native-audio}
export VERTEX_IMAGE_MODEL=${VERTEX_IMAGE_MODEL:-gemini-3-pro-image}
export VERTEX_IMAGE_LOCATION=${VERTEX_IMAGE_LOCATION:-${VERTEX_LOCATION:-$VERTEX_LIVE_LOCATION}}
export VERTEX_CREDENTIAL_FILE=${VERTEX_CREDENTIAL_FILE:-}
if [ -n "${VERTEX_CREDENTIAL_FILE:-}" ]; then
  export GOOGLE_APPLICATION_CREDENTIALS=$VERTEX_CREDENTIAL_FILE
fi
node "$APP_DIR/vertex-live.mjs" &

echo "[crewdesk-web] listening on $PUBLIC_URL (port $PORT); vertex-live on $VERTEX_LIVE_PORT"
exec "$WRANGLER" dev -c "$CONFIG" --local --ip 0.0.0.0 --port "$PORT" --persist-to "$DATA_DIR/state" \
  --test-scheduled --show-interactive-dev-session=false --log-level "${WRANGLER_LOG_LEVEL:-warn}"
