# ──────────────────────────────────────────────────────────────────────────
# STAGES: deploy the KwanTalk feed Worker (ADR 0012) and connect JP Tutor v3 to it.
# Keep every stage inside run_wizard and the last line as is.
# ──────────────────────────────────────────────────────────────────────────

APP_ORIGIN="${KWANKII_APP_ORIGIN:-https://pimsleur-webapp.vercel.app}"
WORKER_SHA256="__WORKER_SHA256__"
WORK_DIR="${KWANKII_FEED_DIR:-$HOME/.kwankii-feed}"
JP_ENV="${JP_TUTOR_ENV:-$HOME/home-lab/jp-tutor-v3/.env}"
WORKER_NAME="kwankii-feed"
MIN_NODE="22.12.0"

# node_ok succeeds when node and npx exist and node is at least MIN_NODE.
node_ok() {
  command -v node >/dev/null 2>&1 && command -v npx >/dev/null 2>&1 || return 1
  local have first
  have=$(node -p 'process.versions.node' 2>/dev/null) || return 1
  first=$(printf '%s\n%s\n' "$MIN_NODE" "$have" | sort -t. -k1,1n -k2,2n -k3,3n | head -n1)
  [[ "$first" == "$MIN_NODE" ]]
}

# probe URL OUTFILE [curl args...] prints the HTTP status code (000 when it cannot connect).
probe() {
  curl -s --max-time 15 -o "$2" -w '%{http_code}' "${@:3}" "$1" || true
}

run_wizard() {

TOTAL_STAGES=7

banner "KwanTalk feed: send JP Tutor lessons to Cloudflare"

stage "Check this computer"
say "This creates a small Cloudflare Worker with a KV store in YOUR Cloudflare account."
say "JP Tutor v3 sends each finished English lesson to it, and the KwanTalk app reads them."
say "Nothing connects into your home lab."
for tool in curl shasum openssl; do
  command -v "$tool" >/dev/null 2>&1 || { warn "$tool is missing"; exit 1; }
done
if ! node_ok; then
  warn "Node.js 22.12 or newer is needed for Wrangler (Cloudflare's tool)."
  if command -v nvm >/dev/null 2>&1; then
    say "Run 'nvm install 22 && nvm use 22' and then run this script again."
  else
    open_url "https://nodejs.org/en/download"
    say "Install Node.js 22 or newer, open a new terminal, and run this script again."
  fi
  exit 1
fi
say "Node $(node --version) found."
[[ -f "$JP_ENV" ]] || { warn "Could not find $JP_ENV. Set JP_TUTOR_ENV to the path of the JP Tutor v3 .env file."; exit 1; }
mkdir -p "$WORK_DIR"
chmod 700 "$WORK_DIR"
ENV_FILE="$WORK_DIR/.env"
say "Working files: $WORK_DIR"
say "JP Tutor settings will be written to: $JP_ENV"

stage "Log in to Cloudflare"
say "Wrangler opens your browser to ask permission. No API token is needed."
confirm "Run 'wrangler login' now?" || { warn "stopped by you"; exit 1; }
(cd "$WORK_DIR" && npx --yes wrangler@latest login)
(cd "$WORK_DIR" && npx --yes wrangler@latest whoami) || { warn "login did not finish"; exit 1; }

stage "Create the KV store"
say "KV is Cloudflare's key-value store. The free plan allows 1,000 writes a day, enough for a lesson feed."
KV_ID=$(_existing KV_ID || true)
if [[ -n "$KV_ID" ]]; then
  say "Reusing the store from your last run."
else
  confirm "Create the KV store 'kwankii-feed' now?" || { warn "stopped by you"; exit 1; }
  KV_OUT=$(cd "$WORK_DIR" && npx --yes wrangler@latest kv namespace create kwankii-feed 2>&1) || { printf '%s\n' "$KV_OUT"; warn "Could not create the store."; exit 1; }
  KV_ID=$(printf '%s\n' "$KV_OUT" | grep -Eo '[a-f0-9]{32}' | head -n1 || true)
  if [[ -z "$KV_ID" ]]; then
    printf '%s\n' "$KV_OUT"
    ask KV_ID "Paste the 32-character store id from the lines above:"
  fi
  write_env KV_ID "$KV_ID"
fi

stage "Get the Worker and check it"
WORKER_SRC="${KWANKII_FEED_WORKER_URL:-$APP_ORIGIN/setup/feed-worker.js}"
say "Downloading the Worker source from $WORKER_SRC and checking its SHA-256."
curl -fsSL "$WORKER_SRC" -o "$WORK_DIR/index.js" || { warn "download failed"; exit 1; }
ACTUAL_SHA256=$(shasum -a 256 "$WORK_DIR/index.js" | awk '{print $1}')
if [[ "$ACTUAL_SHA256" != "$WORKER_SHA256" ]]; then
  warn "Checksum mismatch."
  say "expected $WORKER_SHA256"
  say "got      $ACTUAL_SHA256"
  warn "Do not deploy this file."
  exit 1
fi
say "Checksum matches. You can read the code at $WORK_DIR/index.js before deploying."
ask EXTRA_ORIGIN "Another app address to allow (optional, press Enter to skip):"
ORIGINS="$APP_ORIGIN"
[[ -n "${EXTRA_ORIGIN:-}" ]] && ORIGINS="$ORIGINS,${EXTRA_ORIGIN%/}"
cat > "$WORK_DIR/wrangler.toml" <<TOML
name = "$WORKER_NAME"
main = "index.js"
compatibility_date = "2026-01-01"

[[kv_namespaces]]
binding = "FEED"
id = "$KV_ID"

[vars]
ALLOWED_ORIGINS = "$ORIGINS"
TOML
say "Wrote $WORK_DIR/wrangler.toml"

stage "Deploy the Worker"
say "This creates the Worker '$WORKER_NAME' in your Cloudflare account."
note "If Wrangler asks you to pick a workers.dev subdomain, choose any name."
confirm "Deploy now?" || { warn "stopped by you"; exit 1; }
DEPLOY_OUT="$WORK_DIR/deploy-output.ndjson"
rm -f "$DEPLOY_OUT"
# Run Wrangler straight on the terminal (no pipe), or it cannot ask you questions such as the subdomain.
deploy_worker() {
  (cd "$WORK_DIR" && WRANGLER_OUTPUT_FILE_PATH="$DEPLOY_OUT" npx --yes wrangler@latest deploy)
}
if ! deploy_worker; then
  warn "The deploy did not finish. The usual cause is that your account has no workers.dev subdomain yet."
  open_url "https://dash.cloudflare.com/?to=/:account/workers/onboarding"
  step "In the Cloudflare page, choose a subdomain name (any name) and confirm."
  pause "Press Enter when the subdomain is registered, and the deploy will run again."
  deploy_worker || { warn "The deploy failed again. Read the message above, fix it, and run this script again."; exit 1; }
fi
WORKER_URL=$(grep -Eo 'https://[A-Za-z0-9._-]+\.workers\.dev' "$DEPLOY_OUT" 2>/dev/null | head -n1 || true)
if [[ -z "$WORKER_URL" ]]; then
  warn "Could not read the Worker address automatically."
  ask WORKER_URL "Paste the https://...workers.dev address Wrangler printed:"
fi
write_env WORKER_URL "$WORKER_URL"

stage "Create the write key"
say "The write key lets JP Tutor publish lessons. Only your home lab and the Worker know it."
EXISTING_KEY=$(_existing PUBLISH_KEY || true)
if [[ -n "$EXISTING_KEY" ]]; then
  PUBLISH_KEY="$EXISTING_KEY"
  say "Reusing the key from your last run."
else
  PUBLISH_KEY=$(openssl rand -hex 32)
  write_env PUBLISH_KEY "$PUBLISH_KEY"
fi
printf '%s' "$PUBLISH_KEY" | (cd "$WORK_DIR" && npx --yes wrangler@latest secret put PUBLISH_KEY) >/dev/null
say "Saved the key to your Worker as a secret."
JP_KEYS=(FEED_WORKER_URL FEED_PUBLISH_KEY FEED_APP_ORIGIN)
JP_VALUES=("$WORKER_URL" "$PUBLISH_KEY" "$APP_ORIGIN")
for index in 0 1 2; do
  key="${JP_KEYS[$index]}"
  sed -i.bak "/^${key}=/d" "$JP_ENV" && rm -f "$JP_ENV.bak"
  printf "%s='%s'\n" "$key" "${JP_VALUES[$index]}" >> "$JP_ENV"
  say "wrote $key to $JP_ENV"
done

stage "Test it"
say "Registering a throwaway token, reading the feed with it, and removing it."
TEST_TOKEN=$(openssl rand -hex 16)
TEST_HASH=$(printf '%s' "$TEST_TOKEN" | shasum -a 256 | awk '{print $1}')
REGISTERED="000"
for attempt in $(seq 1 24); do
  REGISTERED=$(probe "$WORKER_URL/tokens" /dev/null -X PUT -H "Authorization: Bearer $PUBLISH_KEY" -H "Content-Type: application/json" -d "{\"token_hash\":\"$TEST_HASH\",\"owner\":\"setup-check-owner\"}")
  [[ "$REGISTERED" == "200" ]] && break
  [[ "$REGISTERED" == "401" ]] && break
  say "Not ready yet (answer $REGISTERED). Waiting 5 seconds... ($attempt/24)"
  sleep 5
done
[[ "$REGISTERED" == "200" ]] || { warn "The Worker answered $REGISTERED. Wait a little, then run this script again."; exit 1; }
FEED=$(probe "$WORKER_URL/feed" /dev/null -H "Origin: $APP_ORIGIN" -H "Authorization: Bearer $TEST_TOKEN")
probe "$WORKER_URL/tokens/$TEST_HASH" /dev/null -X DELETE -H "Authorization: Bearer $PUBLISH_KEY" >/dev/null
[[ "$FEED" == "200" ]] || { warn "Reading the feed answered $FEED instead of 200."; exit 1; }
say "The feed works."

stage "Connect JP Tutor v3"
say "Restart JP Tutor so it picks up the new settings:"
step "cd ~/home-lab && docker compose -p jp-tutor-v3 -f jp-tutor-v3/compose.yaml up -d"
say "Then make a link for a learner and send it to them privately (it shows the token once):"
step "docker compose -p jp-tutor-v3 -f jp-tutor-v3/compose.yaml exec api python -m jp_tutor.feed issue <discord_user_id>"
say "To publish the lessons that already exist:"
step "docker compose -p jp-tutor-v3 -f jp-tutor-v3/compose.yaml exec worker python -m jp_tutor.feed backfill"
warn "Keep your Cloudflare account on the Free plan unless you want to pay for extra use."
note "To remove everything later: cd $WORK_DIR && npx wrangler delete $WORKER_NAME"

finish
printf '  Worker address: %s\n' "$WORKER_URL"
printf '  JP Tutor settings: %s\n\n' "$JP_ENV"
}

run_wizard "$@"; exit
