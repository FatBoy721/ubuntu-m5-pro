# Camera research: why macOS looks better on the J714s

Started 2026-12-20. Mac17,9 (J714s, M5 Pro, IMX958), macOS 27.3 beta (26C5035r), ISP firmware
6.201. Goal: measurable steps towards the macOS picture. "Confirmed" means read from the binary,
the device tree or the macOS log on this Mac.

## Confirmed

1. **Tuning file: macOS uses `isp_2224_01XX.dat` on the J714s**, the same file Linux loads by default.
   `appleh16camerad` picks it from the sensor ID and the first byte of the ISP node's
   `sensor-type` (function at `0x1000016c8`, arm64e slice, sha256 `5a89d5e1...`; the number is
   read by the code before `0x10003bb0c`). For sensor 0x958:

   | sensor-type | file |
   | --- | --- |
   | 0x78, 0x85, 0x86 | `2226_02XX` |
   | 0xb9 to 0xbc | `2226_01XX` |
   | anything else | `2224_01XX` |

   This Mac's `sensor-type` is 0x74 (device tree, and `Platform ID: 0x74` in the kernel log).
   Upstream's rule for the K114s (0xba, `2226_01`) agrees with the table. Our `2226_02` override
   does not match macOS: it measured closer to neutral in one scene, so it can hide another
   colour difference, but it is not the right fix and should not go upstream for the J714s.
2. **Sensor mode: macOS uses config 6 at full resolution, Linux uses config 8, binned.** macOS log:
   `Camera set to config -> 6`, sensor 3040x5760 (two exposures), crop and output 3040x2880, and
   1080p is made from that at zoom 1.5. The J714s device tree in Linux crops 1012x570 out of the binned
   1520x1440 frame and enlarges it 1.9 times to 1920x1080.
3. **Highlight recovery is on in macOS** (`HR Enable 1`, SIFR skip interval 1), using config 6's two exposures.
   Linux sends the same commands, but config 8 has no second exposure to work with (inferred, not measured).
4. **macOS filters noise on the full 3040x2880 frame** and starts the Neural Engine stage by itself
   from gain 14x down to 11x (`MLVNR ... Threshold=3584:2816`, 30 fps). Linux sets 0:0 (always on).
5. **macOS allows 15 to 30 fps** (`MinFrameRateOverride` 15), as Linux does. Photo Booth's stream held 30.
6. **macOS reports the factory colour file as not valid here** (`FCClValidationStatus = Invalid`, and no
   "FCCl data" success line at boot), so missing `FCCl` support is not a proven cause of the colour difference.

7. **Apple's settings file for this model agrees with (2) and (4).** In `CMCapture.framework/Resources/J714s`,
   `AVCaptureSession.plist` has one format for normal video: `Video-FullFOV-30`, 3040x2880, `SIFREnabled`,
   temporal filter mode 10. Only a 760x720 metadata stream uses the binned 1520x1440 mode. `CameraSetup.plist`
   (the same file on J616s, J716s, K114s and J813) forces the motion-compensated filter on and sets saturation 134 to
   128 over light levels 40 to 150. The driver has no saturation control.

## macOS baseline

Same scene, 45 frames each, 1920x1080, indoor evening light with a lamp in view, `measure.py`:

| run | Y | U | V | noiseY | noiseUV | detail | corner |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 124.8 | 123.3 | 131.3 | 1.15 | 0.40 | 1.952 | 0.59 |
| 2 | 124.9 | 123.5 | 131.4 | 1.50 | 0.45 | 1.960 | 0.60 |
| 3 | 116.6 | 125.4 | 129.8 | 1.09 | 0.31 | 1.941 | 0.61 |

A person and a ceiling fan moved, so noise is the median over pixels. The room is not neutral grey: macOS's own
U/V are the target, not 128.

## Linux results, 2026-12-20

Kernel 7.3.0-10, 1920x1080 straight from the driver (no `aurora-camera-denoise`), 30 frames after 90, one run each,
same room 10 to 20 minutes after the macOS runs. The lid tilted slightly over the reboot, so macOS rows compare only roughly.

| setup | noiseY | noiseUV | detail | close-up |
| --- | --- | --- | --- | --- |
| macOS | 1.15 | 0.40 | 1.95 | clean, small text readable |
| today: config 8 binned | 1.58 | 0.65 | 1.61 | stair-step edges, text unreadable |
| config 6, no Neural Engine | 3.68 | 1.31 | 1.44 | smooth edges, grainy |
| config 7, no Neural Engine | 3.36 | 1.26 | 1.44 | same |
| **config 6 + Neural Engine** | 2.49 | 1.05 | 1.65 | close to macOS, text readable |
| **config 7 + Neural Engine** | 2.12 | 1.19 | 1.72 | close to macOS, text readable |

- The `detail` number also counts stair-step edges, so it flatters config 8. Look at 1:1 crops.
- The Neural Engine link was added at runtime (`compare/linux-test/anelink.c`), the config with
  `0001-TEST-sensor-config-parameter.patch`. Both ran at 30 fps without driver errors, two streams, seconds each.
- `isp_2224_01` and `isp_2226_02` gave the same picture with the binned mode (U/V within 0.3), so the override does nothing useful here.

**Follow-up, same evening.** Configs 6 and 7 with the Neural Engine: all 9 sizes stream (including those taller than 1280,
which failed in linux#2233), 20 of 20 open/close cycles, 3 minutes each at 29.8 fps or better for config 6, no driver errors.
Then the exact permanent setup, the unmodified driver with `apple,ane` and `apple,mlvnr-sensor-config = <8 7>`:

| setup | light | U | V | noiseY | noiseUV | detail |
| --- | --- | --- | --- | --- | --- | --- |
| today, raw | lamp | 126.5 | 130.3 | 1.56 | 0.62 | 1.56 |
| new, raw | lamp | 123.7 | 131.0 | 2.33 | 0.68 | 1.65 |
| new, through `aurora-camera-denoise` | lamp | 123.7 | 131.2 | 0.83 | 0.48 | 1.57 |
| today, through the filter | dark | 124.6 | 134.1 | 0.89 | 0.43 | 0.40 |
| new, through the filter | dark | 123.0 | 133.1 | 0.50 | 0.46 | 0.46 |

The `2226_02` override was in place for these. The filter costs about 40% of one core at 1080p30.
`ports/camera/install-camera-dtb.sh` installs this setup. After installing: trial boot kept, one
deep sleep passed and the camera streamed afterwards with the Neural Engine link back. Not tested yet: motion, HDMI with this
device tree, a macOS run in the dark.

## Hypotheses to test

- The soft Linux picture comes mostly from (2). Upstream chose config 8 in linux#2233 because config 6
  was noisier, before the noise and tone work of linux#6007 and before the Neural Engine link.
- Config 6 with highlight recovery and the Neural Engine stage gives more detail without more noise.
- The red tint is white balance or shading, not the tuning file.

## Kernel state

- Installed 7.3.0-10 (`87d21ba7`) has linux#6007 but not the ISP to Neural Engine link (`7751c92f`).
- 7.3.0-25 (`9e644d8c`) has the link. linux#7028 (open) reports that on the J714s the first stream
  then hangs with config 8 when `ispane-j714s.afpp` is installed, and remaps 8 to 7. Do not update
  this Mac's kernel without checking that first.
- `aurora-camera-denoise` with M5 models: already merged as ubuntu-aurora#12. Nothing to send.

## Repeat the work

- Selection code: `otool -arch arm64e -tV /usr/sbin/appleh16camerad`, search `2226_02XX`.
- macOS settings: open a camera app, then `sudo log show --last 5m --info --debug --predicate
  'process == "kernel" AND subsystem == "com.apple.isp"'`. Category `fw` is the ISP firmware's own log.
- Captures: `ports/camera/compare/camgrab.swift` (macOS) and `v4l2-ctl` (Linux), then
  `ports/camera/compare/measure.py`.
- Logs hold the camera's serial number: do not publish them raw.
