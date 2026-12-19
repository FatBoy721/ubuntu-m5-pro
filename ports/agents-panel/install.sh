#!/bin/bash
# Install the My Agents panel on Ubuntu GNOME.
# Usage: install.sh <omarchy-root>
#   <omarchy-root> holds Omarchy's bin/omarchy-agent-* and shell/plugins/agents/
#   (from an Omarchy install's /usr/share/omarchy + /usr/bin, or the omarchy repo).
set -euo pipefail
SRC=${1:?omarchy root with bin/ and shell/plugins/agents/}
HERE=$(cd "$(dirname "$0")" && pwd)
R=$HOME/.local/share/omarchy-agents
UUID=my-agents@ubuntu-m5-pro
EXT=$HOME/.local/share/gnome-shell/extensions/$UUID

mkdir -p "$R/bin" "$R/shell/plugins" "$HOME/.local/bin"
cp -L "$SRC"/bin/omarchy-agent* "$R/bin/"
rm -f "$R"/bin/*.desktop; chmod +x "$R"/bin/*
rm -rf "$R/shell/plugins/agents"; cp -rL "$SRC/shell/plugins/agents" "$R/shell/plugins/"
install -m755 "$HERE/agents-usage-update" "$HOME/.local/bin/agents-usage-update"
install -m755 "$HERE/agents-account-use" "$HOME/.local/bin/agents-account-use"
install -m755 "$HERE/omarchy-i18n" "$HERE/omarchy-notification-send" "$R/bin/"
install -m644 "$HERE/agents-env.sh" "$HOME/.config/omarchy-agents-env.sh"
for f in "$HOME/.profile" "$HOME/.bashrc"; do
  grep -q omarchy-agents-env "$f" 2>/dev/null ||
    printf '\n[ -f "$HOME/.config/omarchy-agents-env.sh" ] && . "$HOME/.config/omarchy-agents-env.sh"\n' >> "$f"
done

rm -rf "$EXT"; cp -r "$HERE/$UUID" "$EXT"
for f in "$R"/shell/plugins/agents/assets/*.svg; do
  case $f in *-light.svg) ;; *) cp "$f" "$EXT/assets/" ;; esac   # white marks suit the dark panel
done

export DBUS_SESSION_BUS_ADDRESS=${DBUS_SESSION_BUS_ADDRESS:-unix:path=/run/user/$(id -u)/bus}
cur=$(gsettings get org.gnome.shell enabled-extensions)
case "$cur" in *"$UUID"*) ;; "@as []") gsettings set org.gnome.shell enabled-extensions "['$UUID']" ;;
  *) gsettings set org.gnome.shell enabled-extensions "${cur%]}, '$UUID']" ;; esac
"$HOME/.local/bin/agents-usage-update" || true
echo "installed; log out and back in once to load the panel"
