#!/bin/bash
# J714s camera colour: the driver loads the J616s (M4 Pro) tuning apple/isp_2224_01XX.dat for
# the IMX958 sensor, which gives a red tint here. The J815-module tuning isp_2226_02XX.dat
# (extracted by the Aurora installer into /lib/firmware/vendor) measured closer to neutral
# (V 135 -> 131, U 124 -> 127; 128 = neutral) and looked better in the owner test.
# Override it under /lib/firmware/updates, which the kernel searches first.
# Undo: sudo rm /lib/firmware/updates/apple/isp_2224_01XX.dat, then reboot.
set -euo pipefail
src=/lib/firmware/vendor/apple/isp_2226_02XX.dat
[ -f "$src" ] || { echo "missing $src (run the Aurora firmware update first)"; exit 1; }
sudo install -D -m644 "$src" /lib/firmware/updates/apple/isp_2224_01XX.dat
echo "installed; reboot (or reload apple_isp with the camera closed) to use it"
