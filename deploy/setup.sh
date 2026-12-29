#!/usr/bin/env bash
# Prepares a fresh Ubuntu server. Safe to run again.
# Usage: sudo bash setup.sh <hostname> <repository url>
set -euo pipefail
SITE="$1"; REPO="$2"; HERE="$(cd "$(dirname "$0")" && pwd)"
export DEBIAN_FRONTEND=noninteractive

# Small servers need swap to install packages.
if [ ! -f /swapfile ]; then
  fallocate -l 1G /swapfile; chmod 600 /swapfile; mkswap /swapfile; swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

apt-get update -q; apt-get install -yq curl git gnupg ca-certificates iptables-persistent
install -d -m 755 /etc/apt/keyrings
curl -fsSL https://deb.nodesource.com/gpgkey/nodesource.gpg.key | gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_24.x nodistro main" > /etc/apt/sources.list.d/nodesource.list
curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor --yes -o /etc/apt/keyrings/caddy.gpg
echo "deb [signed-by=/etc/apt/keyrings/caddy.gpg] https://dl.cloudsmith.io/public/caddy/stable/deb/debian any-version main" > /etc/apt/sources.list.d/caddy.list
chmod 644 /etc/apt/keyrings/*.gpg
apt-get update -q; apt-get install -yq nodejs caddy

# Oracle's Ubuntu image blocks everything except SSH.
for port in 80 443; do
  iptables -C INPUT -p tcp --dport $port -j ACCEPT 2>/dev/null || iptables -I INPUT 1 -p tcp --dport $port -j ACCEPT
done
netfilter-persistent save

# The app can write only its data. The deployer can write only the code.
id bidbuild &>/dev/null || useradd --system --home /var/lib/bidbuild --shell /usr/sbin/nologin bidbuild
id bidbuild-deploy &>/dev/null || useradd --system --home /opt/bidbuild --shell /usr/sbin/nologin bidbuild-deploy
install -d -o bidbuild -g bidbuild -m 700 /var/lib/bidbuild
install -d -o bidbuild-deploy -g bidbuild-deploy -m 755 /opt/bidbuild /opt/bidbuild/releases
install -m 755 "$HERE/deploy.sh" /usr/local/bin/bidbuild-deploy
echo "REPO=$REPO" > /etc/bidbuild-deploy.env
echo 'bidbuild-deploy ALL=(root) NOPASSWD: /usr/bin/systemctl restart bidbuild.service' > /etc/sudoers.d/bidbuild
chmod 440 /etc/sudoers.d/bidbuild; visudo -cf /etc/sudoers.d/bidbuild
install -m 644 "$HERE"/*.service "$HERE"/*.timer /etc/systemd/system/
sed "s/{{SITE}}/$SITE/" "$HERE/Caddyfile" > /etc/caddy/Caddyfile

systemctl daemon-reload
systemctl enable bidbuild.service
systemctl enable --now bidbuild-deploy.timer
systemctl restart caddy
