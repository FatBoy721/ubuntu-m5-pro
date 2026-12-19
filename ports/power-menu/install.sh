#!/bin/bash
# Power button -> Omarchy-style power menu on GNOME.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
UUID=power-menu@ubuntu-m5-pro
export DBUS_SESSION_BUS_ADDRESS=${DBUS_SESSION_BUS_ADDRESS:-unix:path=/run/user/$(id -u)/bus}
mkdir -p ~/.local/bin ~/.local/share/gnome-shell/extensions
install -m755 "$HERE/power-menu" ~/.local/bin/power-menu
rm -rf ~/.local/share/gnome-shell/extensions/$UUID
cp -r "$HERE/$UUID" ~/.local/share/gnome-shell/extensions/
cur=$(gsettings get org.gnome.shell enabled-extensions)
case "$cur" in *"$UUID"*) ;; "@as []") gsettings set org.gnome.shell enabled-extensions "['$UUID']" ;;
  *) gsettings set org.gnome.shell enabled-extensions "${cur%]}, '$UUID']" ;; esac
# GNOME's own power-key handling off; the key becomes a custom shortcut.
MK=org.gnome.settings-daemon.plugins.media-keys
gsettings set org.gnome.settings-daemon.plugins.power power-button-action nothing
gsettings set $MK power-static "['']"
P=/org/gnome/settings-daemon/plugins/media-keys/custom-keybindings/power-menu/
list=$(gsettings get $MK custom-keybindings)
case "$list" in *"$P"*) ;; "@as []") gsettings set $MK custom-keybindings "['$P']" ;;
  *) gsettings set $MK custom-keybindings "${list%]}, '$P']" ;; esac
S="$MK.custom-keybinding:$P"
gsettings set "$S" name 'Power menu'
gsettings set "$S" command "$HOME/.local/bin/power-menu"
gsettings set "$S" binding 'XF86PowerOff'
echo "installed; log out and back in once to load the menu"
