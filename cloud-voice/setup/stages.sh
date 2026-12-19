# ──────────────────────────────────────────────────────────────────────────
# STAGES: KwanTalk cloud voice on the learner's own Cloudflare account.
# Keep every stage inside run_wizard and the last line as is: bash then parses
# the whole file before the first prompt, so an edit mid-run can't break it.
# ──────────────────────────────────────────────────────────────────────────

APP_ORIGIN="${KWANKII_APP_ORIGIN:-https://kwantalk.vercel.app}"
WORKER_SHA256="__WORKER_SHA256__"
WORK_DIR="${KWANKII_DIR:-$HOME/.kwankii-cloud-voice}"
WORKER_NAME="kwankii-cloud-voice"

MIN_NODE="22.12.0"

# existing_kv_id prints the id of the KV namespace titled $1, or nothing when there is none.
existing_kv_id() {
  local out
  out=$(cd "$WORK_DIR" && npx --yes wrangler@latest kv namespace list 2>/dev/null) || return 0
  printf '%s\n' "$out" | awk -v title="\"$1\"" '
    /"id"[[:space:]]*:/ && match($0, /[a-f0-9]{32}/) { id = substr($0, RSTART, RLENGTH) }
    $0 ~ title { print id; exit }
  '
}

# node_ok succeeds when node and npx exist and node is at least MIN_NODE.
node_ok() {
  command -v node >/dev/null 2>&1 && command -v npx >/dev/null 2>&1 || return 1
  local have first
  have=$(node -p 'process.versions.node' 2>/dev/null) || return 1
  first=$(printf '%s\n%s\n' "$MIN_NODE" "$have" | sort -t. -k1,1n -k2,2n -k3,3n | head -n1)
  [[ "$first" == "$MIN_NODE" ]]
}

run_wizard() {

TOTAL_STAGES=7

banner "KwanTalk: free English cloud voice (Cloudflare)"

stage "Check your Mac"
say "This sets up a small Cloudflare Worker in YOUR free Cloudflare account."
say "It reads English sentences and returns audio. Nothing is shared with us."
[[ "$(uname -s)" == "Darwin" || "$(uname -s)" == "Linux" ]] || warn "This script is written for macOS and Linux (including WSL). Other systems may work but are untested."
command -v curl >/dev/null 2>&1 || { warn "curl is missing"; exit 1; }
command -v shasum >/dev/null 2>&1 || command -v sha256sum >/dev/null 2>&1 || { warn "shasum or sha256sum is missing"; exit 1; }
command -v openssl >/dev/null 2>&1 || { warn "openssl is missing"; exit 1; }
if ! node_ok; then
  if command -v node >/dev/null 2>&1; then
    warn "Node.js $(node --version) is too old. Wrangler (Cloudflare's tool) needs $MIN_NODE or newer."
  else
    warn "Node.js is not installed. Wrangler (Cloudflare's tool) needs $MIN_NODE or newer."
  fi
  if command -v brew >/dev/null 2>&1; then
    say "Homebrew installs Node 22 next to your current Node. Your other projects keep their version."
    confirm "Install Node 22 with Homebrew now (brew install node@22)?" || { warn "stopped by you"; exit 1; }
    brew install node@22
    # node@22 is keg-only, so put it first on PATH for this script only.
    export PATH="$(brew --prefix node@22)/bin:$PATH"
    hash -r
  else
    open_url "https://nodejs.org/en/download"
    warn "Install Node.js 22 or newer from that page, open a new Terminal, then run this script again."
    exit 1
  fi
  node_ok || { warn "Still on Node $(node --version 2>/dev/null || echo none). Install Node 22 or newer and run this script again."; exit 1; }
fi
say "Node $(node --version) found."
mkdir -p "$WORK_DIR"
chmod 700 "$WORK_DIR"
ENV_FILE="$WORK_DIR/.env"
say "Files go in $WORK_DIR"

stage "Cloudflare account"
say "You need a free Cloudflare account. No card is needed for the free plan."
open_url "https://dash.cloudflare.com/sign-up"
step "Sign up, or log in if you already have an account, and verify your email."
step "Do NOT add a paid plan. The free plan gives 10,000 Neurons of Workers AI per day."
pause "Press Enter when you are logged in to the Cloudflare dashboard."

stage "Log in with Wrangler"
say "Wrangler is Cloudflare's command line tool. It opens your browser to ask permission."
say "No API token is needed."
confirm "Run 'wrangler login' now?" || { warn "stopped by you"; exit 1; }
(cd "$WORK_DIR" && npx --yes wrangler@latest login)
(cd "$WORK_DIR" && npx --yes wrangler@latest whoami) || { warn "login did not finish"; exit 1; }

stage "Download and verify the Worker"
say "Downloading the Worker source from $APP_ORIGIN and checking its SHA-256."
curl -fsSL "$APP_ORIGIN/setup/cloud-voice-worker.js" -o "$WORK_DIR/index.js" || { warn "download failed"; exit 1; }
if command -v shasum >/dev/null 2>&1; then
  ACTUAL_SHA256=$(shasum -a 256 "$WORK_DIR/index.js" | awk '{print $1}')
else
  ACTUAL_SHA256=$(sha256sum "$WORK_DIR/index.js" | awk '{print $1}')
fi
if [[ "$ACTUAL_SHA256" != "$WORKER_SHA256" ]]; then
  warn "Checksum mismatch."
  say "expected $WORKER_SHA256"
  say "got      $ACTUAL_SHA256"
  warn "Do not deploy this file. Download the script again from $APP_ORIGIN/cloud-voice"
  exit 1
fi
say "Checksum matches. You can read the code at $WORK_DIR/index.js before deploying."
say "The app will be allowed to call the Worker from: $APP_ORIGIN"
ask EXTRA_ORIGIN "Another app address to allow (optional, press Enter to skip):"
ORIGINS="$APP_ORIGIN"
[[ -n "${EXTRA_ORIGIN:-}" ]] && ORIGINS="$ORIGINS,${EXTRA_ORIGIN%/}"
KV_TOML=""
LESSONS_KV_ID=$(_existing LESSONS_KV_ID || true)
if [[ -z "$LESSONS_KV_ID" ]]; then
  say "Optional: let this Worker publish lessons that other learners can find. It needs a small KV store."
  if confirm "Create the KV store 'kwankii-lessons' and turn publishing on?"; then
    LESSONS_KV_ID=$(existing_kv_id kwankii-lessons || true)
    if [[ -n "$LESSONS_KV_ID" ]]; then
      say "A KV store named 'kwankii-lessons' already exists, so this run reuses it."
    else
      if ! KV_OUT=$(cd "$WORK_DIR" && npx --yes wrangler@latest kv namespace create kwankii-lessons 2>&1); then
        LESSONS_KV_ID=$(existing_kv_id kwankii-lessons || true)
        if [[ -z "$LESSONS_KV_ID" ]]; then
          printf '%s\n' "$KV_OUT"
          warn "Could not create the store."
          ask LESSONS_KV_ID "Paste the 32-character store id from the lines above:"
        fi
      else
        LESSONS_KV_ID=$(printf '%s\n' "$KV_OUT" | grep -Eo '[a-f0-9]{32}' | head -n1 || true)
        if [[ -z "$LESSONS_KV_ID" ]]; then
          printf '%s\n' "$KV_OUT"
          ask LESSONS_KV_ID "Paste the 32-character store id from the lines above:"
        fi
      fi
    fi
    write_env LESSONS_KV_ID "$LESSONS_KV_ID"
  fi
else
  say "Publishing stays on: reusing the KV store from your last run."
fi
if [[ -n "$LESSONS_KV_ID" ]]; then
  KV_TOML=$'[[kv_namespaces]]\nbinding = "LESSONS"\nid = "'"$LESSONS_KV_ID"$'"\n'
fi
cat > "$WORK_DIR/wrangler.toml" <<TOML
name = "$WORKER_NAME"
main = "index.js"
compatibility_date = "2026-01-01"

[ai]
binding = "AI"

$KV_TOML
[vars]
ALLOWED_ORIGINS = "$ORIGINS"
TOML
say "Wrote $WORK_DIR/wrangler.toml"

stage "Deploy the Worker"
say "This creates the Worker '$WORKER_NAME' in your Cloudflare account."
note "If Wrangler asks you to pick a workers.dev subdomain, choose any name."
# edge-tts-universal is an npm dependency of the Worker; install it in $WORK_DIR
# so Wrangler can bundle the edge-tts import when deploying.
cat > "$WORK_DIR/package.json" <<PKG
{
  "name": "kwankii-cloud-voice",
  "private": true,
  "main": "index.js",
  "dependencies": {
    "edge-tts-universal": "^1.4.0"
  }
}
PKG
if [[ -f "$WORK_DIR/package.json" ]]; then
  (cd "$WORK_DIR" && npm install --omit=dev --no-audit --no-fund >/dev/null 2>&1 || true)
fi
confirm "Deploy now?" || { warn "stopped by you"; exit 1; }
DEPLOY_OUT="$WORK_DIR/deploy-output.ndjson"
rm -f "$DEPLOY_OUT"
# Run Wrangler straight on the terminal (no pipe), or it cannot ask you questions such as the workers.dev subdomain.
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

stage "Create the app key"
say "The app key is a long random password. Only the app and your Worker know it."
EXISTING_KEY=$(_existing APP_KEY || true)
if [[ -n "$EXISTING_KEY" ]]; then
  APP_KEY="$EXISTING_KEY"
  say "Reusing the key from your last run."
else
  APP_KEY=$(openssl rand -hex 24)
  write_env APP_KEY "$APP_KEY"
fi
printf '%s' "$APP_KEY" | (cd "$WORK_DIR" && npx --yes wrangler@latest secret put APP_KEY) >/dev/null
say "Saved the key to your Worker as a secret."

stage "Test it"
say "Checking the Worker and asking it to speak one sentence."
# A new workers.dev address can take a minute or two to answer, so try again for a while.
# curl prints 000 while the address does not resolve yet.
# probe URL OUTFILE [curl args...] prints the HTTP status code.
probe() {
  curl -s --max-time 15 -o "$2" -w '%{http_code}' "${@:3}" "$1" || true
}
HEALTH="000"
for attempt in $(seq 1 24); do
  HEALTH=$(probe "$WORKER_URL/health" /dev/null -H "Origin: $APP_ORIGIN" -H "Authorization: Bearer $APP_KEY")
  [[ "$HEALTH" == "200" ]] && break
  [[ "$HEALTH" == "401" || "$HEALTH" == "403" ]] && break
  say "Not ready yet (answer $HEALTH). Waiting 5 seconds... ($attempt/24)"
  sleep 5
done
case "$HEALTH" in
  200) say "Health check passed." ;;
  401) warn "The Worker rejected the app key (401). Run this script again."; exit 1 ;;
  403) warn "The Worker rejected the origin $APP_ORIGIN (403). Run this script again."; exit 1 ;;
  *) warn "The Worker still answers $HEALTH after 2 minutes. Wait a little, then run this script again."; exit 1 ;;
esac
TEST_MP3="$WORK_DIR/test.mp3"
TTS="000"
for attempt in 1 2 3 4 5; do
  TTS=$(probe "$WORKER_URL/tts" "$TEST_MP3" -X POST -H "Origin: $APP_ORIGIN" -H "Authorization: Bearer $APP_KEY" -H "Content-Type: application/json" -d '{"text":"Hello, your KwanTalk cloud voice is working."}')
  [[ "$TTS" == "200" || "$TTS" == "429" ]] && break
  say "The voice is not ready yet (answer $TTS). Waiting 5 seconds... ($attempt/5)"
  sleep 5
done
if [[ "$TTS" == "200" ]]; then
  say "Got audio ($(wc -c < "$TEST_MP3" | tr -d ' ') bytes)."
  command -v afplay >/dev/null 2>&1 && afplay "$TEST_MP3" || true
elif [[ "$TTS" == "429" ]]; then
  warn "Today's free quota is used up. The voice works, try again after 00:00 UTC."
else
  warn "The voice request answered $TTS. Run this script again, or open an issue with this number."
  exit 1
fi

stage "Put it in the app"
say "Open the app, go to Settings, open Advanced, and fill in the 'Your Cloudflare' section:"
step "Worker address: $WORKER_URL"
step "App key: copied to your clipboard if you say yes below (also saved in $ENV_FILE)."
step "In Settings, open Advanced and 'Your Cloudflare', turn on cloud voice, then press 'Test connection'."
copy_key() {
  if command -v pbcopy >/dev/null 2>&1; then printf '%s' "$APP_KEY" | pbcopy;
  elif command -v wl-copy >/dev/null 2>&1; then printf '%s' "$APP_KEY" | wl-copy;
  elif command -v xclip >/dev/null 2>&1; then printf '%s' "$APP_KEY" | xclip -selection clipboard;
  else return 1; fi
}
if { command -v pbcopy >/dev/null 2>&1 || command -v wl-copy >/dev/null 2>&1 || command -v xclip >/dev/null 2>&1; } && confirm "Copy the app key to the clipboard now?"; then
  copy_key
  say "Copied. Paste it in the 'App key' field."
fi
open_url "$APP_ORIGIN/settings"
warn "Keep your Cloudflare account on the Free plan. Do not buy Workers Paid unless you want to pay for extra voice use."
note "To remove everything later: cd $WORK_DIR && npx wrangler delete $WORKER_NAME"

finish
# finish clears the screen, so print the values to paste once more at the very end.
printf '  Your cloud voice settings for the app (Settings > Advanced > Your Cloudflare):\n'
printf '    Worker address: %s\n' "$WORKER_URL"
printf '    App key:        saved in %s (line APP_KEY=...)\n' "$ENV_FILE"
printf '    Show the key:   grep APP_KEY %s\n\n' "$ENV_FILE"
}

run_wizard "$@"; exit
