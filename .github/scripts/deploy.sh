#!/usr/bin/env bash
# Runs on the server. deploy.yml sends it over SSH on every push to main.
# Usage: deploy.sh <bot folder> <pm2 id or name>
set -euo pipefail

# Prints the pid of the pm2 app, or 0 if it isn't running.
# ("pm2 pid" can't be used because it accepts names but not ids.)
app_pid() {
  pm2 jlist | node -e '
    const line = require("fs").readFileSync(0, "utf8").split("\n").find((l) => l.startsWith("[{"));
    const app = JSON.parse(line || "[]").find((a) => [String(a.pm_id), a.name].includes(process.argv[1]));
    console.log(app && app.pm2_env.status === "online" ? app.pid : 0);
  ' "$1"
}

main() {
  local bot_dir=$1 app=$2 pid

  # SSH commands skip the login setup, so node and pm2 may not be on PATH yet.
  if ! command -v pm2 >/dev/null; then
    export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
    # nvm.sh is not written for "set -eu".
    set +eu
    # shellcheck disable=SC1091
    [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"
    set -eu
  fi
  if ! command -v pm2 >/dev/null; then
    echo "pm2 was not found. Run 'which pm2' on the server and add its folder to PATH in deploy.sh." >&2
    exit 1
  fi

  cd "$bot_dir"
  if [ "$(git branch --show-current)" != main ]; then
    echo "$bot_dir is not on the main branch, so nothing was changed." >&2
    exit 1
  fi

  git pull --ff-only origin main
  # --no-save keeps package-lock.json unchanged, so the next pull stays clean.
  npm install --no-save --no-audit --no-fund
  # Hide the output: it includes the server's hostname, and Actions logs are public.
  pm2 restart "$app" >/dev/null

  # A bot that crashes on startup gets a new pid from pm2, or stops.
  pid=$(app_pid "$app")
  sleep 10
  if [ "$pid" = 0 ] || [ "$(app_pid "$app")" != "$pid" ]; then
    echo "The bot did not stay running after the restart. Check 'pm2 logs $app' on the server." >&2
    exit 1
  fi
  echo "Deployed $(git log -1 --format='%h %s')"
}

# Keep npm and git from reading the rest of this script from stdin.
main "$@" </dev/null
