# DevOps Lab 2 — Containerization: What You Need to Do

> Student N = 17. This document explains every task in Lab 2 and maps them to the files in this repo.

---

## Big picture

Lab 2 has **two parts**:

| Part | Deliverable |
|------|------------|
| **Research** | A written report (Google Docs / Word / web page) documenting experiments with Python and Golang projects |
| **Practical** | `docker-compose.yml` in *this* repo that containerizes the three Lab 1 services |

---

## Part 1 — Research

All experiments work with **external** repos (not this one). You run the experiments, measure results, and write them up in your report.

### 1.1 Python Application

Repo: `https://github.com/KPI-FICT-MTSD/lab-03-starter-project-python`

#### Step 1 — Naive Dockerfile, measure baseline

Write a Dockerfile that copies everything first and then installs deps:

```dockerfile
FROM python:3.13-bookworm
WORKDIR /app
COPY . .
RUN pip install -r requirements.txt
CMD ["python", "-m", "uvicorn", "spaceship.app:app", "--host", "0.0.0.0"]
```

Measure (use `time` and `docker images`):
- `time docker build -t spaceship:v1 .`  → build time
- `docker images spaceship:v1 --format '{{.Size}}'`  → image size

#### Step 2 — Modify a source file, rebuild, measure again

Change something in `spaceship/app.py` or `build/index.html` (add a comment, print your name, anything).  
Rebuild and measure again. **Expected outcome:** because deps are copied alongside the code, pip must re-run even though `requirements.txt` didn't change.

#### Step 3 — Optimized Dockerfile (good layer order)

Rewrite to copy deps first:

```dockerfile
FROM python:3.13-bookworm
WORKDIR /app
COPY requirements.txt ./          # ← only this file first
RUN pip install -r requirements.txt
COPY . .                          # ← source comes last
CMD ["python", "-m", "uvicorn", "spaceship.app:app", "--host", "0.0.0.0"]
```

Repeat the "change a source file → rebuild" test. **Expected outcome:** pip layer is cached; rebuild is fast.

Compare:
- Rebuild time (naive) vs rebuild time (optimized) after a source change

#### Step 4 — Alpine base image

Swap the base to `python:3.13-alpine`:

```dockerfile
FROM python:3.13-alpine
WORKDIR /app
COPY requirements.txt ./
RUN pip install -r requirements.txt
COPY . .
CMD ["python", "-m", "uvicorn", "spaceship.app:app", "--host", "0.0.0.0"]
```

Measure and compare image size (alpine vs bookworm/debian).  
Note: some pure-Python packages are fine on alpine; C extensions (like numpy) may need extra build tools.

#### Step 5 — Add numpy, compare alpine vs debian

Add `numpy` to `requirements.txt` and add this endpoint to `spaceship/routers/api.py`:

```python
import numpy as np
from fastapi import APIRouter

router = APIRouter()

@router.get("/matrix-multiply")
def matrix_multiply():
    a = np.random.rand(10, 10).tolist()
    b = np.random.rand(10, 10).tolist()
    product = np.dot(a, b).tolist()
    return {"matrix_a": a, "matrix_b": b, "product": product}
```

Build with both `python:3.13-alpine` and `python:3.13-bookworm`. Measure:
- Build time for each
- Final image size for each

On alpine, numpy requires a C compiler (`apk add gcc musl-dev python3-dev`), which makes the image bigger and the build slower. That's the point of the experiment.

---

### 1.2 Musl (Alpine) vs glibc (Debian) — DNS Behaviour

This experiment demonstrates a real-world incompatibility between musl libc (Alpine) and glibc (Debian/Ubuntu) around DNS search-domain expansion.

```bash
# 1. Create an isolated Docker network
docker network create dns-lab

# 2. Start a dnsmasq DNS server that resolves "myservice.internal.corp → 10.0.0.50"
docker run --rm -it --name dns-server --network dns-lab \
  alpine sh -c "
    apk add dnsmasq &&
    echo 'address=/myservice.internal.corp/10.0.0.50' > /etc/dnsmasq.conf &&
    dnsmasq -k --log-queries --log-facility=-"

# 3. (new terminal) Resolve from Ubuntu — glibc resolver
docker run --rm --network dns-lab \
  --dns=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' dns-server) \
  --dns-search="corp" \
  ubuntu:latest getent hosts myservice.internal

# 4. (new terminal) Resolve from Alpine — musl resolver
docker run --rm --network dns-lab \
  --dns=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' dns-server) \
  --dns-search="corp" \
  alpine:latest getent hosts myservice.internal
```

**What to look for:**
- Ubuntu (glibc): performs NDOTS search — tries `myservice.internal.corp` → resolves ✔
- Alpine (musl): does NOT expand search domains the same way → may fail to resolve

Watch the dnsmasq logs (step 2 terminal) to see which queries are actually sent.

**In your report:** explain *why* the behaviour differs (musl vs glibc resolver implementation) and what real-world problems this can cause (e.g., service discovery in a mixed-OS cluster).

---

### 1.3 Golang Application — Multi-stage Builds

Repo: `https://github.com/comsys-kpi-ua/deploy.lab-containers-starter-project-golang`

#### Step 1 — Single-stage image (everything in one container)

```dockerfile
FROM golang:1.22-bookworm
WORKDIR /app
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN go build -o server .
CMD ["./server"]
```

Measure image size. Inspect the image:
```bash
docker run --rm spaceship-go:single ls -lh /usr/local/go   # entire Go toolchain is in the image
```
Ask yourself: do we really need the compiler, source cache, and build tools at runtime?

#### Step 2 — Multi-stage build with `scratch`

```dockerfile
# Stage 1: build
FROM golang:1.22-bookworm AS builder
WORKDIR /app
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -o server .

# Stage 2: minimal runtime
FROM scratch
COPY --from=builder /app/server /server
ENTRYPOINT ["/server"]
```

`scratch` is literally an empty image. Only the compiled binary is in the final image — no shell, no OS, nothing else.

Measure the size. Note the downsides: you can't `docker exec … sh` into it because there is no shell.

#### Step 3 — Multi-stage with `distroless`

```dockerfile
FROM golang:1.22-bookworm AS builder
WORKDIR /app
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -o server .

FROM gcr.io/distroless/static-debian12
COPY --from=builder /app/server /server
ENTRYPOINT ["/server"]
```

`distroless` adds CA certificates, timezone data, and a nobody user over scratch — still tiny, but more production-friendly than scratch.

Compare:
| Variant | Image size | Can exec sh? | Notes |
|---------|-----------|-------------|-------|
| Single-stage | ~1 GB | yes | full toolchain inside |
| scratch | ~5 MB | no | bare binary only |
| distroless | ~10 MB | no (use `debug` tag for troubleshooting) | adds TLS certs, non-root user |

---

## Part 2 — Practical: Docker Compose for Lab 1 Services

**This is already done in this repo.**

Architecture (same as Lab 1, now in containers):

```
Internet
   │
   ▼ port 80
nginx  (nginx:1.25-alpine, isolated network only)
   │
   ▼ app:3000  (container-internal only, NOT published)
mywebapp  (Node.js/Express, built from ./app/Dockerfile)
   │
   ▼ db:5432  (container-internal only, NOT published)
PostgreSQL  (postgres:16-alpine)
```

### Requirements checklist

| Requirement | How it is met |
|-------------|---------------|
| 3 services: web app, nginx, database | `app`, `nginx`, `db` services in `docker-compose.yml` |
| Separate network (not default) | `mywebapp-net` bridge network; `networks:` key on every service |
| DB data survives container restart | Named volume `db_data` mounted at `/var/lib/postgresql/data` |
| DB data survives `docker compose down` | Named volumes are not removed unless `-v` flag is passed |
| DB data survives system reboot | Volume data stored on host filesystem by Docker engine |
| App waits for DB | `depends_on: db: condition: service_healthy` + `healthcheck` on db |
| Migrations run automatically | `docker-entrypoint.sh` runs `node src/migrate.js` before the server |

### How to run

```bash
# 1. Copy environment file and set your password
cp .env.example .env
# edit .env — change POSTGRES_PASSWORD

# 2. Start all services (builds the app image on first run)
docker compose up -d

# 3. Verify
curl http://localhost/             # HTML index page
curl http://localhost/items        # JSON list (empty at first)

# Create an item
curl -X POST http://localhost/items \
  -H "Content-Type: application/json" \
  -d '{"name": "Laptop", "quantity": 3}'

# 4. Confirm data survives a restart
docker compose restart
curl http://localhost/items        # item should still be there

# 5. Confirm data survives a full down + up (without -v)
docker compose down
docker compose up -d
curl http://localhost/items        # item should still be there
```

### Key files added for Lab 2

| File | Purpose |
|------|---------|
| `docker-compose.yml` | Orchestrates all 3 services |
| `app/Dockerfile` | Optimized image (layer-cache-aware, alpine, non-root user) |
| `app/Dockerfile.naive` | Unoptimized image for Lab 2 comparison experiment |
| `app/docker-entrypoint.sh` | Runs migration then starts the server |
| `app/.dockerignore` | Keeps node_modules out of the build context |
| `nginx/nginx.conf` | Docker-specific nginx config (upstream = `app:3000`) |
| `.env.example` | Template for environment variables |

---

## Report Structure Suggestion

1. **Introduction** — what you containerized and why
2. **Python experiment** — tables with build times and image sizes for each step
3. **Musl vs glibc DNS** — screenshots / log output, explanation
4. **Golang multi-stage** — size comparison table, pros/cons of scratch vs distroless
5. **Practical: Docker Compose** — architecture diagram, describe the compose file, show that data persists
6. **Conclusions & recommendations** — when to use alpine, when to use distroless, layer ordering rules, etc.

> **Remember from the lab brief:** no filler phrases. Show actual numbers, actual commands, actual logs.
