#!/bin/bash
# Run as root in the container after all rebuilds.
set -euo pipefail
cd /work/ubuntu-aurora
until grep -q REBUILD2-DONE /work/status.txt; do sleep 30; done
exec > /work/image.log 2>&1
# local test image: no firefox (owner skipped), no mesa-aurora-fex-guest (amd64-only build)
cp scripts/build-image /work/build-image.orig
sed -i -e 's/ mesa-aurora-fex-guest$//' -e 's/ mesa-aurora-fex-guest / /' -e 's/gnome-extensions-app firefox gnome-backgrounds/gnome-extensions-app gnome-backgrounds/' scripts/build-image
diff /work/build-image.orig scripts/build-image || true
cp packages/aurora-archive-keyring/keys/development.asc /work/ 2>/dev/null || true
rm -rf out/repository
su builder -c "cd /work/ubuntu-aurora && GNUPGHOME=\$PWD/cache/dev-signing/gnupg python3 scripts/sign-repository.py --packages out/packages --output out/repository --channel testing"
AURORA_ARCHIVE_KEY=$PWD/packages/aurora-archive-keyring/keys/development.asc scripts/build-image ubuntu-gnome out/repository testing
echo "IMAGE-EXIT=$?"
ls -la out/ out/ubuntu-gnome-installer
