# /// script
# requires-python = ">=3.11"
# dependencies = ["mcp>=1.10,<2", "jeepney>=0.8", "pillow>=10"]
# ///
"""gnome-computer: a computer-use MCP server for GNOME Shell (Wayland).

GNOME port of hypr-computer by malik-na (MIT, https://github.com/malik-na/hypr-computer).
Same tools and schemas; grim, ydotool, wtype and hyprctl are replaced by the GNOME
Shell extension computer-use@ubuntu-m5-pro, reached over the session D-Bus. It takes
the screenshot inside the shell, drives a Clutter virtual pointer and keyboard, and
lists windows through Mutter. No root, no uinput, no ydotoold.

Coordinates: every coordinate a tool takes or returns is a pixel in the latest
screenshot. The shell works in stage (logical) pixels, e.g. 1512x982 on a 3024x1964
panel at scale 2. A screenshot is the stage scaled to fit MAX_EDGE on its long side
(1456x946 there); clicks are mapped back to stage pixels before they are sent.
"""
from __future__ import annotations

import io
import json
import os
import tempfile
from dataclasses import dataclass

MAX_EDGE = int(os.environ.get("GNOME_COMPUTER_MAX_EDGE", "1456"))  # stay under model downscaling
BUTTONS = {"left": 0, "middle": 1, "right": 2}
EXTENSION = "computer-use@ubuntu-m5-pro"
BUS_NAME, OBJ_PATH, IFACE = "org.gnome.Shell", "/org/ubuntum5pro/ComputerUse", "org.ubuntum5pro.ComputerUse"
OFF_FILE = os.path.join(os.environ.get("XDG_CONFIG_HOME") or os.path.expanduser("~/.config"),
                        "computer-use", "off")

# Linux evdev keycodes (input-event-codes.h), sent as physical US-layout key positions.
KEYCODES: dict[str, int] = {
    "ctrl": 29, "control": 29, "shift": 42, "alt": 56, "altgr": 100,
    "super": 125, "win": 125, "meta": 125, "cmd": 125, "logo": 125,
    "esc": 1, "escape": 1, "tab": 15, "enter": 28, "return": 28, "space": 57,
    "backspace": 14, "delete": 111, "insert": 110, "capslock": 58,
    "up": 103, "down": 108, "left": 105, "right": 106,
    "home": 102, "end": 107, "pageup": 104, "pagedown": 109, "print": 99,
    "minus": 12, "-": 12, "equal": 13, "=": 13, "[": 26, "]": 27, ";": 39,
    "'": 40, "`": 41, "\\": 43, ",": 51, ".": 52, "/": 53,
    "volumeup": 115, "volumedown": 114, "mute": 113,
}
KEYCODES.update({c: n for c, n in zip("1234567890", range(2, 12))})
KEYCODES.update({c: n for c, n in zip("qwertyuiop", range(16, 26))})
KEYCODES.update({c: n for c, n in zip("asdfghjkl", range(30, 39))})
KEYCODES.update({c: n for c, n in zip("zxcvbnm", range(44, 51))})
KEYCODES.update({f"f{i}": 58 + i for i in range(1, 11)})
KEYCODES.update({"f11": 87, "f12": 88})


# ---------------------------------------------------------------- pure helpers


@dataclass(frozen=True)
class Layout:
    """The GNOME stage (all monitors) in stage/logical pixels."""
    x0: float
    y0: float
    width: float
    height: float

    @property
    def factor(self) -> float:
        """Screenshot pixels per logical pixel."""
        return min(1.0, MAX_EDGE / max(self.width, self.height))

    @property
    def shot_size(self) -> tuple[int, int]:
        f = self.factor
        return round(self.width * f), round(self.height * f)

    def to_logical(self, x: float, y: float) -> tuple[int, int]:
        f = self.factor
        return round(self.x0 + x / f), round(self.y0 + y / f)

    def to_shot(self, lx: float, ly: float) -> tuple[int, int]:
        f = self.factor
        return round((lx - self.x0) * f), round((ly - self.y0) * f)


def layout_from_stage(width: int, height: int) -> Layout:
    if width <= 0 or height <= 0:
        raise RuntimeError("GNOME Shell reports an empty stage")
    return Layout(0, 0, width, height)


def parse_combo(combo: str) -> list[int]:
    parts = [p.lower() for p in combo.replace(" ", "").split("+") if p]
    if not parts:
        raise ValueError("empty key combo")
    unknown = [p for p in parts if p not in KEYCODES]
    if unknown:
        raise ValueError(f"unknown key(s): {', '.join(unknown)}")
    return [KEYCODES[p] for p in parts]


def scroll_steps(direction: str, amount: int) -> tuple[int, int]:
    """(dx, dy) wheel notches; positive is right/down."""
    dx = {"left": -1, "right": 1}.get(direction, 0) * amount
    dy = {"up": -1, "down": 1}.get(direction, 0) * amount
    if not dx and not dy:
        raise ValueError("direction must be up, down, left or right")
    return dx, dy


def format_windows(windows: list[dict], lay: Layout) -> str:
    f = lay.factor
    out = []
    for w in windows:
        sx, sy = lay.to_shot(w["x"], w["y"])
        flags = "".join([" (focused)" if w.get("focused") else "",
                         " (minimized)" if w.get("minimized") else ""])
        ws = w["workspace"] + 1 if w["workspace"] >= 0 else "all"
        out.append(f"#{w['id']} [ws {ws}] {w['wm_class']} — {w['title']} "
                   f"@ ({sx}, {sy}) {round(w['width'] * f)}x{round(w['height'] * f)}{flags}")
    return "\n".join(out) or "no windows"


def pick_window(windows: list[dict], query: str) -> dict:
    """A window by '#id' / id, else the topmost whose title or class contains query."""
    q = query.strip().lstrip("#")
    if q.isdigit():
        hit = next((w for w in windows if w["id"] == int(q)), None)
        if hit:
            return hit
    ql = query.strip().lower()
    hit = next((w for w in windows if ql and (ql in w["title"].lower() or ql in w["wm_class"].lower())), None)
    if hit is None:
        raise ValueError(f"no window matches {query!r}; see list_windows")
    return hit


# ------------------------------------------------------------------- system io

_conn = None


def bus():
    global _conn
    if _conn is None:
        from jeepney.io.blocking import open_dbus_connection
        os.environ.setdefault("DBUS_SESSION_BUS_ADDRESS", f"unix:path=/run/user/{os.getuid()}/bus")
        _conn = open_dbus_connection(bus="SESSION")
    return _conn


def call(method: str, signature: str | None = None, *args):
    """Call the extension's D-Bus method; returns the reply body tuple."""
    from jeepney import DBusAddress, HeaderFields, MessageType, new_method_call
    addr = DBusAddress(OBJ_PATH, bus_name=BUS_NAME, interface=IFACE)
    reply = bus().send_and_get_reply(new_method_call(addr, method, signature, args), timeout=30)
    if reply.header.message_type == MessageType.error:
        name = reply.header.fields.get(HeaderFields.error_name, "")
        msg = reply.body[0] if reply.body else name
        if name.endswith(("UnknownMethod", "UnknownObject", "UnknownInterface", "ServiceUnknown")):
            raise RuntimeError(f"the GNOME Shell extension {EXTENSION} is not active: the screen is "
                               "locked, it is disabled, or it was installed without logging out and back in")
        raise RuntimeError(msg)
    return reply.body


def current_layout() -> Layout:
    return layout_from_stage(*call("Geometry"))


def capture(lay: Layout) -> tuple[bytes, tuple[int, int]]:
    """JPEG of the whole stage at screenshot size, and the device-pixel size it came from."""
    from PIL import Image
    tmpdir = os.environ.get("XDG_RUNTIME_DIR") or f"/run/user/{os.getuid()}"
    fd, png = tempfile.mkstemp(prefix="gnome-computer-", suffix=".png",
                               dir=tmpdir if os.path.isdir(tmpdir) else None)
    os.close(fd)
    try:
        device = call("Screenshot", "s", png)
        with Image.open(png) as im:
            small = im.convert("RGB").resize(lay.shot_size, Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        small.save(buf, "JPEG", quality=80)
        return buf.getvalue(), tuple(device)
    finally:
        os.unlink(png)


# ----------------------------------------------------------------------- tools


def build_server():
    from mcp.server.fastmcp import FastMCP, Image

    mcp = FastMCP("gnome-computer")

    @mcp.tool()
    def screenshot() -> list:
        """Capture all monitors. Coordinates for every other tool are pixels in this image."""
        lay = current_layout()
        data, (dw, dh) = capture(lay)
        w, h = lay.shot_size
        return [Image(data=data, format="jpeg"),
                f"Screenshot {w}x{h} px (desktop {int(lay.width)}x{int(lay.height)} logical, "
                f"{dw}x{dh} device pixels)."]

    @mcp.tool()
    def click(x: float, y: float, button: str = "left", count: int = 1) -> str:
        """Move to (x, y) and click. button: left|right|middle. count=2 double-clicks."""
        if button not in BUTTONS:
            raise ValueError("button must be left, right or middle")
        lx, ly = current_layout().to_logical(x, y)
        call("Click", "dduu", lx, ly, BUTTONS[button], max(1, count))
        return f"clicked {button} x{count} at ({x}, {y})"

    @mcp.tool()
    def move(x: float, y: float) -> str:
        """Move the pointer to (x, y) without clicking (e.g. to hover)."""
        call("Move", "dd", *current_layout().to_logical(x, y))
        return f"moved to ({x}, {y})"

    @mcp.tool()
    def drag(x1: float, y1: float, x2: float, y2: float) -> str:
        """Press the left button at (x1, y1), drag to (x2, y2), release."""
        lay = current_layout()
        call("Drag", "dddd", *lay.to_logical(x1, y1), *lay.to_logical(x2, y2))
        return f"dragged ({x1}, {y1}) -> ({x2}, {y2})"

    @mcp.tool()
    def scroll(x: float, y: float, direction: str = "down", amount: int = 3) -> str:
        """Scroll at (x, y). direction: up|down|left|right. amount in wheel notches."""
        dx, dy = scroll_steps(direction, amount)
        call("Scroll", "ddii", *current_layout().to_logical(x, y), dx, dy)
        return f"scrolled {direction} {amount} at ({x}, {y})"

    @mcp.tool()
    def type_text(text: str) -> str:
        """Type text into the focused window. Use key() for shortcuts and Enter."""
        call("Type", "s", text)
        return f"typed {len(text)} characters"

    @mcp.tool()
    def key(combo: str) -> str:
        """Press a key or chord: 'Return', 'ctrl+l', 'super+Return', 'ctrl+shift+t', 'F5'.
        Keys are physical US-layout positions."""
        call("Key", "au", parse_combo(combo))
        return f"pressed {combo}"

    @mcp.tool()
    def cursor_position() -> str:
        """Current pointer position, in screenshot pixels."""
        lx, ly = call("Pointer")
        return str(current_layout().to_shot(lx, ly))

    @mcp.tool()
    def list_windows() -> str:
        """Open windows (topmost first): #id, workspace, class, title and bounding box in screenshot pixels."""
        return format_windows(json.loads(call("Windows")[0]), current_layout())

    @mcp.tool()
    def focus_window(window: str) -> str:
        """Raise and focus a window (switching workspace if needed): '#id' from list_windows,
        or part of its title or class."""
        w = pick_window(json.loads(call("Windows")[0]), window)
        return f"focused #{w['id']} {call('Focus', 'u', w['id'])[0]}"

    return mcp


def self_check() -> int:
    """Read-only health check for setup scripts and agents. Never clicks or types."""
    results: list[tuple[bool, str, str]] = []

    def fail(msg: str):
        raise RuntimeError(msg)

    def check(name: str, fn) -> None:
        try:
            results.append((True, name, fn() or "ok"))
        except Exception as e:  # noqa: BLE001 - report every failure, keep going
            results.append((False, name, str(e)))

    def shell() -> str:
        from jeepney import DBusAddress, new_method_call
        dbus = DBusAddress("/org/freedesktop/DBus", bus_name="org.freedesktop.DBus",
                           interface="org.freedesktop.DBus")
        owner = bus().send_and_get_reply(new_method_call(dbus, "NameHasOwner", "s", (BUS_NAME,)), timeout=5)
        return "running" if owner.body and owner.body[0] else fail("org.gnome.Shell is not on the session bus")

    check("session bus", lambda: bus() and os.environ["DBUS_SESSION_BUS_ADDRESS"])
    check("GNOME Shell", shell)
    check("computer use switch", lambda: fail(f"off: switch it on in the top bar, or rm {OFF_FILE}")
          if os.path.exists(OFF_FILE) else "on")
    check(f"extension {EXTENSION}", lambda: "loaded, desktop {:.0f}x{:.0f} logical".format(
        current_layout().width, current_layout().height))
    check("cursor position", lambda: "{:.0f},{:.0f} logical".format(*call("Pointer")))

    def shot() -> str:
        lay = current_layout()
        data, (dw, dh) = capture(lay)
        return f"{len(data)} bytes JPEG {lay.shot_size[0]}x{lay.shot_size[1]} (from {dw}x{dh})"
    check("screenshot", shot)

    def mcp_sdk() -> str:
        import mcp  # noqa: F401
        from importlib.metadata import version
        return f"mcp {version('mcp')}"
    check("MCP SDK", mcp_sdk)

    for ok, name, detail in results:
        print(f"{'PASS' if ok else 'FAIL'}  {name}: {detail}")
    failed = sum(not ok for ok, _, _ in results)
    print("gnome-computer is ready." if not failed else f"{failed} check(s) failed.")
    return 1 if failed else 0


if __name__ == "__main__":
    import sys
    if "--check" in sys.argv[1:]:
        sys.exit(self_check())
    build_server().run()
