#!/bin/bash
# Omarchy look on Ubuntu GNOME: wallpaper, dark + blue accent, Blur my Shell,
# glassy Ptyxis terminal with the Omarchy Aether palette.
# Usage: apply-look.sh /path/to/wallpaper.jpg   (run as your user, in or over SSH)
set -euo pipefail
WALL=${1:?wallpaper path}
HERE=$(cd "$(dirname "$0")" && pwd)
export DBUS_SESSION_BUS_ADDRESS=${DBUS_SESSION_BUS_ADDRESS:-unix:path=/run/user/$(id -u)/bus}

# 1. Wallpaper, lock screen, dark mode, accent
mkdir -p ~/.local/share/backgrounds
cp "$WALL" ~/.local/share/backgrounds/
W="file://$HOME/.local/share/backgrounds/$(basename "$WALL")"
for k in picture-uri picture-uri-dark; do gsettings set org.gnome.desktop.background $k "$W"; done
gsettings set org.gnome.desktop.background picture-options zoom
gsettings set org.gnome.desktop.screensaver picture-uri "$W"
gsettings set org.gnome.desktop.interface color-scheme prefer-dark
gsettings set org.gnome.desktop.interface accent-color blue

# 2. Blur my Shell (extensions.gnome.org build for this GNOME version)
UUID=blur-my-shell@aunetx
EXT=~/.local/share/gnome-shell/extensions/$UUID
if [ ! -d "$EXT" ]; then
  V=$(gnome-shell --version | grep -oE '[0-9]+' | head -1)
  URL=$(curl -fsS "https://extensions.gnome.org/extension-info/?uuid=$UUID&shell_version=$V" \
        | python3 -c 'import sys,json;print(json.load(sys.stdin)["download_url"])')
  curl -fsSLo /tmp/bms.zip "https://extensions.gnome.org$URL"
  gnome-extensions install --force /tmp/bms.zip
fi
cur=$(gsettings get org.gnome.shell enabled-extensions)
case "$cur" in *"$UUID"*) ;; "@as []") gsettings set org.gnome.shell enabled-extensions "['$UUID']";;
  *) gsettings set org.gnome.shell enabled-extensions "${cur%]}, '$UUID']";; esac
B="gsettings --schemadir $EXT/schemas set org.gnome.shell.extensions.blur-my-shell.applications"
$B blur true
$B whitelist "['org.gnome.Ptyxis']"
$B opacity 255          # keep text solid; Ptyxis' own opacity makes the background clear
$B dynamic-opacity false

# 3. Ptyxis: Omarchy Aether palette, glassy background (foot alpha 0.35 on Omarchy)
mkdir -p ~/.local/share/org.gnome.Ptyxis/palettes
cp "$HERE/omarchy-aether.palette" ~/.local/share/org.gnome.Ptyxis/palettes/
P=$(gsettings get org.gnome.Ptyxis default-profile-uuid | tr -d "'")
if [ -z "$P" ]; then
  P=$(cat /proc/sys/kernel/random/uuid | tr -d -)
  gsettings set org.gnome.Ptyxis profile-uuids "['$P']"
  gsettings set org.gnome.Ptyxis default-profile-uuid "$P"
fi
S="org.gnome.Ptyxis.Profile:/org/gnome/Ptyxis/Profiles/$P/"
gsettings set "$S" label "Omarchy"
gsettings set "$S" palette "omarchy-aether"
gsettings set "$S" opacity 0.35
echo "done; log out and back in once to load Blur my Shell"
