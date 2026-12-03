#!/bin/sh
# The forced command of the GitHub key on the VM (guide: docs/operations/deployment.md, section 9): whatever a client asks, sshd runs this
# script, which reads the command asked from SSH_ORIGINAL_COMMAND and admits only two, so a leaked key runs nothing else:
#   hold.sh stop|start|status   the workflow Hosted process: deploy/hold.sh of the clone
#   update.sh [commit]          the workflow Deploy: deploy/update.sh --pull of the clone, which reads the registry token and the environment
#                               file on standard input; the commit is a full SHA-1 (40 hex digits), and none means the tip of main
# In ~/.ssh/authorized_keys: restrict,command="/home/ubuntu/news-bot/deploy/ssh-gate.sh" ssh-ed25519 AAAA… news-bot-github
set -eu
clone="${NEWS_BOT_CLONE:-$HOME/news-bot}"

refuse() {
  echo "refused: this key runs only 'hold.sh stop|start|status' and 'update.sh [commit]'" >&2
  exit 1
}

# The words of the command, split on blanks and never expanded as file names
set -f
# shellcheck disable=SC2086
set -- ${SSH_ORIGINAL_COMMAND:-}
case "${1:-}" in
  hold.sh)
    [ $# -eq 2 ] || refuse
    case "$2" in
      stop | start | status) exec sh "$clone/deploy/hold.sh" "$2" ;;
    esac
    ;;
  update.sh)
    [ $# -le 2 ] || refuse
    if [ $# -eq 2 ]; then
      case "$2" in
        *[!0-9a-f]*) refuse ;;
      esac
      [ "${#2}" -eq 40 ] || refuse
    fi
    shift
    exec sh "$clone/deploy/update.sh" --pull "$@"
    ;;
esac
refuse
