# Tailscale panel

GNOME version of Omarchy's `omarchy.tailscale` bar widget (Quickshell, MIT), in `ports/tailscale-panel/`.
It copies Omarchy's `Panel.qml` layout, strings, colors and keys, and its `Model.js` data rules.

## Setup
1. Install Tailscale from its apt repo (pkgs.tailscale.com) and run `sudo tailscale up --hostname=<name>`; open the printed link to log in.
2. `sudo tailscale set --operator=$USER`, so the panel can run every command without sudo.
3. `ports/tailscale-panel/install.sh`, then log out and back in (Wayland loads new extension code only at login).

## Top bar icon
- The Tailscale 3x3 dot mark. Dimmed with a slash when off, red "!" badge when the device needs login, pulses (1.0 to 0.45, 420 ms) while a command runs.
- Left click opens the panel. Right click turns Tailscale on or off. Middle click refreshes.
- Polls every 30 s (`tailscale status --json --peers=false` while the panel is closed). After login it polls every 2 s until Tailscale is up, for up to 30 s. After a toggle it polls every second until the new state shows, for up to 15 s.

## Panel
380 px card: dark Aether background, 2 px accent border, sharp corners, monospace text. Sizes and fills follow Omarchy's defaults.
- **Hero**: big dot mark, this machine's name, and a rotating Omarchy phrase ("ENCRYPTING CONNECTIONS", ...), or "TAILSCALE IS DISCONNECTED". A compact on/off switch on the right flips at once (optimistic). If the device needs login, the switch opens the login page in the browser.
- **Status line**: errors from the CLI in red; action messages dim.
- **Missing CLI**: "Tailscale CLI is not installed or not on PATH."
- **CONNECTIONS** (only with 2+ accounts, from `tailscale switch --list --json`): the active one is highlighted and bold. Click or Enter switches (`tailscale switch <id>`); the icon pulses while switching. Rename inline with the pen button or `r`: Enter saves (`tailscale set --nickname`, briefly switching to that profile if it isn't active), Escape or clicking away cancels.
- **EXIT NODES** (while on): tailnet exit nodes, recently used Mullvad regions, and "Choose Mullvad region". The region picker has its own search. Click or Enter sets the exit node (`tailscale set --exit-node=...`); choosing the active one clears it. The icon spins while it is applied. Recent regions are saved in `~/.local/state/tailscale@ubuntu-m5-pro/`.
- **MACHINES · N** (while on): online machines, sorted by name, Mullvad peers hidden, same as Omarchy. Each row shows an OS icon, name, and `IP · DNS name`. Buttons: Send files (only on machines Tailscale reports as Taildrop targets, and only if the tailnet allows file sharing) and Copy, which opens a copy menu under the row (name, DNS name, IPv6, IPv4). A search field ("Search machines ( / )") appears above 8 machines. The panel scrolls past 560 px.

## Keys (inside the panel)
| Key | Action |
|---|---|
| `j` / `k`, Down / Up | move the cursor (the first press only shows it) |
| Enter / Space | activate the row: switch, connection, exit node, or open the copy menu |
| `c` / `n` / `d` | copy the selected machine's IP / name / DNS name |
| `s` | send files to the selected machine (zenity file picker, then `tailscale file cp`) |
| `t` | turn Tailscale on/off |
| `r` | rename the selected connection; anywhere else: refresh |
| `/` | focus machine search |
| Esc | close the copy menu, rename, region picker or search first; otherwise close the panel |

Left/Right are left to GNOME, which moves to the next top-bar menu.

## Differences from Omarchy
- OS and action icons are Yaru/Adwaita symbolic icons. Ubuntu ships no Nerd Font, so Omarchy's glyphs (penguin, Apple, Windows logos) are not available.
- The copy menu opens inline under the row instead of as a floating popup.
- Tooltips are not shown (GNOME has no tooltip widget). The switch's hint is its accessible name.
- Colors come from the Aether palette baked into the stylesheet. Omarchy themes do not apply live.

## Not ported
- "Authorize Tailscale operator" row: it needs `pkexec`. Run `sudo tailscale set --operator=$USER` once instead.
- Receiving Taildrop files into `~/Downloads` (Omarchy's `omarchy-tailscale-receive` service).
- Tab to switch between bar panels, and the IPC commands.
- The refresh-interval setting: fixed at 30 s.
- Virtualized machine list: every online machine gets a row. This is fine for small tailnets, but very large ones (thousands of machines) will be slow.
