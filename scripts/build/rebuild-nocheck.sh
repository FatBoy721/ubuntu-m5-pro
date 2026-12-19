#!/bin/bash
cd /work/ubuntu-aurora
until grep -q ALL-DONE /work/status.txt; do sleep 30; done
run() { local n=$1; shift; echo "$(date +%T) START R $n $*" >> /work/status.txt
  if env "$@" scripts/build-package "$n" > /work/logs/$n.rebuild.log 2>&1; then r=OK; else r=FAIL; fi
  echo "$(date +%T) $r $n (rebuild)" >> /work/status.txt; }
run aurora-flatpak-gl X=1
run speakerguardd-v2 DEB_BUILD_OPTIONS=nocheck
run libva-v4l2-request DEB_BUILD_OPTIONS=nocheck
run gnome-settings-daemon DEB_BUILD_OPTIONS=nocheck
run fprintd X=1
echo "$(date +%T) REBUILD-DONE" >> /work/status.txt
