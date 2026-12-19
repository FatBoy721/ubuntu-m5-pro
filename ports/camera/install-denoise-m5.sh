#!/bin/bash
# Turn on the Neural Engine noise cleanup for the built-in camera on M5 Macs.
# Ubuntu's aurora-camera-denoise 0.1.0-9 only ships the M4 (H16G) model; upstream
# also has M5 (H17) models. This fetches them and points the user service at them.
set -euo pipefail
D=$HOME/.local/share/aurora-camera-denoise-ane
RAW=https://raw.githubusercontent.com/aurora-silicon/camera-denoise/main/data/ane
for sz in 960x540 640x360 320x240; do
  mkdir -p "$D/h17-$sz"
  for f in generic.bin model.hwx operation.bin procedure.bin text-properties.bin; do
    curl -fsSL -o "$D/h17-$sz/$f" "$RAW/h17-$sz/$f"
  done
done
mkdir -p "$HOME/.config/systemd/user/aurora-camera-denoise.service.d" "$HOME/.config/aurora-camera-denoise"
printf '[Service]\nEnvironment=CDN_ANE_MODEL_DIR=%%h/.local/share/aurora-camera-denoise-ane\n' \
  > "$HOME/.config/systemd/user/aurora-camera-denoise.service.d/h17.conf"
# mode = auto: the low-light stage runs only when noise is high (mode = on looked worse)
printf '[denoise]\nmode = auto\ntemporal = on\ntemporal-backend = auto\nbackend = auto\n' \
  > "$HOME/.config/aurora-camera-denoise/denoise.conf"
systemctl --user daemon-reload
systemctl --user restart aurora-camera-denoise
echo "done; open the camera app and check: journalctl --user -u aurora-camera-denoise | grep 'low light ane'"
