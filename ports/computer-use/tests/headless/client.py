# /// script
# requires-python = ">=3.11"
# dependencies = ["mcp>=1.10,<2", "jeepney>=0.8", "pillow>=10"]
# ///
"""Drives the computer-use extension inside a headless GNOME Shell: raw D-Bus calls,
then the MCP server over stdio. Expects the fixture (fixture.js) to be running."""
import asyncio
import io
import json
import os
import subprocess
import sys
import time

sys.path.insert(0, os.environ["CU_SERVER_DIR"])
import server  # noqa: E402
from jeepney import DBusAddress, new_method_call  # noqa: E402
from PIL import Image  # noqa: E402

PASS = FAIL = 0


def ok(cond, msg):
    global PASS, FAIL
    PASS += bool(cond)
    FAIL += not cond
    print(f"{'PASS' if cond else 'FAIL'} {msg}", flush=True)


PROBE = DBusAddress("/org/cutest/Probe", bus_name="org.gnome.Shell", interface="org.cutest.Probe")


def probe(method, sig=None, *args):
    r = server.bus().send_and_get_reply(new_method_call(PROBE, method, sig, args), timeout=10)
    return r.body


def state():
    return json.loads(probe("State")[0])


def set_scale(scale):
    dc = DBusAddress("/org/gnome/Mutter/DisplayConfig", bus_name="org.gnome.Mutter.DisplayConfig",
                     interface="org.gnome.Mutter.DisplayConfig")
    serial, monitors, logical, _props = server.bus().send_and_get_reply(
        new_method_call(dc, "GetCurrentState"), timeout=10).body
    (connector, *_), modes, _mprops = monitors[0]
    cur = next(m for m in modes if m[6].get("is-current", ("b", False))[1])
    print(f"monitor {connector} mode {cur[0]} supported scales {list(cur[5])}")
    r = server.bus().send_and_get_reply(new_method_call(
        dc, "ApplyMonitorsConfig", "uua(iiduba(ssa{sv}))a{sv}",
        (serial, 1, [(0, 0, float(scale), 0, True, [(connector, cur[0], {})])], {})), timeout=10)
    print("ApplyMonitorsConfig:", r.header.message_type.name, r.body)
    time.sleep(2)


def raw_tests(expect_stage, expect_device):
    print("--- raw D-Bus")
    s0 = state()
    ok(s0["indicator"] and not s0["indicator"]["visible"], f"indicator hidden before any call {s0['indicator']}")
    w, h = server.call("Geometry")
    ok((w, h) == expect_stage, f"Geometry {w}x{h} == stage {expect_stage} (shell scale {s0['scale']})")
    s1 = state()
    ok(s1["indicator"]["visible"] and s1["indicator"]["mapped"], "indicator shows after a call")

    png = os.path.join(os.environ["CUTEST_DIR"], "raw.png")
    t = time.time()
    dw, dh = server.call("Screenshot", "s", png)
    dt = time.time() - t
    with Image.open(png) as im:
        im.load()
        size, mode = im.size, im.mode
        # the red target box at stage (100..300, 100..200) must be in the image
        k = dw / expect_stage[0]
        px = im.convert("RGB").getpixel((int(200 * k), int(150 * k)))
    ok((dw, dh) == size == expect_device, f"Screenshot PNG {size} {mode} == device {expect_device} ({dt*1000:.0f} ms)")
    ok(px[0] > 150 and px[1] < 90 and px[2] < 90, f"screenshot shows the red target at its place (pixel {px})")

    server.call("Move", "dd", 333.0, 222.0)
    time.sleep(0.2)
    ok(tuple(round(v) for v in server.call("Pointer")) == (333, 222), f"Move -> Pointer {server.call('Pointer')}")
    ok(tuple(state()["pointer"]) == (333, 222), "shell pointer agrees")

    for name, b, clutter_b in [("left", 0, 1), ("middle", 1, 2), ("right", 2, 3)]:
        probe("Reset")
        server.call("Click", "dduu", 200.0, 150.0, b, 1)
        time.sleep(0.3)
        ev = [e for e in state()["events"] if e["t"] in ("press", "release")]
        ok([(e["t"], e["b"], e["x"], e["y"], e["onTarget"]) for e in ev]
           == [("press", clutter_b, 200, 150, True), ("release", clutter_b, 200, 150, True)],
           f"Click {name}: {ev}")

    probe("Reset")
    server.call("Click", "dduu", 150.0, 120.0, 0, 2)
    time.sleep(0.3)
    ev = [e for e in state()["events"] if e["t"] == "press"]
    ok(len(ev) == 2 and ev[1]["time"] - ev[0]["time"] < 400, f"double click: 2 presses within 400 ms {ev}")

    probe("Reset")
    server.call("Scroll", "ddii", 200.0, 150.0, 0, 3)
    server.call("Scroll", "ddii", 200.0, 150.0, 0, -2)
    server.call("Scroll", "ddii", 200.0, 150.0, 1, 0)
    time.sleep(0.3)
    dirs = [e["d"] for e in state()["events"] if e["t"] == "scroll"]
    # Clutter.ScrollDirection: up=0 down=1 left=2 right=3 smooth=4 (smooth twins may follow discrete ones)
    ok([d for d in dirs if d != 4] == [1, 1, 1, 0, 0, 3], f"Scroll down 3, up 2, right 1: {dirs}")

    probe("Reset")
    server.call("Drag", "dddd", 110.0, 110.0, 290.0, 190.0)
    time.sleep(0.3)
    ev = [e for e in state()["events"] if e["t"] in ("press", "release")]
    ok([(e["t"], e["x"], e["y"]) for e in ev] == [("press", 110, 110), ("release", 290, 190)], f"Drag {ev}")

    # typing into the shell entry
    probe("Reset")
    server.call("Click", "dduu", 300.0, 320.0, 0, 1)
    time.sleep(0.3)
    probe("FocusEntry")
    time.sleep(0.2)
    ok(state()["keyFocus"], "test entry has key focus")
    text = "Hello, World! 123 ~`|{}<>?\"'"
    server.call("Type", "s", text)
    time.sleep(0.4)
    got = state()["entry"]
    ok(got == text, f"Type ASCII with shifted chars: {got!r}")
    server.call("Type", "s", " éü→ ok")
    time.sleep(0.4)
    got = state()["entry"]
    ok(got == text + " éü→ ok", f"Type non-ASCII (input-method commit) keeps order: {got!r}")
    server.call("Key", "au", server.parse_combo("ctrl+a"))
    server.call("Type", "s", "X")
    time.sleep(0.3)
    ok(state()["entry"] == "X", f"Key ctrl+a then Type X replaces the text: {state()['entry']!r}")
    server.call("Key", "au", server.parse_combo("backspace"))
    time.sleep(0.2)
    ok(state()["entry"] == "", f"Key backspace: {state()['entry']!r}")

    # off switch
    os.makedirs(os.path.dirname(server.OFF_FILE), exist_ok=True)
    open(server.OFF_FILE, "w").close()
    try:
        server.call("Geometry")
        ok(False, "off file blocks calls")
    except RuntimeError as e:
        ok("computer use is off" in str(e), f"off file blocks calls: {e}")
    try:
        server.call("Move", "dd", 10.0, 10.0)
        ok(False, "off file blocks input")
    except RuntimeError as e:
        ok(tuple(state()["pointer"]) != (10, 10), "off file blocks input (pointer did not move)")
    s = state()["indicator"]
    ok(s["visible"] and s["switchOn"] is False and s["status"] == "Computer use is off",
       f"indicator shows the off state {s}")
    os.unlink(server.OFF_FILE)
    ok(server.call("Geometry") == expect_stage and state()["indicator"]["switchOn"], "back on after removing the file")

    probe("ToggleSwitch")  # the top-bar switch, as the user would flip it
    time.sleep(0.2)
    try:
        server.call("Geometry")
        ok(False, "top-bar switch off blocks calls")
    except RuntimeError as e:
        ok(os.path.exists(server.OFF_FILE) and "off" in str(e), f"top-bar switch off writes the off file: {e}")
    probe("ToggleSwitch")
    time.sleep(0.2)
    ok(not os.path.exists(server.OFF_FILE) and server.call("Geometry") == expect_stage,
       "top-bar switch on removes it")
    time.sleep(9)
    ok(not state()["indicator"]["visible"], "indicator hides 8 s after the last call")


def window_tests():
    print("--- windows (zenity --entry, a GTK4 Wayland client)")
    out = os.path.join(os.environ["CUTEST_DIR"], "zenity.out")
    env = dict(os.environ, WAYLAND_DISPLAY="wayland-cutest", GDK_BACKEND="wayland")
    env.pop("DISPLAY", None)
    z = subprocess.Popen(["zenity", "--entry", "--title=CU test window", "--text=type here"],
                         env=env, stdout=open(out, "w"), stderr=subprocess.DEVNULL)
    wins = []
    for _ in range(40):
        time.sleep(0.5)
        wins = json.loads(server.call("Windows")[0])
        if any("CU test" in w["title"] for w in wins):
            break
    print("windows:", wins)
    w = next((w for w in wins if "CU test" in w["title"]), None)
    ok(w is not None and w["width"] > 0 and w["height"] > 0, f"Windows lists the zenity window {w}")
    if w is None:
        z.kill()
        return z
    ok(server.call("Focus", "u", w["id"])[0].startswith("CU test"), "Focus by id returns its title")
    time.sleep(0.5)
    ok(state()["focusApp"] == w["title"], f"zenity window is focused ({state()['focusApp']})")
    return z


async def mcp_tests(expect_stage, zenity):
    print("--- MCP over stdio")
    from mcp import ClientSession, StdioServerParameters
    from mcp.client.stdio import stdio_client
    params = StdioServerParameters(command=os.path.expanduser("~/.local/bin/uv"),
                                   args=["run", "--quiet", "--script",
                                         os.path.join(os.environ["CU_SERVER_DIR"], "server.py")],
                                   env=dict(os.environ))
    async with stdio_client(params) as (r, w), ClientSession(r, w) as s:
        init = await s.initialize()
        ok(init.serverInfo.name == "gnome-computer", f"initialize: {init.serverInfo.name}")
        tools = sorted(t.name for t in (await s.list_tools()).tools)
        want = sorted(["screenshot", "click", "move", "drag", "scroll", "type_text", "key",
                       "cursor_position", "list_windows", "focus_window"])
        ok(tools == want, f"tools/list: {tools}")

        lay = server.layout_from_stage(*expect_stage)
        t = time.time()
        res = await s.call_tool("screenshot", {})
        dt = time.time() - t
        img = next(c for c in res.content if c.type == "image")
        txt = next(c for c in res.content if c.type == "text").text
        import base64
        jpg = Image.open(io.BytesIO(base64.b64decode(img.data)))
        ok(img.mimeType == "image/jpeg" and jpg.size == lay.shot_size,
           f"screenshot: {img.mimeType} {jpg.size} == {lay.shot_size}; '{txt}' ({dt*1000:.0f} ms)")
        sx, sy = lay.to_shot(200, 150)
        px = jpg.convert("RGB").getpixel((sx, sy))
        ok(px[0] > 150 and px[1] < 90, f"red target at screenshot ({sx},{sy}): {px}")

        probe("Reset")
        res = await s.call_tool("click", {"x": sx, "y": sy})
        time.sleep(0.3)
        ev = [e for e in state()["events"] if e["t"] == "press"]
        ok(not res.isError and len(ev) == 1 and ev[0]["onTarget"] and abs(ev[0]["x"] - 200) <= 1
           and abs(ev[0]["y"] - 150) <= 1, f"click in screenshot pixels lands on stage (200,150): {ev}")
        pos = (await s.call_tool("cursor_position", {})).content[0].text
        ok(pos == str((sx, sy)), f"cursor_position {pos} == {(sx, sy)}")
        res = await s.call_tool("key", {"combo": "hyper+a"})
        ok(res.isError, f"unknown key is an error: {res.content[0].text}")

        lw = (await s.call_tool("list_windows", {})).content[0].text
        print(lw)
        ok("CU test" in lw, "list_windows shows the zenity window")
        res = await s.call_tool("focus_window", {"window": "cu test"})
        ok(not res.isError and "CU test" in res.content[0].text, f"focus_window: {res.content[0].text}")
        time.sleep(0.5)
        # type into the real GTK4 client, then press Enter: zenity prints the text and exits
        await s.call_tool("type_text", {"text": "Hi from MCP, wörld!"})
        await s.call_tool("key", {"combo": "Return"})
        try:
            zenity.wait(timeout=5)
        except subprocess.TimeoutExpired:
            zenity.kill()
        got = open(os.path.join(os.environ["CUTEST_DIR"], "zenity.out")).read().strip()
        ok(got == "Hi from MCP, wörld!", f"typed into a GTK4 app and pressed Return: {got!r}")


def main():
    scale = int(os.environ.get("CU_SCALE", "1"))
    if scale != 1:
        set_scale(scale)
    st = state()
    expect_stage = tuple(round(v) for v in st["stage"])
    w, h = (int(v) for v in os.environ["CU_MONITOR"].split("x"))
    print(f"stage {expect_stage}, monitor {w}x{h}, shell scale {st['scale']}")
    raw_tests(expect_stage, (w, h))
    z = window_tests()
    asyncio.run(mcp_tests(expect_stage, z))
    if z.poll() is None:
        z.kill()
    print("--- self-check")
    r = subprocess.run([os.path.expanduser("~/.local/bin/uv"), "run", "--quiet", "--script",
                        os.path.join(os.environ["CU_SERVER_DIR"], "server.py"), "--check"],
                       capture_output=True, text=True, timeout=120)
    print(r.stdout, r.stderr)
    ok(r.returncode == 0, "server.py --check passes")
    print(f"RESULT {PASS} passed, {FAIL} failed")
    probe("Finish", "s", f"{PASS}/{FAIL}")


if __name__ == "__main__":
    try:
        main()
    finally:
        try:
            probe("Finish", "s", "exit")
        except Exception:  # noqa: BLE001
            pass
