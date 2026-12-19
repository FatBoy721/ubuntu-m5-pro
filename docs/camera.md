# Camera

The front camera works: `apple-isp` driver, "MacBook Pro Camera" (IMX958 ultra-wide),
1920x1080 NV12 up to 30 fps. Ubuntu ships no camera app; install GNOME Snapshot:
`sudo apt install gnome-snapshot`.

## Fixes
- **Anti-flicker:** the driver defaults to 50 Hz. `ports/udev/70-camera-60hz.rules` sets 60 Hz
  (North America) at boot; without it indoor light gives banding and a dim, noisy picture.
- **Noise cleanup on the Neural Engine:** `aurora-camera-denoise` 0.1.0-9 only ships the M4
  (H16G) model, so on M5 it logs `backend ane unavailable for 1920x1080` and only runs a CPU
  temporal filter. Upstream (aurora-silicon/camera-denoise) has M5 (H17) models.
  `ports/camera/install-denoise-m5.sh` fetches them, points the user service at them with
  `CDN_ANE_MODEL_DIR`, and keeps `mode = auto` (`mode = on`, filtering every frame, looked worse). Verified log line: `low light ane` and `h17-960x540: running in place on the mapped surfaces`.

- **Colour (red tint):** the driver picks the J616s (M4 Pro) tuning `isp_2224_01XX.dat` for the
  IMX958. The J815-module tuning `isp_2226_02XX.dat` measured closer to neutral (V 135 to 131,
  U 124 to 127, 128 = neutral) and looked better; the 2226_01 file changed nothing.
  `ports/camera/use-setfile-2226-02.sh` installs it as an override in `/lib/firmware/updates`.

## Still missing
- Per-module factory colour calibration (`iCCl`): the kernel has no parser for it yet.
- The video encoder's motion-compensated filter (the temporal path macOS uses): the kernel has
  no MCTF device here, so the temporal stage runs on the CPU.
- macOS's own image processing (HDR, tone mapping, face tuning) has no Linux equivalent.
