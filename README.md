# ubuntu-m5-pro

Notes, scripts and fixes for running [Aurora Ubuntu](https://github.com/aurora-silicon/ubuntu-aurora)
(Ubuntu 26.04, `ubuntu-gnome`) on the **14-inch MacBook Pro with M5 Pro (J714s, T6050)**.

Aurora Ubuntu has no published image yet and does not list the J714s. Everything here was
done on one J714s with a locally built image. It is experimental: keep macOS, keep a
backup, and expect to use macOS Recovery.

## Status (2026-12-19, kernel `7.3.0-10-aurora`)

| Part | State | How it was checked |
|---|---|---|
| Boot to GNOME | works | boots from its own startup entry, 0 failed units |
| GPU (G17S) | works | `aurora 2300000000.gpu: GPU firmware: 27.2 (26B123), G17S`, `Initialized aurora 1.0.0` |
| Internal display | works | `apple-drm` driver, `card1-eDP-1` |
| Trackpad, keyboard | works | `Apple MTP multi-touch`, `Apple MTP keyboard` input devices |
| Wi-Fi | works | connected to a WPA network with NetworkManager |
| Disk encryption | works | Ubuntu's first boot encrypts its root with LUKS |
| Touch ID | works | enrolled in GNOME Settings; unlocks the lock screen and `sudo` ([docs/touch-id.md](docs/touch-id.md)) |
| Deep sleep | works | 8.1 h with the lid closed, battery 80 % to 78 % (about 0.25 %/h), wakes on lid open, CPU back to full speed ([docs/sleep.md](docs/sleep.md)) |
| Speakers | works | sound plays through the built-in speakers (owner test) |
| Camera | works | `apple-isp` driver, "MacBook Pro Camera" at 1920x1080 NV12 up to 30 fps; full sensor resolution with Neural Engine noise cleanup, close to macOS, after `ports/camera/install-camera-dtb.sh` ([docs/camera.md](docs/camera.md), [measurements](docs/camera-research.md)) |
| HDMI port | works with `ports/hdmi` | 1920x1080 at 100 Hz, hotplug, deep sleep with and without the cable ([docs/hdmi.md](docs/hdmi.md)) |
| School Wi-Fi (WPA2-Enterprise) | works with `ports/school-wifi` | username and password (PEAP), with PMF; tested on a test network, not yet on a campus one ([README](ports/school-wifi/README.md)) |
| Animated screensaver | works with `ports/screensaver` | text effects in GNOME when idle, with the Ubuntu logo ([README](ports/screensaver/README.md)) |
| Bluetooth, USB-C displays, HDMI sound | not tested yet | |

## The one thing that matters: a 27.2 startup entry

Ubuntu's kernel only accepts the GPU and display firmware from **macOS 27.2** on this Mac
(GPU firmware builds 26B123 / 26B8125 for G17S). The firmware comes from the macOS
version of the startup entry ("stub") that boots Linux, not from your main macOS.

A stub made from macOS 27.3 beta boots, but the GPU and display drivers refuse to start:

```
apple-dcp ...: DCP firmware-compat 27.3.0 not started: no ID known for 21 methods
aurora 2300000000.gpu: Unsupported GPU firmware image (reported macOS version None)
```

GNOME then runs on `simple-framebuffer`: odd scaling, 60 Hz, CPU rendering. Make the stub
with 27.2: `open -a "Aurora Installer" --args --stub-version 27.2`.

## Guides

- [docs/boot-chain.md](docs/boot-chain.md): how the J714s boots Ubuntu, and the problems hit on the way
- [docs/installer-fskit-bug.md](docs/installer-fskit-bug.md): Aurora Installer stops at "Native Recovery handoff did not complete" on macOS 27.3 beta, and the manual fix
- [docs/building.md](docs/building.md): building the `ubuntu-aurora` packages and image on an M5 Mac running Linux

## Extras for GNOME

Optional, under `ports/`, each with an `install.sh` or a doc in `docs/`:

- `power-menu`: power button opens a Lock / Suspend / Log Out / Restart / Shut Down menu
- `tailscale-panel`: Tailscale icon and panel in the top bar (machines, copy IP, Taildrop, exit nodes)
- `agents-panel`: usage limits for AI coding agents in the top bar, with account switching
- `computer-use`: lets AI agents see and control the GNOME desktop (port of hypr-computer)
- `camera`: full sensor resolution and noise cleanup on the M5 Neural Engine, and the tools used to compare with macOS
- `look`, `udev`, `grub.d`, `local-ai*`: theme, I/O tweaks, hiding other systems' partitions, local LLM setup

## Scripts

- `scripts/boot/stage1-fill.py`: writes the ESP partition UUID and Stage 2 path into an Aura Stage 1 Mach-O
- `scripts/boot/recovery-enroll.sh`: the `bless` / `bputil` / `kmutil` steps, for the stub's paired Recovery
- `scripts/build/`: the container setup and build scripts used for the first image

## License

MIT for the files written here. Upstream projects keep their own licenses.
