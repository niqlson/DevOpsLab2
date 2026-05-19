'use strict';

const express = require('express');
const config  = require('./config');
const healthRouter = require('./routes/health');
const itemsRouter  = require('./routes/items');

const app = express();

// ── Middleware ────────────────────────────────────────────────────────────────
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// Simple request logger
app.use((req, _res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
  next();
});

// ── Routes ────────────────────────────────────────────────────────────────────

/**
 * GET /
 * Root endpoint — HTML only.
 * Lists all business-logic API endpoints.
 */
app.get('/', (_req, res) => {
  res.status(200).type('text/html').send(`<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Simple Inventory Service</title></head>
<body>
<h1>Simple Inventory Service</h1>
<p>A lightweight REST API for tracking inventory items.</p>
<h2>Business Logic Endpoints</h2>
<table border="1" cellpadding="6">
  <thead>
    <tr><th>Method</th><th>Path</th><th>Description</th></tr>
  </thead>
  <tbody>
    <tr><td>GET</td><td><a href="/items">/items</a></td><td>List all items (id, name)</td></tr>
    <tr><td>POST</td><td>/items</td><td>Create a new item (body: name, quantity)</td></tr>
    <tr><td>GET</td><td>/items/:id</td><td>Get item details (id, name, quantity, created_at)</td></tr>
  </tbody>
</table>
<h2>Health Endpoints</h2>
<table border="1" cellpadding="6">
  <thead>
    <tr><th>Method</th><th>Path</th><th>Description</th></tr>
  </thead>
  <tbody>
    <tr><td>GET</td><td><a href="/health/alive">/health/alive</a></td><td>Liveness — always 200 OK</td></tr>
    <tr><td>GET</td><td><a href="/health/ready">/health/ready</a></td><td>Readiness — 200 if DB is reachable</td></tr>
  </tbody>
</table>
</body>
</html>`);
});

app.use('/health', healthRouter);
app.use('/items',  itemsRouter);

// 404 catch-all
app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// ── Server startup ────────────────────────────────────────────────────────────

/**
 * systemd socket activation:
 *   When systemd passes a pre-created socket, LISTEN_FDS is set to "1"
 *   and the socket fd is 3 (SD_LISTEN_FDS_START).
 *   We call server.listen({ fd: 3 }) to accept the handover.
 *
 * Regular startup (dev / no systemd):
 *   Listen on config.app.host:config.app.port.
 */
const LISTEN_FDS = parseInt(process.env.LISTEN_FDS || '0', 10);
const SD_LISTEN_FDS_START = 3;

const server = app.listen(
  LISTEN_FDS > 0
    ? { fd: SD_LISTEN_FDS_START }
    : { host: config.app.host, port: config.app.port },
  () => {
    if (LISTEN_FDS > 0) {
      console.log('[app] mywebapp started — using systemd socket (fd=3)');
    } else {
      console.log(`[app] mywebapp started — listening on ${config.app.host}:${config.app.port}`);
    }
  }
);

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('[app] SIGTERM received — shutting down gracefully');
  server.close(() => {
    console.log('[app] HTTP server closed');
    process.exit(0);
  });
});
