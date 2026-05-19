#!/usr/bin/env bash
# deploy/install.sh — Single entry point for automated deployment of mywebapp.
#
# Usage (run as root or with sudo):
#   sudo bash deploy/install.sh
#
# What this script does:
#   1. Install required packages (Node.js 20, PostgreSQL, Nginx)
#   2. Create system users (student, teacher, app, operator)
#   3. Create PostgreSQL role and database
#   4. Generate /etc/mywebapp/config.json with a random DB password
#   5. Deploy app files to /opt/mywebapp and run npm install
#   6. Install & enable systemd socket + service
#   7. Configure and restart Nginx
#   8. Create /home/student/gradebook containing "17"
#   9. Lock the default VM user (ubuntu / vagrant)

set -euo pipefail

# ── Paths ─────────────────────────────────────────────────────────────────────
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(dirname "$SCRIPT_DIR")"
TEMPLATES="$SCRIPT_DIR/templates"
APP_SRC="$REPO_ROOT/app"

APP_DEST="/opt/mywebapp"
APP_USER="app"
CONFIG_DIR="/etc/mywebapp"
CONFIG_FILE="$CONFIG_DIR/config.json"
DB_NAME="mywebapp"
DB_USER="mywebapp"

# ── Helpers ───────────────────────────────────────────────────────────────────
log()  { echo -e "\n\033[1;34m[$(date '+%H:%M:%S')] $*\033[0m"; }
ok()   { echo -e "\033[1;32m  ✔ $*\033[0m"; }
warn() { echo -e "\033[1;33m  ⚠ $*\033[0m"; }

require_root() {
  if [[ $EUID -ne 0 ]]; then
    echo "ERROR: This script must be run as root (use sudo)." >&2
    exit 1
  fi
}
require_root

# ── 1. Install packages ───────────────────────────────────────────────────────
log "Step 1 — Installing packages"
export DEBIAN_FRONTEND=noninteractive

# Add NodeSource repository for Node.js 20.x (LTS)
if ! command -v node &>/dev/null || [[ "$(node --version | cut -d. -f1 | tr -d 'v')" -lt 18 ]]; then
  log "  Installing Node.js 20.x from NodeSource..."
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
fi

apt-get update -qq
apt-get install -y \
  nodejs \
  postgresql \
  postgresql-client \
  nginx \
  openssl
ok "Packages installed"

# ── 2. Create users ───────────────────────────────────────────────────────────
log "Step 2 — Creating users"

create_user_if_missing() {
  local username="$1"; shift
  if id "$username" &>/dev/null; then
    warn "User '$username' already exists — skipping creation"
  else
    useradd "$@" "$username"
    ok "Created user: $username"
  fi
}

# student — admin (sudo group)
create_user_if_missing student -m -s /bin/bash
usermod -aG sudo student

# teacher — admin (sudo group), must change password on first login
create_user_if_missing teacher -m -s /bin/bash
usermod -aG sudo teacher
echo "teacher:12345678" | chpasswd
chage -d 0 teacher          # force password change on next login
ok "teacher: password=12345678, must change on first login"

# app — system service account (no login shell, no home needed)
create_user_if_missing "$APP_USER" -r -s /usr/sbin/nologin -d "$APP_DEST"

# operator — limited sudo, must change password on first login
create_user_if_missing operator -m -s /bin/bash
echo "operator:12345678" | chpasswd
chage -d 0 operator         # force password change on next login
ok "operator: password=12345678, must change on first login"

# Configure restricted sudo for operator
install -m 440 "$TEMPLATES/sudoers-operator" /etc/sudoers.d/operator
visudo -c -f /etc/sudoers.d/operator
ok "sudoers configured for operator"

# ── 3. Create database ────────────────────────────────────────────────────────
log "Step 3 — Setting up PostgreSQL"
systemctl start postgresql
systemctl enable postgresql

# Generate a strong random password for the DB user
DB_PASSWORD="$(openssl rand -base64 32 | tr -d '/+=' | cut -c1-32)"

# Create role if it doesn't exist
if sudo -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='$DB_USER'" | grep -q 1; then
  warn "PostgreSQL role '$DB_USER' already exists — updating password"
  sudo -u postgres psql -c "ALTER ROLE $DB_USER WITH PASSWORD '$DB_PASSWORD';"
else
  sudo -u postgres psql -c "CREATE ROLE $DB_USER WITH LOGIN PASSWORD '$DB_PASSWORD';"
  ok "Created PostgreSQL role: $DB_USER"
fi

# Create database if it doesn't exist
if sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='$DB_NAME'" | grep -q 1; then
  warn "Database '$DB_NAME' already exists — skipping"
else
  sudo -u postgres psql -c "CREATE DATABASE $DB_NAME OWNER $DB_USER;"
  ok "Created database: $DB_NAME"
fi

# ── 4. Generate configuration files ──────────────────────────────────────────
log "Step 4 — Generating configuration"
mkdir -p "$CONFIG_DIR"

# Substitute __DB_PASSWORD__ placeholder in the template
sed "s/__DB_PASSWORD__/$DB_PASSWORD/" "$TEMPLATES/config.json.template" > "$CONFIG_FILE"

# Config is owned by root but readable by the app user
chown root:"$APP_USER" "$CONFIG_FILE"
chmod 640 "$CONFIG_FILE"
ok "Config written to $CONFIG_FILE"

# Deploy application files
mkdir -p "$APP_DEST"
rsync -a --delete "$APP_SRC/" "$APP_DEST/"
chown -R "$APP_USER":"$APP_USER" "$APP_DEST"
ok "App files deployed to $APP_DEST"

# Install Node.js production dependencies
cd "$APP_DEST"
npm install --omit=dev --prefer-offline 2>&1 | tail -5
chown -R "$APP_USER":"$APP_USER" "$APP_DEST/node_modules"
ok "npm dependencies installed"

# ── 5. Install systemd service ────────────────────────────────────────────────
log "Step 5 — Installing systemd units"
install -m 644 "$TEMPLATES/mywebapp.socket"  /etc/systemd/system/mywebapp.socket
install -m 644 "$TEMPLATES/mywebapp.service" /etc/systemd/system/mywebapp.service
systemctl daemon-reload
systemctl enable mywebapp.socket
systemctl enable mywebapp
ok "systemd units installed and enabled"

# ── 6. Start the service ──────────────────────────────────────────────────────
log "Step 6 — Starting mywebapp"
systemctl start mywebapp.socket
# Give the socket a moment, then start the service (it will run migration first)
sleep 1
systemctl restart mywebapp
sleep 3

if systemctl is-active --quiet mywebapp; then
  ok "mywebapp is running"
else
  warn "mywebapp did not start cleanly; check: journalctl -u mywebapp -n 50"
fi

# ── 7. Configure Nginx ────────────────────────────────────────────────────────
log "Step 7 — Configuring Nginx"
install -m 644 "$TEMPLATES/nginx-mywebapp.conf" /etc/nginx/sites-available/mywebapp
ln -sf /etc/nginx/sites-available/mywebapp /etc/nginx/sites-enabled/mywebapp
# Remove default Nginx placeholder site
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl enable nginx
systemctl restart nginx
ok "Nginx configured and restarted"

# ── 8. Create gradebook ───────────────────────────────────────────────────────
log "Step 8 — Creating gradebook"
echo "17" > /home/student/gradebook
chown student:student /home/student/gradebook
chmod 644 /home/student/gradebook
ok "Created /home/student/gradebook"

# ── 9. Lock the default VM user ───────────────────────────────────────────────
log "Step 9 — Locking default VM user"
for default_user in ubuntu vagrant debian; do
  if id "$default_user" &>/dev/null 2>&1; then
    usermod -L "$default_user"
    usermod -s /usr/sbin/nologin "$default_user"
    ok "Locked default user: $default_user"
  fi
done

# ── Done ──────────────────────────────────────────────────────────────────────
log "Installation complete!"
echo ""
echo "  App:      http://localhost/           (via Nginx)"
echo "  Direct:   http://127.0.0.1:3000/      (bypasses Nginx)"
echo "  Health:   curl http://127.0.0.1:3000/health/ready"
echo ""
echo "  Users:    student (sudo), teacher (sudo, change pw), operator (limited sudo)"
echo "  Config:   $CONFIG_FILE"
echo "  Logs:     journalctl -u mywebapp -f"
echo "            tail -f /var/log/nginx/mywebapp_access.log"
echo ""
