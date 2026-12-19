#!/bin/bash
# Build every ubuntu-aurora recipe level by level, minus the ones the GNOME test image does not need.
cd /work/ubuntu-aurora
SKIP=" aurora-steam-native docker.io-app fex-emu kinfocenter ksystemstats kwin mesa-aurora-fex-guest omarchy-ane-tools "
[ -d cache/dev-signing/gnupg ] || scripts/dev-signing-key > /work/devkey.log 2>&1
mkdir -p /work/logs
python3 -c 'import json;[print(i," ".join(m["name"] for m in l)) for i,l in enumerate(json.load(open("/work/levels.json")))]' > /work/levels.txt
while read -r lvl names; do
  for n in $names; do
    [[ $SKIP == *" $n "* ]] && { echo "$(date +%T) SKIP $n" >> /work/status.txt; continue; }
    grep -q " OK $n\$" /work/status.txt 2>/dev/null && continue
    echo "$(date +%T) START L$lvl $n" >> /work/status.txt
    if scripts/build-package "$n" > /work/logs/$n.log 2>&1; then r=OK; else r=FAIL; fi
    echo "$(date +%T) $r $n" >> /work/status.txt
  done
done < /work/levels.txt
echo "$(date +%T) ALL-DONE" >> /work/status.txt
