#!/bin/bash
# Install the Tailscale top-bar panel (Omarchy's widget) on Ubuntu GNOME.
# Needs: tailscale installed and logged in, and `sudo tailscale set --operator=$USER`.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
UUID=tailscale@ubuntu-m5-pro
EXT=$HOME/.local/share/gnome-shell/extensions/$UUID
rm -rf "$EXT"; cp -r "$HERE/$UUID" "$EXT"
export DBUS_SESSION_BUS_ADDRESS=${DBUS_SESSION_BUS_ADDRESS:-unix:path=/run/user/$(id -u)/bus}
cur=$(gsettings get org.gnome.shell enabled-extensions)
case "$cur" in *"$UUID"*) ;; "@as []") gsettings set org.gnome.shell enabled-extensions "['$UUID']" ;;
  *) gsettings set org.gnome.shell enabled-extensions "${cur%]}, '$UUID']" ;; esac
echo "installed; log out and back in once to load it (Wayland)"
