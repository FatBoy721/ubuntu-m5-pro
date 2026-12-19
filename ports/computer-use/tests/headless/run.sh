#!/bin/bash
# End-to-end test in a headless GNOME Shell (own D-Bus session, own XDG dirs;
# never touches the logged-in desktop). Loads the extension, then client.py
# drives it over D-Bus and through the MCP server, against a test entry, a red
# target box and a zenity window. Needs gnome-shell, zenity and ~/.local/bin/uv.
#   tests/headless/run.sh                 1280x800 monitor, scale 1
#   tests/headless/run.sh 3024x1964 2     the MacBook panel at scale 2 (HiDPI)
MON=${1:-1280x800} SCALE=${2:-1}
HERE=$(cd "$(dirname "$0")" && pwd); PORT=$(cd "$HERE/../.." && pwd)
D=${TMPDIR:-/tmp}/computer-use-test-$SCALE
rm -rf "$D"; mkdir -p "$D/cfg" "$D/data/gnome-shell/extensions" "$D/state" "$D/cache"
cp -r "$PORT/computer-use@ubuntu-m5-pro" "$D/data/gnome-shell/extensions/"
export XDG_CONFIG_HOME=$D/cfg XDG_DATA_HOME=$D/data XDG_STATE_HOME=$D/state XDG_CACHE_HOME=$D/cache
export CUTEST_DIR=$D CU_SCALE=$SCALE CU_MONITOR=$MON CU_SERVER_DIR=$PORT CU_FIXTURE=$HERE/fixture.js CU_CLIENT=$HERE/client.py
export UV_CACHE_DIR=$HOME/.cache/uv
unset DBUS_SESSION_BUS_ADDRESS WAYLAND_DISPLAY DISPLAY
setsid dbus-run-session -- bash -c '
  gsettings set org.gnome.shell enabled-extensions "[\"computer-use@ubuntu-m5-pro\"]"
  gsettings set org.gnome.shell disable-extension-version-validation true
  gnome-shell --headless --virtual-monitor "$CU_MONITOR" --wayland-display wayland-cutest --no-x11 \
    --automation-script="$CU_FIXTURE" > "$CUTEST_DIR/shell.log" 2>&1 &
  for i in $(seq 1 60); do [ -f "$CUTEST_DIR/ready" ] && break; sleep 1; done
  [ -f "$CUTEST_DIR/ready" ] || { echo "shell not ready"; exit 1; }
  timeout 200 "$HOME/.local/bin/uv" run --quiet --script "$CU_CLIENT"
  sleep 2
' > "$D/client.log" 2>&1 &
SID=$!
for i in $(seq 1 280); do kill -0 $SID 2>/dev/null || break; sleep 1; done
kill -TERM -- -$SID 2>/dev/null; sleep 1; kill -KILL -- -$SID 2>/dev/null
grep -E "^(PASS|FAIL|RESULT|stage|monitor)" "$D/client.log"
grep -E "JS ERROR|computer-use.*(Error|error)" "$D/shell.log" | head -20
grep -q "RESULT [0-9]* passed, 0 failed" "$D/client.log"
