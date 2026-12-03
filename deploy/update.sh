#!/bin/sh
# Deploys a version on the VM: fetches the sources, builds the image and restarts the container (guide: docs/operations/deployment.md).
# Usage: deploy/update.sh [tag]   (no tag: the tip of the branch main)
set -eu
cd "$(dirname "$0")/.."
git fetch --tags origin
git checkout "${1:-main}"
[ -n "${1:-}" ] || git pull --ff-only origin main
docker compose -f deploy/compose.yaml up -d --build
docker image prune -f
docker compose -f deploy/compose.yaml ps
