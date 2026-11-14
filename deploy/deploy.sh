#!/usr/bin/env bash
# Pull the latest code and restart. Run on the droplet from /srv/kernel-knights:
#   ./deploy/deploy.sh
# No npm install or build step: the game has zero dependencies.
set -euo pipefail
cd "$(dirname "$0")/.."

git pull --ff-only
# Restarting drops running matches; players reconnect but lose the match in progress.
sudo systemctl restart kernel-knights
echo "Deployed $(git rev-parse --short HEAD)"
