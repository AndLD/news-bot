#!/bin/sh
# The steps of deploy/prepare-vm.sh that run on the VM as its user, read from standard input over SSH (guide: docs/operations/deployment.md, sections 2 and 3).
# Variables: RUNTIME (podman, the default, or docker), REPO (the repository to clone), SWAP_FILE (default /swapfile) and SWAP_SIZE (default 2G).
# Everything is in functions and runs from the last line, so the shell has read the whole script before a command could read its standard input.
set -eu

# A swap file when the VM has none, so that building the image on the 1 GB micro VM does not run out of memory
add_swap() {
  swap="${SWAP_FILE:-/swapfile}"
  [ -z "$(swapon --show=NAME --noheadings)" ] || return 0
  if [ ! -f "$swap" ]; then
    sudo fallocate -l "${SWAP_SIZE:-2G}" "$swap"
    sudo chmod 600 "$swap"
    sudo mkswap "$swap"
  fi
  sudo swapon "$swap"
  grep -qs "^$swap " /etc/fstab || echo "$swap none swap sw 0 0" | sudo tee -a /etc/fstab >/dev/null
}

# Rootless Podman from Ubuntu's packages; lingering starts the user's services at boot without a login
install_podman() {
  sudo apt-get -y -qq install podman uidmap slirp4netns dbus-user-session
  sudo loginctl enable-linger "$USER"
}

# Docker Engine and the Compose plugin from Docker's repository; Docker starts at boot, and with it the container
install_docker() {
  if ! dpkg -s docker-ce >/dev/null 2>&1; then
    sudo install -m 0755 -d /etc/apt/keyrings
    sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
    echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" |
      sudo tee /etc/apt/sources.list.d/docker.list >/dev/null
    sudo apt-get update -qq
    sudo apt-get -y -qq install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  fi
  sudo systemctl enable --now docker
  sudo usermod -aG docker "$USER"
}

# The Quadlet unit of the clone becomes the user service news-bot.service; deploy/update.sh installs it again with each version
install_podman_unit() {
  unit="$HOME/news-bot/deploy/news-bot.container"
  if [ ! -f "$unit" ]; then
    echo "the clone has no deploy/news-bot.container: deploy/update.sh installs it with the first version that has it"
    return 0
  fi
  mkdir -p "$HOME/.config/containers/systemd"
  cp "$unit" "$HOME/.config/containers/systemd/"
  systemctl --user daemon-reload
}

main() {
  runtime="${RUNTIME:-podman}"
  case "$runtime" in
    podman | docker) ;;
    *) echo "unknown runtime '$runtime': podman or docker" >&2 && return 2 ;;
  esac
  sudo apt-get update -qq
  sudo DEBIAN_FRONTEND=noninteractive apt-get -y -qq upgrade
  sudo apt-get -y -qq install ca-certificates curl git
  add_swap
  "install_$runtime"
  sudo mkdir -p /opt/news-bot/config
  sudo chown -R "$USER": /opt/news-bot
  [ -d "$HOME/news-bot/.git" ] || git clone "$REPO" "$HOME/news-bot"
  for file in "$HOME"/news-bot/packages/bot/config/*.json; do
    [ -f "$file" ] || continue
    [ -e "/opt/news-bot/config/$(basename "$file")" ] || cp "$file" /opt/news-bot/config/
  done
  # deploy/update.sh reads the runtime from here
  mkdir -p "$HOME/.config/news-bot"
  echo "$runtime" >"$HOME/.config/news-bot/runtime"
  if [ "$runtime" = podman ]; then
    install_podman_unit
    [ "$(podman info --format '{{.Host.Security.Rootless}}')" = true ]
    echo "prepared: rootless Podman works, sources in ~/news-bot, config in /opt/news-bot/config"
  else
    sudo docker run --rm hello-world >/dev/null
    echo "prepared: Docker works, sources in ~/news-bot, config in /opt/news-bot/config"
  fi
}

main </dev/null
