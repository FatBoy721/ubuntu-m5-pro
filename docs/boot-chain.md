# How the J714s boots Aurora Ubuntu

```
iBoot -> stub (APFS, macOS 27.2 firmware) -> Aura Stage 1 (Mach-O, enrolled with kmutil)
      -> Aura Stage 2 (ESP: m1n1/boot-ctxr.bin) -> U-Boot -> GRUB (ESP: EFI/BOOT/BOOTAA64.EFI)
      -> /boot (ext4) -> kernel + initramfs -> LUKS root (btrfs, subvolumes root and home)
```

The image (`ubuntu-btrfs-v1`) has three parts: a 512 MiB ESP, a 1 GiB ext4 `/boot` and a
btrfs root. GRUB on the ESP looks for `/boot` by filesystem UUID, only on the disk it
started from.

## Problems hit, in order

### 1. Old m1n1 Stage 1 cannot chainload Aura's full Stage 2

Booting through an older m1n1 stub (`m1n1 02785a3`) stopped in proxy mode:

```
chainload: image span overlaps the live heap
No valid payload found
Running proxy...
```

`m1n1/boot.bin` in the image carries every board's device tree (14.7 MB). The image also
ships `m1n1/boot-j714s.bin` (4.8 MB). Copying that over `boot.bin` made it load
("Valid payload found", `aura 1.0.0b23`). A stub with Aura's own Stage 1 does not have this
limit; this only matters when reusing an old stub.

### 2. Trackpad missing: no vendor firmware on the ESP

The installer copies the Mac's firmware bundle out of macOS into `vendorfw/` on the ESP.
Writing the image by hand skips that, and the initramfs then logs
`Vendor firmware not found in ESP`. Without it there is no trackpad
(`apple/tpmtfw-j714s.bin`). Copying `vendorfw/` (`firmware.cpio`, `firmware.tar`,
`manifest.txt`) from another Aurora install's ESP fixed it.

### 3. No GPU or display driver on a 27.3 beta stub

See the README. Ubuntu's kernel needs a 27.2 stub on this Mac.

### 4. Installer stops at the Recovery handoff on macOS 27.3 beta

See [installer-fskit-bug.md](installer-fskit-bug.md).

### 5. The installer re-sorts the partition table

After the installer added its partitions, Linux saw every partition under a new number
(for example the old `p13` became `p16`). Everything here mounts by UUID, so nothing broke,
but scripts that name partitions by number must be checked again after an install.
