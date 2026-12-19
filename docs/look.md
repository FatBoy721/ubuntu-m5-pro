# Omarchy look on Ubuntu GNOME

GNOME can't run Omarchy's Hyprland desktop, but it can take on most of the look.
`ports/look/apply-look.sh <wallpaper>` sets all of it; run it as your user.

| Omarchy | Ubuntu GNOME |
|---|---|
| Theme wallpaper | Same image as desktop and lock screen background (`zoom`) |
| Dark theme, accent `#89b4fa` | `color-scheme prefer-dark`, `accent-color blue` |
| Glassy bar and windows (Hyprland blur) | [Blur my Shell](https://extensions.gnome.org/extension/3193/blur-my-shell/) (GPL-3.0, from extensions.gnome.org): blurs the top bar, overview and dash; application blur only for Ptyxis |
| Foot terminal, alpha 0.35, theme colors | Ptyxis profile "Omarchy": `omarchy-aether.palette`, opacity 0.35 |

Notes:
- On Wayland a newly installed extension loads only after logging out and back in once.
- Blur my Shell's own window opacity stays at 255, so text stays solid; only Ptyxis' background is clear.
- The palette is the Aether-generated theme from Omarchy (`colors.toml` / `alacritty.toml`).
- Undo: `gnome-extensions disable blur-my-shell@aunetx`, and in Ptyxis pick another profile or palette.
