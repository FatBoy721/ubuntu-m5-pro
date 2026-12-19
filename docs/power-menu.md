# Power button → Omarchy-style power menu

Omarchy's power button opens a menu (lock, suspend, restart, shut down). GNOME's
nearest setting (`power-button-action interactive`) only shows its Power Off dialog,
so `ports/power-menu` adds the menu:

- `power-menu@ubuntu-m5-pro`: a GNOME Shell extension with a centered, dimmed menu:
  Lock, Suspend, Log Out, Restart, Shut Down. Arrows/Tab or j/k move, Enter picks,
  the letter keys (L S O R P) pick directly, Esc or a click outside closes.
  It exports `org.ubuntum5pro.PowerMenu.Show` on the shell's session bus.
- `power-menu`: calls `Show`, or falls back to GNOME's Power Off dialog.
- `install.sh`: sets `power-button-action nothing`, clears `power-static`
  (`XF86PowerOff`), and binds `XF86PowerOff` to `power-menu` as a custom shortcut.

gsd-media-keys keeps its `handle-power-key` inhibitor, so logind never acts on a
short press; holding the button still forces power off.
