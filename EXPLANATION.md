# Variant Explanation — DevOps Lab 1 (N = 17)

## Variant Calculations

| Formula | Calculation | Result |
|---------|-------------|--------|
| V2 = (N % 2) + 1 | (17 % 2) + 1 = 1 + 1 | **V2 = 2** |
| V3 = (N % 3) + 1 | (17 % 3) + 1 = 2 + 1 | **V3 = 3** |
| V5 = (N % 5) + 1 | (17 % 5) + 1 = 2 + 1 | **V5 = 3** |

---

## What Each Variant Means

### V2 = 2 → Configuration + Database

- **Configuration method**: Config file at `/etc/mywebapp/config.json`
  - The app reads all settings (host, port, DB credentials) from this JSON file.
  - Path can be overridden via `MYWEBAPP_CONFIG` environment variable (for local dev).
- **Database**: **PostgreSQL** (listening on `127.0.0.1:5432`)

### V3 = 3 → Application Theme: Simple Inventory

The web app is a **Simple Inventory** — an equipment tracking service.

**Data model — `items` table:**

| Field | Type | Description |
|-------|------|-------------|
| id | SERIAL PRIMARY KEY | Auto-generated ID |
| name | VARCHAR(255) | Item name |
| quantity | INTEGER | Item count |
| created_at | TIMESTAMPTZ | Creation timestamp |

**Business logic API endpoints:**

| Method | Path | Description | Request body |
|--------|------|-------------|--------------|
| GET | `/items` | List all items — returns `id`, `name` | — |
| POST | `/items` | Create a new inventory item | `{ "name": "...", "quantity": N }` |
| GET | `/items/:id` | Full item detail — `id`, `name`, `quantity`, `created_at` | — |

All business endpoints respond with **HTML** if `Accept: text/html`, or **JSON** if `Accept: application/json`.

### V5 = 3 → Application Port: 3000

The web app listens on `127.0.0.1:3000` (localhost only).

---

## Full System Architecture

```
Internet
   │
   ▼
nginx  (0.0.0.0:80)   ← reverse proxy, access logging, exposes only / and /items
   │
   ▼
mywebapp  (127.0.0.1:3000)   ← Node.js Express app, runs as user `app`
   │                            socket-activated by systemd
   ▼
PostgreSQL  (127.0.0.1:5432)  ← accessible only from localhost
```

---

## What Needs to Be Built — Checklist

### 1. Web Application (Node.js / Express)

- [ ] **Root endpoint** `GET /` — HTML only, lists all API endpoints
- [ ] **Health: alive** `GET /health/alive` — always returns HTTP 200 "OK"
- [ ] **Health: ready** `GET /health/ready` — HTTP 200 if DB connected, HTTP 500 otherwise
- [ ] **List items** `GET /items` — returns `id`, `name` for all items
- [ ] **Create item** `POST /items` — accepts `name`, `quantity`; creates DB record
- [ ] **Item detail** `GET /items/:id` — returns `id`, `name`, `quantity`, `created_at`
- [ ] Accept-based response: JSON vs plain HTML (no JS, no CSS; lists in `<table>`)
- [ ] **DB migration script** — creates `items` table and index if not exists

### 2. PostgreSQL Database

- [ ] Database name: `mywebapp`
- [ ] DB user: `mywebapp` (password in config file)
- [ ] Accessible only on `127.0.0.1:5432` (default PostgreSQL behavior)
- [ ] Table: `items` with columns `id`, `name`, `quantity`, `created_at`

### 3. Nginx Reverse Proxy

- [ ] Listens on `0.0.0.0:80`
- [ ] Proxies to `127.0.0.1:3000`
- [ ] **Exposes only**: `/` (root) and `/items` (all sub-paths)
- [ ] **Blocks**: `/health/*` and anything else (returns 404)
- [ ] Writes access log

### 4. systemd Service + Socket Activation

- [ ] Socket unit: `/etc/systemd/system/mywebapp.socket` — pre-creates TCP socket on `127.0.0.1:3000`
- [ ] Service unit: `/etc/systemd/system/mywebapp.service`
  - Runs as user `app`
  - `ExecStartPre` runs the DB migration
  - `ExecStart` starts the Node.js app
  - Restarts on failure
  - Picks up socket via `LISTEN_FDS` environment variable (socket activation)

### 5. System Users

| User | Purpose | Rights |
|------|---------|--------|
| `student` | Your working user | `sudo` group (full admin) |
| `teacher` | Grader account | `sudo` group; initial password `12345678`; **forced change on first login** |
| `app` | Service account for mywebapp | System user, no shell, no login |
| `operator` | App operations | Restricted `sudo` — only: start/stop/restart/status mywebapp + reload nginx; initial password `12345678`; **forced change on first login** |

### 6. Automation Script (`deploy/install.sh`)

Single entry point that:
1. Installs packages (Node.js 20, PostgreSQL, Nginx)
2. Creates all four users with correct settings
3. Creates the `mywebapp` PostgreSQL role and database
4. Generates `/etc/mywebapp/config.json` with a random DB password
5. Deploys app to `/opt/mywebapp`, runs `npm install`
6. Installs and enables systemd socket + service
7. Configures Nginx
8. Creates `/home/student/gradebook` containing `17`
9. Locks the default VM user (e.g. `ubuntu`)

### 7. Git Repository

- [ ] Public repository with logical commit history
- [ ] `README.md` as documentation entry point
- [ ] `/docs` directory with additional docs
- [ ] `.gitignore`

---

## Key File Paths (Summary)

| File | Purpose |
|------|---------|
| `/etc/mywebapp/config.json` | App config (host, port, DB creds) |
| `/opt/mywebapp/` | Application source files |
| `/etc/systemd/system/mywebapp.service` | systemd service unit |
| `/etc/systemd/system/mywebapp.socket` | systemd socket unit |
| `/etc/nginx/sites-available/mywebapp` | Nginx site config |
| `/etc/sudoers.d/operator` | Restricted sudo for operator |
| `/home/student/gradebook` | File containing `17` |
