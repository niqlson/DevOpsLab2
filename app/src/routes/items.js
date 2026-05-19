'use strict';

const { Router } = require('express');
const pool = require('../db');

const router = Router();

// ── helpers ───────────────────────────────────────────────────────────────────

/** Escape special HTML characters to prevent XSS in plain HTML responses. */
function esc(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Decide response format based on the Accept header.
 * Returns 'html' if the client prefers text/html, otherwise 'json'.
 */
function getFormat(req) {
  const best = req.accepts(['text/html', 'application/json']);
  return best === 'text/html' ? 'html' : 'json';
}

// ── GET /items ────────────────────────────────────────────────────────────────

/**
 * List all inventory items — returns id and name only.
 * HTML: table with ID / Name columns.
 * JSON: array of { id, name }.
 */
router.get('/', async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, name FROM items ORDER BY id ASC'
    );

    if (getFormat(req) === 'html') {
      let rows_html = rows
        .map((r) => `<tr><td>${esc(r.id)}</td><td>${esc(r.name)}</td></tr>`)
        .join('\n');

      return res.status(200).type('text/html').send(`<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Inventory Items</title></head>
<body>
<h1>Inventory Items</h1>
<table border="1" cellpadding="4">
  <thead><tr><th>ID</th><th>Name</th></tr></thead>
  <tbody>${rows_html}</tbody>
</table>
<p><a href="/">Back to home</a></p>
</body>
</html>`);
    }

    res.status(200).json(rows);
  } catch (err) {
    console.error('[GET /items]', err.message);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ── POST /items ───────────────────────────────────────────────────────────────

/**
 * Create a new inventory item.
 * Body (JSON or form-encoded): { name: string, quantity: number }
 * Returns the created item.
 */
router.post('/', async (req, res) => {
  const { name, quantity } = req.body;

  if (!name || typeof name !== 'string' || name.trim() === '') {
    return res.status(400).json({ error: 'Field "name" is required and must be a non-empty string.' });
  }
  const qty = parseInt(quantity, 10);
  if (isNaN(qty) || qty < 0) {
    return res.status(400).json({ error: 'Field "quantity" is required and must be a non-negative integer.' });
  }

  try {
    const { rows } = await pool.query(
      'INSERT INTO items (name, quantity) VALUES ($1, $2) RETURNING *',
      [name.trim(), qty]
    );
    const item = rows[0];

    if (getFormat(req) === 'html') {
      return res.status(201).type('text/html').send(`<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Item Created</title></head>
<body>
<h1>Item Created</h1>
<table border="1" cellpadding="4">
  <tr><th>ID</th><td>${esc(item.id)}</td></tr>
  <tr><th>Name</th><td>${esc(item.name)}</td></tr>
  <tr><th>Quantity</th><td>${esc(item.quantity)}</td></tr>
  <tr><th>Created At</th><td>${esc(item.created_at)}</td></tr>
</table>
<p><a href="/items">Back to list</a></p>
</body>
</html>`);
    }

    res.status(201).json(item);
  } catch (err) {
    console.error('[POST /items]', err.message);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ── GET /items/:id ────────────────────────────────────────────────────────────

/**
 * Get full details for a single item.
 * Returns id, name, quantity, created_at.
 */
router.get('/:id', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id) || id < 1) {
    return res.status(400).json({ error: 'Invalid item id — must be a positive integer.' });
  }

  try {
    const { rows } = await pool.query(
      'SELECT id, name, quantity, created_at FROM items WHERE id = $1',
      [id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: `Item with id ${id} not found.` });
    }

    const item = rows[0];

    if (getFormat(req) === 'html') {
      return res.status(200).type('text/html').send(`<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Item #${esc(item.id)}</title></head>
<body>
<h1>Item #${esc(item.id)}</h1>
<table border="1" cellpadding="4">
  <tr><th>ID</th><td>${esc(item.id)}</td></tr>
  <tr><th>Name</th><td>${esc(item.name)}</td></tr>
  <tr><th>Quantity</th><td>${esc(item.quantity)}</td></tr>
  <tr><th>Created At</th><td>${esc(item.created_at)}</td></tr>
</table>
<p><a href="/items">Back to list</a></p>
</body>
</html>`);
    }

    res.status(200).json(item);
  } catch (err) {
    console.error(`[GET /items/${req.params.id}]`, err.message);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
