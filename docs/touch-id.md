# Touch ID on Ubuntu (J714s, M5 Pro)

Works: lock-screen unlock by fingerprint, tested 2026-12-19 on the first boot after enrolment.

Nothing to install: the Aurora image already ships `aurora-sep`, fprintd and
libfprint with the Apple SEP driver, and `pam_fprintd` in `common-auth` (sudo,
polkit) and `gdm-fingerprint` (login and lock screen).

Steps:
1. Settings → System → Users → Fingerprint Login → scan a finger (~10 touches).
2. Lock (Super+L) and touch the sensor.

What was checked first (`/sys/bus/platform/devices/*.sep/diag/` and the kernel log):
- `os_identity` = `chosen`: the SEP lane comes from this install's own APFS volume
  group, so Ubuntu's enrolments are separate from Omarchy's and macOS's
  (see `/usr/share/doc/aurora-sep/OS-IDENTITY.md`).
- `boot` = `warm`, `sensor` = `online`, `touchid` = `ready`.
- xART guard level 1: the 10 session records that existed before Ubuntu (Omarchy,
  macOS) are protected. `xart_guard_refusals` stayed 0 through enrolment and the
  first match, and enrolment wrote no xART records (`/var/lib/aurora-sep-xart-owned.bin` empty).

Known limits:
- The two shared root records are not covered by guard level 1; whether a match
  rewrites them on M5 is untested. Check Touch ID on the other OSes once.
- After a restart the first unlock needs the password (`require_password_after_boot`).
- `sudo` tries the fingerprint first, so scripted `sudo -S` over SSH waits for the
  fingerprint timeout before reading the password.
