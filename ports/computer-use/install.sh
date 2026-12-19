#!/bin/bash
# Computer use for AI agents on Ubuntu GNOME (port of malik-na/hypr-computer).
# Installs the GNOME Shell extension, the gnome-computer MCP server and uv (all
# in your home, no sudo), and registers the server with Claude Code and Codex.
# Log out and back in once afterwards: Wayland loads new extension code only at login.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
UUID=computer-use@ubuntu-m5-pro
EXT=$HOME/.local/share/gnome-shell/extensions/$UUID
DIR=$HOME/.local/share/gnome-computer
SERVER=$DIR/server.py
UV=$HOME/.local/bin/uv
export PATH="$HOME/.local/bin:$PATH"
export DBUS_SESSION_BUS_ADDRESS=${DBUS_SESSION_BUS_ADDRESS:-unix:path=/run/user/$(id -u)/bus}

echo "==> GNOME Shell extension $UUID"
rm -rf "$EXT"; mkdir -p "$(dirname "$EXT")"; cp -r "$HERE/$UUID" "$EXT"
cur=$(gsettings get org.gnome.shell enabled-extensions)
case "$cur" in *"$UUID"*) ;; "@as []") gsettings set org.gnome.shell enabled-extensions "['$UUID']" ;;
  *) gsettings set org.gnome.shell enabled-extensions "${cur%]}, '$UUID']" ;; esac

echo "==> MCP server in $DIR"
mkdir -p "$DIR"; cp "$HERE/server.py" "$HERE/LICENSE" "$DIR/"

if [ ! -x "$UV" ]; then
  echo "==> uv (standalone, into ~/.local/bin)"
  curl -LsSf https://astral.sh/uv/install.sh | env UV_NO_MODIFY_PATH=1 sh
fi
echo "==> Python dependencies (mcp, jeepney, pillow; cached by uv)"
"$UV" sync --quiet --script "$SERVER"

CMD=("$UV" run --quiet --script "$SERVER")
if command -v claude >/dev/null; then
  echo "==> Claude Code"
  if claude mcp get gnome-computer >/dev/null 2>&1; then echo "    already registered"
  else claude mcp add --transport stdio --scope user gnome-computer -- "${CMD[@]}"; fi
fi
CODEX=${CODEX_HOME:-$HOME/.codex}/config.toml
if [ -d "$(dirname "$CODEX")" ]; then
  echo "==> Codex"
  if grep -q '^\[mcp_servers.gnome-computer\]' "$CODEX" 2>/dev/null; then echo "    already registered"
  else
    [ -f "$CODEX" ] && cp "$CODEX" "$CODEX.bak-gnome-computer"
    printf '\n[mcp_servers.gnome-computer]\ncommand = "%s"\nargs = ["run", "--quiet", "--script", "%s"]\n' \
      "$UV" "$SERVER" >> "$CODEX"
    echo "    added to $CODEX"
  fi
fi
echo "Done. Log out and back in once, then check: $UV run --quiet --script $SERVER --check"
