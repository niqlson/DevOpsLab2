# API Reference — mywebapp (Simple Inventory Service)

Base URL (through Nginx): `http://<vm-ip>/`  
Base URL (direct):        `http://127.0.0.1:3000/`

---

## Root Endpoint

### `GET /`

Returns an HTML page listing all available business-logic endpoints.

**Accept header:** `text/html` only.

**Response `200 OK`:**
```html
<!DOCTYPE html>
<html>...list of endpoints...</html>
```

---

## Business Logic — Inventory Items

### `GET /items`

List all inventory items.  
Returns **id** and **name** fields only (lightweight listing).

**Response format depends on `Accept` header:**

| Accept | Format |
|--------|--------|
| `text/html` | HTML page with a `<table>` |
| `application/json` (default) | JSON array |

**Response `200 OK` — JSON:**
```json
[
  { "id": 1, "name": "Laptop" },
  { "id": 2, "name": "Monitor" }
]
```

**Response `200 OK` — HTML:**
```html
<table border="1">
  <thead><tr><th>ID</th><th>Name</th></tr></thead>
  <tbody>
    <tr><td>1</td><td>Laptop</td></tr>
  </tbody>
</table>
```

---

### `POST /items`

Create a new inventory item.

**Request body** (`application/json` or `application/x-www-form-urlencoded`):

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `name` | string | ✔ | Item name (non-empty) |
| `quantity` | integer ≥ 0 | ✔ | Stock count |

**Example request:**
```bash
curl -X POST http://localhost/items \
  -H "Content-Type: application/json" \
  -d '{"name": "Keyboard", "quantity": 5}'
```

**Response `201 Created` — JSON:**
```json
{
  "id": 3,
  "name": "Keyboard",
  "quantity": 5,
  "created_at": "2026-05-24T10:00:00.000Z"
}
```

**Error responses:**

| Status | Reason |
|--------|--------|
| `400 Bad Request` | Missing or invalid `name` / `quantity` |
| `500 Internal Server Error` | Database error |

---

### `GET /items/:id`

Get full details for a single inventory item.

**Path parameter:** `id` — positive integer.

**Response format depends on `Accept` header** (same as `GET /items`).

**Response `200 OK` — JSON:**
```json
{
  "id": 1,
  "name": "Laptop",
  "quantity": 10,
  "created_at": "2026-05-24T09:00:00.000Z"
}
```

**Error responses:**

| Status | Reason |
|--------|--------|
| `400 Bad Request` | `id` is not a positive integer |
| `404 Not Found` | No item with that id |
| `500 Internal Server Error` | Database error |

---

## Health Endpoints

> These endpoints are **not** exposed through Nginx — they are accessible only from within the VM (direct to port 3000).

### `GET /health/alive`

Liveness probe. Always returns `200 OK`.  
Use to check that the Node.js process is running.

```bash
curl http://127.0.0.1:3000/health/alive
# → 200 OK
```

---

### `GET /health/ready`

Readiness probe. Returns `200 OK` if the database connection is healthy,  
`500 Internal Server Error` with a text description otherwise.

```bash
curl http://127.0.0.1:3000/health/ready
# → 200 OK           (database is up)
# → 500 Database unavailable: connect ECONNREFUSED 127.0.0.1:5432
```

---

## Quick Test Sequence

```bash
# 1. Create some items
curl -s -X POST http://localhost/items \
  -H "Content-Type: application/json" \
  -d '{"name":"Laptop","quantity":10}' | jq

curl -s -X POST http://localhost/items \
  -H "Content-Type: application/json" \
  -d '{"name":"Mouse","quantity":50}' | jq

# 2. List all items (JSON)
curl -s http://localhost/items | jq

# 3. List all items (HTML — open in browser or use curl)
curl -s -H "Accept: text/html" http://localhost/items

# 4. Get item details
curl -s http://localhost/items/1 | jq

# 5. Health check (direct, bypasses Nginx)
curl -s http://127.0.0.1:3000/health/ready
```
