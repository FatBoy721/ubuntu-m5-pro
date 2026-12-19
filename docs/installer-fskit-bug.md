# Aurora Installer: "Native Recovery handoff did not complete" on macOS 27.3 beta

Seen with Aurora Installer 0.2.0 Beta 1 on macOS 27.3 beta (26C5035r), Developer mode,
Install, `--stub-version 27.2`.

```
error helper: Stopped recovery_handoff after 2.34 s: unsafePath
engineFailed(reason: recoveryPreparation, exit: 1, diskUnchanged: false)
```

## Cause

On this macOS build the FAT kernel extension fails to load
(`Authenticating extension failed: Bad code signature`), so FAT volumes are mounted by
FSKit instead. FSKit's `msdos` mounts with `noowners` and reports every file as owned by
the logged-in user (uid 501), whatever mount options are given. The handoff opens the new
ESP root with an ownership check that requires root, and refuses with `unsafePath`.

By then the stub, ESP and Linux partitions are already written. Only the Recovery step is
missing.

## Manual fix

The installer's `macOS/Recovery/README.md` documents enrolling Stage 1 by hand. On M4 and
later chips the Stage 1 object must be filled and padded first:

1. Fill the Stage 1 configuration block with the new ESP's PARTUUID (lowercase) and the
   confined Stage 2 path:
   ```
   scripts/boot/stage1-fill.py stage1.bin stage1.macho <esp-partuuid> m1n1/boot-ctxr.bin filled.macho
   ```
2. Pad it for the execute window with the installer's own tool:
   ```
   xcrun swiftc macOS/Recovery/Sources/Account/AuraStage1.swift \
     macOS/Recovery/Tools/ExecuteWindowTool.swift -o aura-execute-window
   ./aura-execute-window -o aura-boot-padded.macho filled.macho
   ```
3. Put the padded file on the stub's Data volume, select the stub as startup disk, shut
   down, hold power, choose **Options** (the default's paired Recovery), and run
   `scripts/boot/recovery-enroll.sh` with `GROUP=<stub volume group UUID>`.
   From another Recovery `bputil` fails with `pairing (17)`.

After that, choosing the stub opened the installer's own Recovery app, which finished
setup on its own.
