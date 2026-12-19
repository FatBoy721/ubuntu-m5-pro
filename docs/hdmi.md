# HDMI port

Works on the J714s with kernel `7.3.0-10-aurora` (aurora-silicon/linux `87d21ba70286`) and aura
1.0.0b23. No kernel rebuild: the driver and the boot loader's HDMI handoff are already there, only
the J714s device tree does not describe the port.

Upstream added that description in aurora-silicon/linux#4944 and reverted it in #5543, because an
older loader left the HDMI PHY off and the Mac then refused to deep sleep. aura b23 enables the PHY
and crossbar itself (`t6050_route()` in `src/kboot_display_handoff.c`), and that failure did not
show up here.

`ports/hdmi/install-hdmi-dtb.sh <commit>` rebuilds the packaged device tree, checks it is
byte-identical, applies #4944's device tree part, installs it and runs `update-aura`. A kernel
update replaces the file: run the script again with the new kernel's commit.

## Tested (2026-12-19, one J714s, one monitor)

| Test | Result |
|---|---|
| Picture | 1920x1080 at 100 Hz, next to the internal display |
| Deep sleep with the cable in | resumed, HDMI picture back |
| Unplug, then deep sleep | not refused, resumed |
| Plug in after that sleep | picture back |
| Boot without a cable | no failed units |
| Deep sleep after that boot, no cable | not refused, resumed |

Not tested: HDMI sound (an output appears), other resolutions, a USB-C display at the same time.

Timed wake tests need `rtc1` (`rtcwake -d rtc1`); `rtc0` has no wake alarm on this Mac.
