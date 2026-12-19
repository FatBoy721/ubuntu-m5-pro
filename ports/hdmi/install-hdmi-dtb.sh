#!/bin/bash
# HDMI port on the J714s (14-inch MacBook Pro, M5 Pro) with Aurora Ubuntu.
# Rebuilds the installed kernel's own J714s device tree, adds the HDMI port, installs it and lets
# update-aura stage it (one guarded trial boot, kept only if Ubuntu starts).
# Usage: sudo ./install-hdmi-dtb.sh <aurora-silicon/linux commit of the running kernel>
#   The commit is "kernel-aurora" in ubuntu-aurora's sources.json for that kernel package.
# Run it again after every kernel update. Undo: copy the .orig file back, then run update-aura.
set -euo pipefail
PIN=${1:?aurora-silicon/linux commit the running kernel was built from}
HERE=$(cd "$(dirname "$0")" && pwd); K=$(uname -r); D=arch/arm64/boot/dts/apple
I=/usr/lib/modules/$K/dtb/apple/t6050-j714s.dtb; B=/var/backups/hdmi-dtb; O=$B/t6050-j714s.dtb.$K.orig
grep -qz '^apple,j714s$' /proc/device-tree/compatible || { echo "not a J714s"; exit 1; }
[ "$(id -u)" = 0 ] || { echo "run with sudo"; exit 1; }
W=$(mktemp -d); trap 'rm -rf "$W"' EXIT
curl -fsSL "https://codeload.github.com/aurora-silicon/linux/tar.gz/$PIN" -o "$W/src.tgz"
mkdir "$W/src"; tar -xzf "$W/src.tgz" -C "$W/src" --strip-components=1 "linux-$PIN/$D" "linux-$PIN/include/dt-bindings" \
  "linux-$PIN/include/uapi/linux/input-event-codes.h" "linux-$PIN/scripts/dtc/include-prefixes"
build() { (cd "$W/src" && cpp -nostdinc -undef -D__DTS__ -x assembler-with-cpp -I$D -Iscripts/dtc/include-prefixes \
  -Iinclude $D/t6050-j714s.dts | dtc -q -I dts -O dtb -o "$1" -); }
build "$W/stock.dtb"
ref=$I; [ ! -f "$O" ] || ref=$O
# The rebuild must match the packaged file exactly, or the commit is wrong for this kernel.
cmp "$ref" "$W/stock.dtb" || { echo "rebuilt tree differs from $ref: wrong commit for $K?"; exit 1; }
(cd "$W/src" && patch -p1 < "$HERE/0001-t6050-j714s-describe-the-hdmi-port.patch")
build "$W/hdmi.dtb"
mkdir -p $B; [ -f "$O" ] || cp -a "$I" "$O"
install -m644 "$W/hdmi.dtb" "$I.new"; mv "$I.new" "$I"
update-aura
echo "Restart into Ubuntu and log in; the new boot file is kept only after that boot succeeds."
