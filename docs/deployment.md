# Deployment Guide — mywebapp

## Base Virtual Machine

Use an **official Ubuntu 22.04 LTS (Jammy Jellyfish)** server image.

| Source | URL |
|--------|-----|
| Ubuntu Cloud Images (QCOW2 for KVM/QEMU) | https://cloud-images.ubuntu.com/jammy/current/ |
| Ubuntu ISO (for VirtualBox / VMware) | https://releases.ubuntu.com/22.04/ |

**Recommended image:** `ubuntu-22.04-live-server-amd64.iso`  
Or for cloud/Vagrant use: `ubuntu/jammy64` (Vagrant box).

---

## VM Resource Requirements

| Resource | Minimum | Recommended |
|----------|---------|-------------|
| CPU | 1 vCPU | 2 vCPUs |
| RAM | 512 MB | 1 GB |
| Disk | 8 GB | 20 GB |
| Network | 1 NIC (NAT + Host-only) | same |

**Disk partitioning:** default layout is fine (no special partitioning needed).  
**Special settings at OS install:** none required.

---

## Initial VM Access

After Ubuntu installation, log in with the default user:

| Method | Command |
|--------|---------|
| Console | type at VM terminal |
| SSH | `ssh ubuntu@<vm-ip>` |

**Default credentials:** username `ubuntu`, password set during installation (or SSH key if using cloud-init).

> After running `deploy/install.sh`, the default `ubuntu` user will be **locked**. Use `student`, `teacher`, or `operator` instead.

---

## Running the Automation Script

### 1. Clone the repository onto the VM

```bash
# From inside the VM
git clone https://github.com/<your-username>/devops-lab1.git
cd devops-lab1
```

### 2. Run the install script as root

```bash
sudo bash deploy/install.sh
```

The script will:
- Install Node.js 20, PostgreSQL, Nginx
- Create users `student`, `teacher`, `app`, `operator`
- Set up the PostgreSQL database with a randomly generated password
- Write `/etc/mywebapp/config.json`
- Deploy the app to `/opt/mywebapp`
- Install and start `mywebapp.socket` + `mywebapp.service`
- Configure Nginx
- Create `/home/student/gradebook`
- Lock the `ubuntu` default user

### 3. Verify the deployment

```bash
# Service status
systemctl status mywebapp.socket
systemctl status mywebapp

# Health endpoints (direct to app, bypass Nginx)
curl http://127.0.0.1:3000/health/alive   # → 200 OK
curl http://127.0.0.1:3000/health/ready   # → 200 OK

# Through Nginx (exposed endpoints)
curl http://localhost/                          # HTML endpoint list
curl http://localhost/items                     # empty JSON array []

# Create a test item
curl -X POST http://localhost/items \
  -H "Content-Type: application/json" \
  -d '{"name":"Test Item","quantity":1}'

curl http://localhost/items                     # [{"id":1,"name":"Test Item"}]
curl http://localhost/items/1                   # full detail

# Verify /health is blocked by Nginx (should return 404)
curl -o /dev/null -sw "%{http_code}" http://localhost/health/alive   # → 404

# Application logs
journalctl -u mywebapp -n 30

# Nginx access log
tail -20 /var/log/nginx/mywebapp_access.log
```

---

## User Accounts (after install)

| User | Password | Shell | Notes |
|------|----------|-------|-------|
| `student` | set during OS install | `/bin/bash` | sudo access |
| `teacher` | `12345678` | `/bin/bash` | sudo access; **must change password on first login** |
| `operator` | `12345678` | `/bin/bash` | limited sudo only; **must change password on first login** |
| `app` | — | `/usr/sbin/nologin` | service account; cannot log in |
| `ubuntu` | **locked** | `/usr/sbin/nologin` | default user, disabled after install |

### Logging in as teacher

```bash
ssh teacher@<vm-ip>
# You will be prompted to change the password immediately
```

### What operator can do with sudo

```bash
sudo systemctl start mywebapp
sudo systemctl stop mywebapp
sudo systemctl restart mywebapp
sudo systemctl status mywebapp
sudo systemctl reload nginx
```

---

## Key File Locations

| File / Directory | Purpose |
|------------------|---------|
| `/opt/mywebapp/` | Application source and node_modules |
| `/etc/mywebapp/config.json` | Runtime config (DB credentials, port) |
| `/etc/systemd/system/mywebapp.service` | systemd service unit |
| `/etc/systemd/system/mywebapp.socket` | systemd socket unit (socket activation) |
| `/etc/nginx/sites-available/mywebapp` | Nginx site config |
| `/etc/sudoers.d/operator` | Restricted sudo rules for operator |
| `/home/student/gradebook` | Student number (`17`) |
| `/var/log/nginx/mywebapp_access.log` | Nginx access log |

---

## Checking systemd Socket Activation

Socket activation means systemd creates the TCP socket (`127.0.0.1:3000`) **before** the service starts, and passes it to the Node.js process via `LISTEN_FDS=1`. To verify:

```bash
# The socket should be in LISTEN state
ss -tlnp | grep 3000

# Stop the service but keep the socket — the socket stays open
sudo systemctl stop mywebapp
ss -tlnp | grep 3000   # socket still there, owned by systemd

# Start the service — it picks up the existing socket
sudo systemctl start mywebapp
```

---

## Updating the Application

```bash
# Pull new code
cd ~/devops-lab1
git pull

# Re-run the install script (idempotent)
sudo bash deploy/install.sh
```

Or manually:

```bash
sudo rsync -a app/ /opt/mywebapp/
sudo chown -R app:app /opt/mywebapp
cd /opt/mywebapp && sudo -u app npm install --omit=dev
sudo systemctl restart mywebapp
```
