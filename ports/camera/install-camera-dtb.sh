#!/bin/bash
# Sharper camera on the J714s (14-inch MacBook Pro, M5 Pro): full sensor resolution, cleaned up by the
# Neural Engine inside the camera pipeline, as macOS does. Adds two things to the installed device tree:
#   apple,ane                  links the camera to the Neural Engine (upstream linux 7751c92f9149)
#   apple,mlvnr-sensor-config  <8 7>: full-resolution mode while that link is up (upstream linux#7028);
#                              without it the driver keeps the binned mode
# Then update-aura stages the new boot file: one guarded trial boot, kept only if Ubuntu starts.
# Usage: sudo ./install-camera-dtb.sh [--check]     --check builds and shows the change, installs nothing
# Run it again after a kernel update, and after ports/hdmi/install-hdmi-dtb.sh.
# Undo: sudo ./install-camera-dtb.sh --undo
set -euo pipefail
K=$(uname -r); I=/usr/lib/modules/$K/dtb/apple/t6050-j714s.dtb
B=/var/backups/camera-dtb; O=$B/t6050-j714s.dtb.$K.orig
grep -qz '^apple,j714s$' /proc/device-tree/compatible || { echo "not a J714s"; exit 1; }
if [ "${1:-}" = --undo ]; then
  [ "$(id -u)" = 0 ] || { echo "run with sudo"; exit 1; }
  [ -f "$O" ] || { echo "no backup for $K"; exit 1; }
  [ "$(sha256sum < "$I")" = "$(cat "$O.installed")" ] || { echo "$I changed since; not undoing"; exit 1; }
  install -m644 "$O" "$I.new"; mv "$I.new" "$I"; update-aura; echo "Undone. Restart."; exit 0
fi
[ -s /lib/firmware/vendor/apple/ispane-j714s.afpp ] || { echo "the camera's Neural Engine file is missing"; exit 1; }
W=$(mktemp -d); trap 'rm -rf "$W"' EXIT
# fdtput cannot reach these nodes (it takes "/soc" for the first "soc@..." node), so edit the text form.
dtc -q -I dtb -O dts "$I" -o "$W/a.dts"
dtc -q -I dts -O dtb "$W/a.dts" -o "$W/same.dtb"
cmp "$I" "$W/same.dtb" || { echo "this device tree does not survive a round trip"; exit 1; }
python3 - "$W/a.dts" "$W/new.dts" <<'P'
import re, sys
s = open(sys.argv[1]).read()
def body(compat):
    m = re.findall(r'\n(\t+)([\w-]+@[0-9a-f]+) \{\n\t+compatible = "%s"' % compat, s)
    if len(m) != 1: sys.exit(f"{compat}: {len(m)} nodes")
    ind, name = m[0]
    a = s.index(f"\n{ind}{name} {{\n") + len(f"\n{ind}{name} {{\n")
    return a, s.index(f"\n{ind}}};", a), ind + "\t"
isp, ane = body("apple,t6050-isp"), body("apple,t6050-ane")
add = []
if not re.search(r"\tapple,ane = ", s[isp[0]:isp[1]]):
    m = re.search(r"\tphandle = <0x([0-9a-f]+)>;", s[ane[0]:ane[1]])
    h = int(m[1], 16) if m else max(int(x, 16) for x in re.findall(r"\tphandle = <0x([0-9a-f]+)>;", s)) + 1
    if not m: add.append((ane[0], f"{ane[2]}phandle = <{h:#x}>;\n"))
    add.append((isp[0], f"{isp[2]}apple,ane = <{h:#x}>;\n"))
if not re.search(r"\tapple,mlvnr-sensor-config = ", s[isp[0]:isp[1]]):
    add.append((isp[0], f"{isp[2]}apple,mlvnr-sensor-config = <8 7>;\n"))
for pos, text in sorted(add, key=lambda x: -x[0]): s = s[:pos] + text + s[pos:]
open(sys.argv[2], "w").write(s)
P
dtc -q -I dts -O dtb "$W/new.dts" -o "$W/new.dtb"
if cmp -s "$I" "$W/new.dtb"; then echo "already set up"; exit 0; fi
diff <(dtc -q -s -I dtb -O dts "$I") <(dtc -q -s -I dtb -O dts "$W/new.dtb") || true
[ "${1:-}" != --check ] || exit 0
[ "$(id -u)" = 0 ] || { echo "run with sudo"; exit 1; }
mkdir -p $B; cp -a "$I" "$O"; sha256sum < "$W/new.dtb" > "$O.installed"
install -m644 "$W/new.dtb" "$I.new"; mv "$I.new" "$I"
update-aura
echo "Restart into Ubuntu and log in; the new boot file is kept only after that boot succeeds."
