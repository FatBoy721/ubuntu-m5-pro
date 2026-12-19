#!/bin/sh
# Enroll Aura Stage 1 into the new "Ubuntu" stub (installer README manual path).
D="${DATA:-/Volumes/Ubuntu - Data}"; V="${STUB:-/Volumes/Ubuntu}"
F="$D/aura-boot-ubuntu-padded.macho"; G="${GROUP:?set GROUP to the stub volume group UUID}"
[ -d "$V" ] || diskutil mount "${STUB_UUID:-Ubuntu}"
[ -f "$F" ] || diskutil mount "$G"
[ -d "${PREVIOUS:-/Volumes/Macintosh HD}" ] || true
back() { echo; echo ">> Putting the previous startup disk back as the default startup disk"; bless --setBoot --mount "${PREVIOUS:-/Volumes/Macintosh HD}"; }
echo ">> Step 1 of 3: select the Ubuntu stub"
bless --setBoot --mount "$V" || { echo "FAILED at step 1. Take a photo of this screen."; exit 1; }
echo ">> Step 2 of 3: allow it to boot Linux (asks for your Mac username and password)"
if ! bputil -nc -v "$G"; then
  echo "FAILED at step 2. If it says pairing / 17: shut down, hold power, Options, run this again."
  echo "(Ubuntu stays selected so the next Options boot is the right Recovery.)"; exit 1
fi
echo ">> Step 3 of 3: install the startup file (can take a few minutes, don't touch it)"
if ! kmutil configure-boot -c "$F" -v "$V" --compress; then back; echo "FAILED at step 3. Take a photo of this screen."; exit 1; fi
back
echo; echo "ALL DONE. Type: reboot"
