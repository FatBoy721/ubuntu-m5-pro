#!/bin/bash
# WPA2-Enterprise (username and password) Wi-Fi on the M5 Pro, for the running kernel.
#   sudo ./install.sh DRIVER.ko   install the built driver next to Ubuntu's own
#   sudo ./install.sh --undo      go back to Ubuntu's driver (restart afterwards)
set -euo pipefail
K=$(uname -r); M=/lib/modules/$K/updates/apple_centauri_t6050.ko
[ "$(id -u)" = 0 ] || { echo "run with sudo"; exit 1; }
# The first version also replaced wpa_supplicant; that is no longer needed.
rm -f /etc/systemd/system/wpa_supplicant.service.d/school-wifi.conf /usr/local/sbin/wpa_supplicant-8021x
systemctl daemon-reload
if [ "${1:-}" = --undo ]; then rm -f "$M"; depmod "$K"; echo "Undone. Restart to use it."; exit; fi
[ $# = 1 ] || { sed -n 2,4p "$0"; exit 1; }
[ "$(modinfo -F vermagic "$1" | cut -d' ' -f1)" = "$K" ] || { echo "driver is not built for $K"; exit 1; }
install -D -m644 "$1" "$M"; depmod "$K"
[ "$(modinfo -n apple_centauri_t6050)" = "$M" ] || { echo "the old driver would still load"; exit 1; }
echo "Installed. Restart to use it."
