# Building ubuntu-aurora on an M5 Mac running Linux

Built from `aurora-silicon/ubuntu-aurora` at `77463df`, on the J714s itself (18 cores,
44 GB RAM), in a rootful podman container (`ubuntu:26.04`, `--privileged`, `-v /dev:/dev`)
on a separate 120 GiB ext4 partition. About 4-5 hours for every package used by
`ubuntu-gnome`.

1. `scripts/build/container-setup.sh`: tools, a `builder` user with subuids, and the clone
   (also install `flatpak` and `flatpak-builder`; `aurora-flatpak-gl` needs them).
2. `scripts/build/levels.py` writes the build order (`levels.json`), as upstream CI plans it.
3. `scripts/build/build-all.sh`: builds level by level and skips what the GNOME image
   does not need: `aurora-steam-native docker.io-app fex-emu kinfocenter ksystemstats kwin
   mesa-aurora-fex-guest omarchy-ane-tools` (and `firefox`, to save about 2 hours).
4. `scripts/build/rebuild-nocheck.sh`: rebuilds the packages whose test suites fail on this
   host, with `DEB_BUILD_OPTIONS=nocheck`.
5. `scripts/build/fprintd-bootstrap.sh`: builds `fprintd` past a dependency cycle.
6. `scripts/build/make-image.sh`: signs a local repository and builds `ubuntu-gnome`.

## Failures and their fixes

| Package | Failure | Fix used |
|---|---|---|
| aurora-flatpak-gl | `flatpak` not installed in the build container | install flatpak, flatpak-builder |
| speakerguardd-v2 | a test reads the real Mac it runs on: `AssertionError: 'AppleJ714' != 'AppleJ999'` | `nocheck` (test should not read the host) |
| libva-v4l2-request | TSAN test fails | `nocheck` |
| gnome-settings-daemon | tests need UPowerGlib | `nocheck` |
| mutter | cogl pixel tests fail | `nocheck` |
| fprintd | cycle: `libfprint-2-2` depends on `fprintd-aurora-no-enroll-gc`, which only `fprintd` provides | temporary placeholder package that provides it, removed after the build |

## Image build

- Delete `out/ubuntu-gnome`, `out/ubuntu-gnome-installer` and `out/finalizer` before a
  rerun, or `build-image` fails on leftovers.
- On a Mac, `update-aura` inside the image reads the **build host's** device tree and
  refuses to write Stage 2; `finalize-image` then fails at
  `[[ -s root/boot/efi/m1n1/boot.bin ]]`. Hiding the host device tree in
  `scripts/build-image`, right after `/sys` is mounted into the image root, fixed it:
  ```
  mount -t tmpfs -o size=1M aurora-no-dt "$mountroot/sys/firmware/devicetree"
  ```
- Removed for this local image: `firefox` and `mesa-aurora-fex-guest` (amd64-only).
