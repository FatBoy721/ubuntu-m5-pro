set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq mmdebstrap sbuild uidmap dpkg-dev apt-utils git python3 ubuntu-keyring debian-archive-keyring \
  btrfs-progs dosfstools e2fsprogs fdisk udev gnupg gpgv curl zstd sudo ca-certificates devscripts >/dev/null
id builder >/dev/null 2>&1 || useradd -m -s /bin/bash builder
grep -q '^builder:' /etc/subuid || echo 'builder:100000:65536' >> /etc/subuid
grep -q '^builder:' /etc/subgid || echo 'builder:100000:65536' >> /etc/subgid
echo 'builder ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/builder
chown builder:builder /work
su builder -c 'cd /work && { [ -d ubuntu-aurora ] || git clone -q https://github.com/aurora-silicon/ubuntu-aurora; } && cd ubuntu-aurora && git log --oneline -1 && python3 scripts/recipe.py check 2>&1 | tail -3'
