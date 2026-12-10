#!/usr/bin/env bash
# Oracle Cloud (Ubuntu 22.04/24.04) uchun to'liq sozlash skripti.
# Ishlatish:  sudo bash deploy/oracle-setup.sh
#
# Nima qiladi:
#   1. Node.js 24, git, Caddy (HTTPS) o'rnatadi
#   2. Kodni /opt/texnoqurilma ga yuklaydi
#   3. .env va admin parolini yaratadi
#   4. systemd xizmatini yoqadi (doim ishlaydi, qayta ishga tushadi)
#   5. https://<server-ip>.sslip.io uchun bepul Let's Encrypt sertifikat oladi
#   6. 80/443 portlarini ochadi
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/zbeszbes12-cell/e-commerse.git}"
APP_DIR="${APP_DIR:-/opt/texnoqurilma}"
APP_USER="${APP_USER:-ubuntu}"
PORT="${PORT:-3000}"
ADMIN_EMAIL="${ADMIN_EMAIL:-admin@texnoqurilma.uz}"

log() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31mXATO: %s\033[0m\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "sudo bilan ishga tushiring: sudo bash deploy/oracle-setup.sh"
id "$APP_USER" >/dev/null 2>&1 || die "$APP_USER foydalanuvchisi topilmadi"

export DEBIAN_FRONTEND=noninteractive
log "Tizim paketlari yangilanmoqda..."
apt-get update -y
apt-get install -y curl ca-certificates git tar openssl ufw gnupg

log "Node.js 24 tekshirilmoqda..."
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
if [ "${NODE_MAJOR:-0}" -lt 22 ]; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get install -y nodejs
fi
node -v

log "Kod yuklanmoqda: $APP_DIR"
if [ -d "$APP_DIR/.git" ]; then
  git -C "$APP_DIR" fetch --all --prune
  git -C "$APP_DIR" reset --hard origin/main
else
  mkdir -p "$(dirname "$APP_DIR")"
  git clone --depth 1 "$REPO_URL" "$APP_DIR"
fi
mkdir -p "$APP_DIR/data/uploads"
chown -R "$APP_USER:$APP_USER" "$APP_DIR"

log "Server manzili aniqlanmoqda..."
IP="$(curl -4 -fsS --max-time 10 https://api.ipify.org || true)"
[ -n "$IP" ] || IP="$(curl -4 -fsS --max-time 10 https://ifconfig.me || true)"
DOMAIN="${DOMAIN:-${IP:-}.sslip.io}"
[ "$DOMAIN" != ".sslip.io" ] || die "Tashqi IP aniqlanmadi. Qo'lda: DOMAIN=example.com sudo -E bash deploy/oracle-setup.sh"

if [ ! -f "$APP_DIR/.env" ]; then
  log ".env va admin paroli yaratilmoqda..."
  ADMIN_PW="$(openssl rand -base64 18 | tr -d '/+=' | cut -c1-16)"
  cat > "$APP_DIR/.env" <<EOF
PORT=$PORT
BASE_URL=https://$DOMAIN
TRUST_PROXY=1
ADMIN_EMAIL=$ADMIN_EMAIL
ADMIN_PASSWORD=$ADMIN_PW
SEED_DEMO=0
PAYMENT_MODE=test
EOF
  printf '%s\n' "$ADMIN_PW" > "$APP_DIR/.admin-password.txt"
  chown "$APP_USER:$APP_USER" "$APP_DIR/.env" "$APP_DIR/.admin-password.txt"
  chmod 600 "$APP_DIR/.env" "$APP_DIR/.admin-password.txt"
else
  log ".env allaqachon bor — o'zgartirilmadi"
  # BASE_URL eski IP'ga qolib ketmasin
  sed -i "s#^BASE_URL=.*#BASE_URL=https://$DOMAIN#" "$APP_DIR/.env"
fi
ADMIN_PW="$(grep '^ADMIN_PASSWORD=' "$APP_DIR/.env" | cut -d= -f2-)"

log "systemd xizmati sozlanmoqda..."
cat > /etc/systemd/system/texnoqurilma.service <<EOF
[Unit]
Description=Texnoqurilma onlayn do'kon
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=$APP_USER
WorkingDirectory=$APP_DIR
EnvironmentFile=$APP_DIR/.env
ExecStart=/usr/bin/node --disable-warning=ExperimentalWarning server.js
Restart=always
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ReadWritePaths=$APP_DIR/data

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable texnoqurilma
systemctl restart texnoqurilma

log "Caddy (bepul HTTPS) o'rnatilmoqda..."
if ! command -v caddy >/dev/null 2>&1; then
  if ! apt-get install -y caddy; then
    curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' \
      | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
    curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' \
      > /etc/apt/sources.list.d/caddy-stable.list
    apt-get update -y
    apt-get install -y caddy
  fi
fi
cat > /etc/caddy/Caddyfile <<EOF
{
	email $ADMIN_EMAIL
}

$DOMAIN {
	encode zstd gzip
	reverse_proxy 127.0.0.1:$PORT
}
EOF
systemctl enable caddy
systemctl restart caddy

log "Firewall (22/80/443) ochilmoqda..."
ufw allow 22/tcp >/dev/null 2>&1 || true
ufw allow 80/tcp >/dev/null 2>&1 || true
ufw allow 443/tcp >/dev/null 2>&1 || true
ufw --force enable >/dev/null 2>&1 || true
# Oracle Ubuntu obrazlarida ba'zan iptables REJECT qoidasi bo'ladi
iptables -I INPUT 1 -p tcp --dport 80 -j ACCEPT 2>/dev/null || true
iptables -I INPUT 1 -p tcp --dport 443 -j ACCEPT 2>/dev/null || true

log "Tekshiruv..."
sleep 3
curl -fsS "http://127.0.0.1:$PORT/healthz" && echo
printf '\n'
printf '============================================================\n'
printf '  SAYT TAYYOR\n'
printf '  Manzil : https://%s\n' "$DOMAIN"
printf '  Admin  : https://%s/admin\n' "$DOMAIN"
printf '  Email  : %s\n' "$ADMIN_EMAIL"
printf '  Parol  : %s\n' "$ADMIN_PW"
printf '============================================================\n'
printf "HTTPS sertifikati 1-2 daqiqada tayyor bo'ladi.\n"
printf "Agar ochilmasa: Oracle VCN > Security List > 80 va 443 (0.0.0.0/0) qo'shilganini tekshiring.\n"
printf 'Loglar: journalctl -u texnoqurilma -n 50  |  journalctl -u caddy -n 50\n\n'
