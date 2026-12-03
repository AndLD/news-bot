#!/bin/sh
# Deploys a version on the VM: fetches the sources, builds the image and restarts the container (guide: docs/operations/deployment.md).
# Usage: deploy/update.sh [--runtime podman|docker] [tag]   (no tag: the tip of the branch main)
# The runtime: --runtime, else the variable NEWS_BOT_RUNTIME, else the one deploy/prepare-vm.sh recorded in ~/.config/news-bot/runtime, else podman.
set -eu
runtime="${NEWS_BOT_RUNTIME:-$(cat "$HOME/.config/news-bot/runtime" 2>/dev/null || echo podman)}"
if [ "${1:-}" = --runtime ]; then
  runtime="${2:?usage: deploy/update.sh [--runtime podman|docker] [tag]}"
  shift 2
fi
case "$runtime" in
  podman | docker) ;;
  *) echo "unknown runtime '$runtime': podman or docker" >&2 && exit 2 ;;
esac
cd "$(dirname "$0")/.."
git fetch --tags origin
git checkout "${1:-main}"
[ -n "${1:-}" ] || git pull --ff-only origin main
if [ "$runtime" = podman ]; then
  # The unit of the version deployed (deploy/news-bot.container), then the image it names, then the service restarted on the new image
  mkdir -p "$HOME/.config/containers/systemd"
  cp deploy/news-bot.container "$HOME/.config/containers/systemd/"
  systemctl --user daemon-reload
  podman build -t news-bot:local .
  systemctl --user restart news-bot
  podman image prune -f
  podman ps --all --filter name=news-bot
else
  docker compose -f deploy/compose.yaml up -d --build
  docker image prune -f
  docker compose -f deploy/compose.yaml ps
fi
