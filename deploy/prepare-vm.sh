#!/bin/sh
# Prepares a fresh Ubuntu VM over SSH: Docker, the sources, /opt/news-bot and its config folder (guide: docs/operations/deployment.md, sections 2 and 3).
# It is idempotent and writes no environment file (the deployment writes it). Usage: deploy/prepare-vm.sh <public ip> [ssh private key, default ~/.ssh/news-bot-vm] [repository url]
set -eu
ip="${1:?usage: deploy/prepare-vm.sh <public ip> [ssh private key] [repository url]}"
key="${2:-$HOME/.ssh/news-bot-vm}"
repo="${3:-https://github.com/AndLD/news-bot.git}"
ssh -i "$key" -o StrictHostKeyChecking=accept-new "ubuntu@$ip" "REPO='$repo' sh -s" <<'REMOTE'
set -eu
sudo apt-get update -qq
sudo DEBIAN_FRONTEND=noninteractive apt-get -y -qq upgrade
if ! command -v docker >/dev/null 2>&1; then
  sudo apt-get -y -qq install ca-certificates curl git
  sudo install -m 0755 -d /etc/apt/keyrings
  sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" |
    sudo tee /etc/apt/sources.list.d/docker.list >/dev/null
  sudo apt-get update -qq
  sudo apt-get -y -qq install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
sudo systemctl enable --now docker
sudo usermod -aG docker "$USER"
sudo mkdir -p /opt/news-bot/config
sudo chown -R "$USER": /opt/news-bot
[ -d "$HOME/news-bot/.git" ] || git clone "$REPO" "$HOME/news-bot"
for file in "$HOME"/news-bot/packages/bot/config/*.json; do
  [ -e "/opt/news-bot/config/$(basename "$file")" ] || cp "$file" /opt/news-bot/config/
done
sudo docker run --rm hello-world >/dev/null && echo "prepared: Docker works, sources in ~/news-bot, config in /opt/news-bot/config"
REMOTE
