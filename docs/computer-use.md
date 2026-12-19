# Computer use

Lets an AI agent (Claude Code, Codex) see the screen and use the mouse and keyboard on Ubuntu GNOME 50 (Wayland).
It is a port of [hypr-computer](https://github.com/malik-na/hypr-computer) by malik-na (MIT, `ports/computer-use/LICENSE`), which does the same on Hyprland. It lives in `ports/computer-use/`.

## How it works
- `server.py` is the MCP server (`gnome-computer`). It has the same tools and arguments as hypr-computer, so agents use it the same way: `screenshot`, `click`, `move`, `drag`, `scroll`, `type_text`, `key`, `cursor_position`, `list_windows`. It adds one tool, `focus_window`.
- grim, ydotool, wtype and hyprctl do not work on GNOME, and GNOME lets only its own apps call its screenshot D-Bus API. So the work is done inside GNOME Shell by the extension `computer-use@ubuntu-m5-pro`. It adds `org.ubuntum5pro.ComputerUse` at `/org/ubuntum5pro/ComputerUse` on the session bus, owned by `org.gnome.Shell`. The server calls it over D-Bus with jeepney.
- **Screenshot**: `Shell.Screenshot.screenshot()` saves the whole screen to a PNG in `$XDG_RUNTIME_DIR`. The server shrinks it with Pillow, saves it as JPEG and deletes the PNG.
- **Mouse and keyboard**: the extension makes a Clutter virtual pointer and keyboard, as the on-screen keyboard does (`seat.create_virtual_device`). Clicks, scrolling and drags use `notify_absolute_motion`, `notify_button` and `notify_discrete_scroll`. `key` sends evdev keycodes with `notify_key`, for the US key positions. `type_text` sends ASCII with `notify_keyval`, and Mutter picks the key and Shift level for the current layout. Other text, such as `é` or `→`, goes through the input method (`Main.inputMethod.commit`) when the focused app supports one; otherwise it is sent with `notify_keyval` too.
- **Windows**: `list_windows` lists normal windows and dialogs from Mutter, topmost first. Each line shows an id (`#12`), the workspace, the window class, the title and its position. `focus_window` takes an id or part of a title or class, and uses `Main.activateWindow`, which switches workspace if needed.
- It needs no root, no uinput or ydotoold, and no package installs. Python packages (`mcp`, `jeepney`, `pillow`) come through `uv run --script` (PEP 723).

## Coordinates (HiDPI)
- The extension works in stage pixels, which are logical pixels. On the 3024x1964 panel at scale 2 the stage is 1512x982.
- A screenshot is the stage shrunk so its long side is at most 1456 px (`GNOME_COMPUTER_MAX_EDGE`), so 1456x946 here. Smaller screens are not enlarged. The screenshot text shows all three sizes, for example `Screenshot 1456x946 px (desktop 1512x982 logical, 3024x1964 device pixels)`.
- Every coordinate a tool takes or returns is a pixel in that screenshot. The server converts it to stage pixels before sending it. The same happens for `cursor_position` and window boxes. If the first move of a new virtual pointer lands in the wrong place, the extension checks where the pointer went and sends it again.

## Safety
- Any program running as your user can call the D-Bus interface. That is the same reach as ydotool's socket in hypr-computer.
- A mouse icon shows in the top bar while an agent uses it. It hides 8 s after the last call.
- Its menu has an **Allow computer use** switch. Turning it off creates `~/.config/computer-use/off`, and then every method returns an error. You can also run `touch ~/.config/computer-use/off` to turn it off, or `rm ~/.config/computer-use/off` to turn it back on. While it is off, the icon stays in the top bar, dimmed, so you can switch it back on.
- GNOME turns the extension off while the screen is locked, so an agent cannot type into the lock screen.
- To turn it off completely: `gnome-extensions disable computer-use@ubuntu-m5-pro`.

## Install
1. `ports/computer-use/install.sh` (no sudo). It:
   - copies the extension and adds it to `enabled-extensions`;
   - copies `server.py` to `~/.local/share/gnome-computer/`;
   - installs uv to `~/.local/bin` if it is missing (official standalone installer), and caches the Python packages;
   - registers the server with Claude Code (`claude mcp add --scope user gnome-computer`) and Codex (`[mcp_servers.gnome-computer]` in `~/.codex/config.toml`, with a backup).
2. Log out and back in once, because Wayland loads new extension code only at login.
3. Check it: `~/.local/bin/uv run --quiet --script ~/.local/share/gnome-computer/server.py --check`. This takes a screenshot and reads the pointer, but never clicks or types.
4. Restart Claude Code or Codex. The tools show as `mcp__gnome-computer__*`. The name is not `computer-use`, so it does not clash with Claude's own computer-use tools.

## Tests
- Unit tests for coordinate mapping, keys and window matching: `uv run --no-project --with pytest pytest -q tests` (in `ports/computer-use/`).
- End to end: `tests/headless/run.sh` (1280x800, scale 1) and `tests/headless/run.sh 3024x1964 2` (the MacBook panel at scale 2).
  - Each run starts its own `gnome-shell --headless` with its own D-Bus session and XDG folders, so it never touches the desktop you are logged in to.
  - `fixture.js` adds a red target box and a text entry, records every event, and reports the state over a test D-Bus interface.
  - `client.py` checks: screenshot size and pixels; pointer moves; left, middle and right clicks on the target; double click; scrolling; drag; typing ASCII and non-ASCII; `ctrl+a`; Backspace; the off file and the top-bar switch; the icon hiding after 8 s; the window list and focus with a real GTK4 window (`zenity --entry`).
  - Then it runs the MCP server over stdio: `initialize`, `tools/list`, a screenshot, a click in screenshot pixels, `cursor_position`, `list_windows`, `focus_window`, and typing `Hi from MCP, wörld!` + Return into zenity. Last, it runs `server.py --check`.
  - Both runs pass all 39 checks.

## Differences from hypr-computer
- The tools are the same. `list_windows` also shows window ids, and `focus_window` is new.
- Typing needs no US-layout detection: Mutter maps each character on the current layout.
- A screenshot of the 3024x1964 panel takes about 1 s in the headless test, mostly PNG encoding inside the shell. The capture itself is quick.
