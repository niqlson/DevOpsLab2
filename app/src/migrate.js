'use strict';

/**
 * Database migration script.
 *
 * Connects to PostgreSQL and creates all tables/indexes needed by mywebapp.
 * Safe to run on an empty DB or on an existing DB from a previous version —
 * all statements use IF NOT EXISTS.
 *
 * Usage (standalone):  node src/migrate.js
 * Called by systemd:   ExecStartPre=/usr/bin/node /opt/mywebapp/src/migrate.js
 */

const { Client } = require('pg');
const config = require('./config');

async function migrate() {
  const client = new Client({
    host: config.db.host,
    port: config.db.port,
    database: config.db.database,
    user: config.db.user,
    password: config.db.password,
  });

  try {
    await client.connect();
    console.log('[migrate] Connected to PostgreSQL');

    // ── items table ────────────────────────────────────────────────────────
    await client.query(`
      CREATE TABLE IF NOT EXISTS items (
        id         SERIAL PRIMARY KEY,
        name       VARCHAR(255) NOT NULL,
        quantity   INTEGER      NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ  NOT NULL DEFAULT NOW()
      )
    `);
    console.log('[migrate] Table "items" OK');

    // ── index on created_at for ordered listing ────────────────────────────
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_items_created_at
        ON items (created_at DESC)
    `);
    console.log('[migrate] Index "idx_items_created_at" OK');

    console.log('[migrate] All migrations applied successfully.');
  } catch (err) {
    console.error('[migrate] Migration failed:', err.message);
    process.exit(1);
  } finally {
    await client.end();
  }
}

migrate();
