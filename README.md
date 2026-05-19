# DevOps Lab 1 — Simple Inventory Service

> Розгортання Web-сервісу з автоматизацією  
> Student number: **N = 17**

---

## Variant Calculations

| Formula | Calculation | Result | Meaning |
|---------|-------------|--------|---------|
| V2 = (N % 2) + 1 | (17 % 2) + 1 | **2** | Config file + PostgreSQL |
| V3 = (N % 3) + 1 | (17 % 3) + 1 | **3** | Simple Inventory app |
| V5 = (N % 5) + 1 | (17 % 5) + 1 | **3** | Port 3000 |

**Individual task description:**
- **App:** Simple Inventory — equipment tracking service
- **Database:** PostgreSQL (127.0.0.1:5432)
- **Config:** JSON file at `/etc/mywebapp/config.json`
- **App port:** 3000 (127.0.0.1 only)
- **Nginx:** reverse proxy on port 80

---

## System Architecture

```
Internet
   │
   ▼
nginx  (0.0.0.0:80)
   │  exposes: GET /, GET /items, POST /items, GET /items/:id
   ▼
mywebapp  (127.0.0.1:3000, Node.js / Express)
   │  runs as user "app", socket-activated by systemd
   ▼
PostgreSQL  (127.0.0.1:5432)
   └─ database: mywebapp, table: items
```

---

## Web Application

### Purpose

**mywebapp** is a lightweight REST API for tracking inventory items. Each item has a name and a quantity. The service persists data in PostgreSQL and supports both JSON and HTML responses.

### Data Model

**Table `items`:**

| Column | Type | Description |
|--------|------|-------------|
| `id` | SERIAL PK | Auto-increment ID |
| `name` | VARCHAR(255) | Item name |
| `quantity` | INTEGER | Stock count |
| `created_at` | TIMESTAMPTZ | Creation timestamp |

### API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/` | Root — HTML list of all endpoints |
| `GET` | `/items` | List all items (`id`, `name`) |
| `POST` | `/items` | Create item (body: `name`, `quantity`) |
| `GET` | `/items/:id` | Item details (`id`, `name`, `quantity`, `created_at`) |
| `GET` | `/health/alive` | Liveness probe — always 200 |
| `GET` | `/health/ready` | Readiness probe — 200 if DB ok |

All business-logic endpoints respond with **HTML** if `Accept: text/html`, or **JSON** otherwise.  
See [docs/api.md](docs/api.md) for the full API reference.

---

## Development Setup

### Prerequisites

- Node.js ≥ 18
- PostgreSQL 14+
- A copy of the config file

### Local config file

Create `app/config.dev.json`:

```json
{
  "app": {
    "host": "127.0.0.1",
    "port": 3000
  },
  "db": {
    "host": "127.0.0.1",
    "port": 5432,
    "database": "mywebapp_dev",
    "user": "mywebapp",
    "password": "devpassword"
  }
}
```

Set up the local database:

```bash
sudo -u postgres psql -c "CREATE ROLE mywebapp WITH LOGIN PASSWORD 'devpassword';"
sudo -u postgres psql -c "CREATE DATABASE mywebapp_dev OWNER mywebapp;"
```

### Install dependencies

```bash
cd app
npm install
```

### Run migrations

```bash
cd app
MYWEBAPP_CONFIG=config.dev.json npm run migrate
```

### Start the server

```bash
cd app
npm run dev
# → [app] mywebapp started — listening on 127.0.0.1:3000
```

---

## Running with Docker Compose (Lab 2)

The easiest way to run the whole stack locally — no VM required.

### Prerequisites

- Docker 24+
- Docker Compose v2 (`docker compose version`)

### Start

```bash
# 1. Create your local env file and set a real password
cp .env.example .env
# edit .env — at minimum change POSTGRES_PASSWORD

# 2. Build the app image and start all three services
docker compose up -d

# 3. Verify everything is running
docker compose ps
curl http://localhost/             # root HTML page
curl http://localhost/items        # JSON item list
```

### Common commands

```bash
docker compose logs -f             # tail all service logs
docker compose logs -f app         # tail only the app
docker compose restart app         # restart one service
docker compose down                # stop services (db data preserved)
docker compose down -v             # stop + wipe the database volume
docker compose build --no-cache app  # full image rebuild
```

### Data persistence

PostgreSQL data lives in the Docker named volume `db_data`.  
It survives `docker compose down`, container removal, and system reboots.  
Only `docker compose down -v` wipes it.

```bash
# Confirm data survives a restart
curl -X POST http://localhost/items \
  -H "Content-Type: application/json" \
  -d '{"name": "Widget", "quantity": 42}'

docker compose down && docker compose up -d
curl http://localhost/items    # Widget should still be there
```

---

## VM Deployment (Lab 1 — bare-metal)

See [docs/deployment.md](docs/deployment.md) for the full deployment guide.

**Quick start:**

```bash
# On the VM, as root
git clone https://github.com/<your-username>/devops-lab1.git
cd devops-lab1
sudo bash deploy/install.sh
```

**Verify:**

```bash
curl http://localhost/items                   # through Nginx
curl http://127.0.0.1:3000/health/ready       # direct
journalctl -u mywebapp -f                     # logs
```

---

## Repository Structure

```
.
├── app/                          Node.js application
│   ├── package.json
│   ├── Dockerfile                Optimized image (Lab 2)
│   ├── Dockerfile.naive          Unoptimized image for comparison (Lab 2)
│   ├── docker-entrypoint.sh      Runs migrate then starts server (Lab 2)
│   ├── .dockerignore
│   └── src/
│       ├── index.js              Entry point, socket activation
│       ├── config.js             Config loader (file + env-var mode)
│       ├── db.js                 PostgreSQL pool
│       ├── migrate.js            DB migration script
│       └── routes/
│           ├── health.js         /health/alive, /health/ready
│           └── items.js          /items CRUD
├── nginx/
│   └── nginx.conf                Docker-specific nginx config (Lab 2)
├── deploy/                       VM deployment automation (Lab 1)
│   ├── install.sh                ← single entry point
│   └── templates/
│       ├── config.json.template
│       ├── mywebapp.service
│       ├── mywebapp.socket
│       ├── nginx-mywebapp.conf
│       └── sudoers-operator
├── docs/
│   ├── api.md                    Full API reference
│   └── deployment.md             VM deployment & operations guide
├── docker-compose.yml            Compose file for all 3 services (Lab 2)
├── .env.example                  Environment variable template (Lab 2)
├── EXPLANATION.md                Variant breakdown (N=17)
├── OVERVIEW.md                   Lab 2 task breakdown & research guide
└── README.md                     ← you are here
```

---

## Useful Commands

```bash
# Service management (as operator via sudo, or student/teacher)
sudo systemctl status mywebapp
sudo systemctl restart mywebapp
sudo systemctl reload nginx

# Logs
journalctl -u mywebapp -n 50 --no-pager
tail -f /var/log/nginx/mywebapp_access.log

# Config
cat /etc/mywebapp/config.json

# Database
sudo -u postgres psql mywebapp -c "SELECT * FROM items;"
```
