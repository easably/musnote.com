#!/usr/bin/env bash
# Push to main runs this from GitHub Actions.
# Copies only api/ to DEPLOY_PATH and rebuilds that container.
# The static site stays on Cloudflare Pages.
set -euo pipefail

: "${SSH_PRIVATE_KEY:?SSH_PRIVATE_KEY is required}"
: "${DEPLOY_HOST:?DEPLOY_HOST is required}"
: "${DEPLOY_USER:?DEPLOY_USER is required}"
: "${DEPLOY_PORT:?DEPLOY_PORT is required}"
: "${DEPLOY_PATH:?DEPLOY_PATH is required}"

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
KEY="$(mktemp)"
SSH_CFG=""
trap 'rm -f "$KEY" ${SSH_CFG:+"$SSH_CFG"}' EXIT
printf '%s\n' "$SSH_PRIVATE_KEY" > "$KEY"
chmod 600 "$KEY"

KNOWN="$ROOT/deploy/known_hosts"
# The router forward DEPLOY_HOST:1003 answers "no route to host".
# The same machine is on the LAN. GitHub reaches it through server8.
# An ssh config file keeps the jump port and the host key check unambiguous.
if [[ "$DEPLOY_HOST" == "185.152.136.209" && "$DEPLOY_PORT" == "1003" ]]; then
  SSH_CFG="$(mktemp)"
  cat > "$SSH_CFG" <<EOF
Host musnote-jump
  HostName 134.17.26.206
  Port 16422
  User ${DEPLOY_USER}
  IdentityFile ${KEY}
  IdentitiesOnly yes
  UserKnownHostsFile ${KNOWN}
  StrictHostKeyChecking yes
  HostKeyAlgorithms ssh-ed25519

Host musnote-target
  HostName 192.168.1.130
  Port 22
  User ${DEPLOY_USER}
  IdentityFile ${KEY}
  IdentitiesOnly yes
  UserKnownHostsFile ${KNOWN}
  StrictHostKeyChecking yes
  HostKeyAlgorithms ssh-ed25519
  ProxyJump musnote-jump
EOF
  SSH_OPTS=(-F "$SSH_CFG")
  SSH_DEST="musnote-target"
else
  SSH_OPTS=(
    -i "$KEY"
    -p "$DEPLOY_PORT"
    -o IdentitiesOnly=yes
    -o UserKnownHostsFile="$KNOWN"
    -o StrictHostKeyChecking=yes
    -o ServerAliveInterval=30
    -o ServerAliveCountMax=120
  )
  SSH_DEST="${DEPLOY_USER}@${DEPLOY_HOST}"
fi

ssh "${SSH_OPTS[@]}" "$SSH_DEST" "mkdir -p '$DEPLOY_PATH'"

rsync -az --delete -e "ssh ${SSH_OPTS[*]}" \
  --exclude __pycache__/ \
  --exclude .venv/ \
  --exclude tests/ \
  "$ROOT/api/" "${SSH_DEST}:${DEPLOY_PATH}/"

# Build can take several minutes (audio libraries). Health is checked after compose returns.
# 8095 is the host port in api/docker-compose.yml.
ssh "${SSH_OPTS[@]}" "$SSH_DEST" \
  "DEPLOY_PATH='$DEPLOY_PATH' bash -s" <<'EOF'
set -euo pipefail
cd "$DEPLOY_PATH"
docker compose up -d --build
deadline=$((SECONDS + 90))
while true; do
  health=$(curl -sf http://127.0.0.1:8095/health || true)
  if [ -n "$health" ]; then
    printf '%s\n' "$health"
    exit 0
  fi
  if (( SECONDS >= deadline )); then
    echo "notes API did not answer /health on port 8095 within 90s" >&2
    docker compose ps || true
    docker compose logs --tail=80 || true
    exit 1
  fi
  sleep 2
done
EOF
