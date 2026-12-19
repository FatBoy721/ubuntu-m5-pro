# Deep sleep on Ubuntu (J714s)

Works out of the box on the Aurora Ubuntu image; nothing was ported.

Prerequisites already present: `/proc/device-tree/chosen/aurora,s2r-mailbox` (published by
Aura Stage 1), `/sys/power/mem_sleep` = `s2idle [deep]`, `aurora-sep.service` active.

Overnight test 2026-12-19 (lid closed 03:26, opened 11:34, 8.1 h):
- `PM: suspend entry (deep)`, woke on lid open (`macsmc-input: lid open ... at +29292703 ms in sleep`).
- `suspend_stats`: success 1, fail 0.
- PMP resumed (`apple_pmp: sleep return ... setting RUN`); CPU max frequency stayed
  4.38 / 4.608 GHz (no 1344 MHz cap).
- Wi-Fi reconnected (the SSH session used for these checks).
- Battery: 80 % at lid close, 78 % at lid open (owner's reading; charger connected after
  waking) = ~2 % in 8.1 h, about 0.25 %/h or ~0.16 W (full ~63.7 Wh). At that rate a
  full battery lasts roughly two weeks asleep. Whole-percent readings, so treat as ±1 %.
