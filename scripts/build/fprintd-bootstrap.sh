#!/bin/bash
set -euo pipefail
cd /work/ubuntu-aurora
d=$(mktemp -d); mkdir -p $d/DEBIAN
cat > $d/DEBIAN/control <<C
Package: fprintd-aurora-bootstrap-placeholder
Version: 1
Architecture: all
Maintainer: local build <root@localhost>
Provides: fprintd-aurora-no-enroll-gc (= 1)
Description: temporary build-only placeholder to break the libfprint/fprintd cycle
C
dpkg-deb --build $d out/packages/fprintd-aurora-bootstrap-placeholder_1_all.deb
echo "$(date +%T) START R fprintd (placeholder)" >> /work/status.txt
if scripts/build-package fprintd > /work/logs/fprintd.rebuild2.log 2>&1; then r=OK; else r=FAIL; fi
rm -f out/packages/fprintd-aurora-bootstrap-placeholder_1_all.deb
echo "$(date +%T) $r fprintd (placeholder rebuild)" >> /work/status.txt
ls out/packages/ | grep -E "^fprintd.*deb$|placeholder" || true
