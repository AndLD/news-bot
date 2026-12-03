#!/bin/sh
# Stops, starts or reports the hosted process on the VM, with a hold that keeps it stopped (guide: docs/operations/deployment.md, section 9).
# Usage on the VM: deploy/hold.sh stop|start|status    From elsewhere: ssh ubuntu@<ip> sh -s -- stop < deploy/hold.sh (as the workflow does)
#   stop    puts the hold (/opt/news-bot/hold) and stops the process: deploy/update.sh and a reboot leave it stopped
#   start   removes the hold and starts the process
#   status  prints the hold and the state of the container (it changes nothing, so it does not wait for the lock below)
# The runtime: the variable NEWS_BOT_RUNTIME, else the one deploy/prepare-vm.sh recorded in ~/.config/news-bot/runtime, else podman.
set -eu
hold="${NEWS_BOT_HOLD:-/opt/news-bot/hold}"
clone="${NEWS_BOT_CLONE:-$HOME/news-bot}"
runtime="${NEWS_BOT_RUNTIME:-$(cat "$HOME/.config/news-bot/runtime" 2>/dev/null || echo podman)}"
action="${1:-}"
case "$runtime" in
  podman | docker) ;;
  *) echo "unknown runtime '$runtime': podman or docker" >&2 && exit 2 ;;
esac
case "$action" in
  stop | start | status) ;;
  *) echo "usage: deploy/hold.sh stop|start|status" >&2 && exit 2 ;;
esac
# One change of the VM at a time: stop and start wait for the lock that deploy/update.sh takes too, and hold it until they end.
# flock -o keeps the lock in flock itself, so no process this script starts (Podman's included) can hold it after the script ends.
lock="$HOME/.config/news-bot/lock"
if [ "$action" != status ] && [ "${NEWS_BOT_LOCKED:-}" != 1 ]; then
  mkdir -p "$(dirname "$lock")"
  flock -n "$lock" true || echo "waiting for $lock: a deployment, a stop or a start runs"
  export NEWS_BOT_LOCKED=1
  exec flock -o "$lock" sh "$0" "$@"
fi
# A command over SSH may lack the variable that finds the user's systemd; lingering keeps that systemd running
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
compose="$clone/deploy/compose.yaml"

print_status() {
  if [ -e "$hold" ]; then
    echo "hold: on since $(cat "$hold"): a deployment and a reboot leave news-bot stopped"
  else
    echo "hold: off"
  fi
  if [ "$runtime" = podman ]; then
    echo "service: $(systemctl --user is-active news-bot || true)"
    podman ps --all --filter name=news-bot
  else
    docker compose -f "$compose" ps --all
  fi
}

if [ "$action" = stop ]; then
  date -u '+%Y-%m-%d %H:%M UTC' > "$hold"
  if [ "$runtime" = podman ]; then
    systemctl --user stop news-bot
  else
    docker compose -f "$compose" stop
  fi
elif [ "$action" = start ]; then
  rm -f "$hold"
  if [ "$runtime" = podman ]; then
    systemctl --user start news-bot
  else
    docker compose -f "$compose" up -d
  fi
fi
print_status
