#!/bin/bash
# Animated text screensaver for GNOME. Run as your own user; --undo removes it (your text stays).
set -euo pipefail
cd "$(dirname "$0")"
B=~/.local/bin/text-screensaver; U=~/.config/systemd/user/text-screensaver.service
D=~/.local/share/applications/text-screensaver.desktop; C=~/.config/text-screensaver
if [ "${1:-}" = --undo ]; then
  systemctl --user disable --now text-screensaver || true
  rm -f "$B" "$U" "$D"; systemctl --user daemon-reload; echo "Removed."; exit
fi
dpkg -s python3-terminaltexteffects gir1.2-vte-3.91 >/dev/null 2>&1 || sudo apt-get install -y python3-terminaltexteffects gir1.2-vte-3.91
install -D -m755 text-screensaver "$B"; install -D -m644 text-screensaver.service "$U"; install -D -m644 text-screensaver.desktop "$D"
[ -e "$C/text.txt" ] || install -D -m644 text.txt "$C/text.txt"
systemctl --user daemon-reload; systemctl --user enable text-screensaver; systemctl --user restart text-screensaver
echo "Installed. It starts after 2.5 minutes without input."
