# Omarchy settings considered for Ubuntu

Omarchy on the same J714s carries local settings. Each is checked against what
Aurora Ubuntu (GNOME) already does before anything is copied.

## 1. logind: lid and power button (not ported)

| Omarchy file | Setting | Ubuntu already has | Decision |
|---|---|---|---|
| `10-ignore-power-button.conf` | `HandlePowerKey=ignore` | `05-aurora-sep.conf` (aurora-sep): `HandlePowerKey=suspend`, `HandlePowerKeyLongPress=poweroff` | keep Ubuntu's; Omarchy ignores the key because Hyprland shows its own power menu |
| `20-inhibit-delay.conf` | `InhibitDelayMaxSec=15` | `InhibitDelayMaxSec=30` (unattended-upgrades) | already longer |
| `30-lid-external-power.conf` | `HandleLidSwitchExternalPower=ignore` | systemd and GNOME defaults: suspend, unless an external display is connected | keep Ubuntu's; Omarchy ignores the lid on power only because its own `omarchy-system-lid-close` locks instead, which GNOME does not have. Copying it would leave a closed laptop on power awake and unlocked |

## 2. Disk and USB tuning

| Omarchy file | Setting | Ubuntu before | Decision |
|---|---|---|---|
| `60-omarchy-io-scheduler.rules` | kyber I/O scheduler on whole disks | `none` | **ported**: `ports/udev/60-io-scheduler-kyber.rules` into `/etc/udev/rules.d/`; `nvme0n1` now shows `[kyber]` |
| `60-omarchy-nvme-tuning.rules` | NVMe APST exit latency cap 15 ms | n/a | not ported: Apple's NVMe has no `power/pm_qos_latency_tolerance_us`, so the rule matches nothing on this Mac |
| kernel `nvme_apple.flush_interval=0` | | already `0` | nothing to do |
| `omarchy-usb-autosuspend.conf` | `options usbcore autosuspend=-1` | autosuspend `2` s | **ported**: `usbcore` is built into Ubuntu's kernel, so a modprobe option does nothing; `ports/grub.d/60-usb-autosuspend-off.cfg` goes in `/etc/default/grub.d/`, then `update-grub` |

## 3. Battery charge limit

Omarchy has a charge-to-80% setting and a charge-to-100%-once option. On Ubuntu nothing
needs porting: the `macsmc-battery` driver exposes `charge_control_start_threshold` /
`charge_control_end_threshold`, and UPower 1.91.5 reports `charge-threshold-supported: yes`
(75 % start, 80 % end). GNOME **Settings → Power → Preserve Battery Health** turns it on;
turning it off charges to 100 %.

## 4. Neural Engine tools

`omarchy-ane-tools` 0.5.14 (the ubuntu-aurora recipe, pinned source, sha256 checked) builds
natively on Ubuntu once `libdrm-dev` is the Aurora build (`2.4.134-3+aurora1`, to match the
installed `libdrm2`). The recipe's `debian/` has no changelog; the build framework writes
one. Result on the J714s: `omarchy-ane-smoke: unavailable: t6050: no omarchy-ane driver for
this chip`, and there is no `/dev/accel` node. The M5's Neural Engine is not supported by
these tools yet.

## 5. Hiding other systems' partitions

Not from Omarchy, but needed on a shared disk: GNOME listed every macOS, Omarchy and boot
entry partition. `ports/udev/80-hide-other-os-partitions.rules` sets `UDISKS_IGNORE=1` for
every internal partition except Ubuntu's own three.
