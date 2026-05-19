'use strict';

const { Router } = require('express');
const pool = require('../db');

const router = Router();

/**
 * GET /health/alive
 * Liveness probe — always returns 200 OK.
 * Does NOT check DB; just confirms the process is running.
 */
router.get('/alive', (_req, res) => {
  res.status(200).type('text/plain').send('OK');
});

/**
 * GET /health/ready
 * Readiness probe — returns 200 OK if the DB is reachable, otherwise 500.
 */
router.get('/ready', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.status(200).type('text/plain').send('OK');
  } catch (err) {
    res.status(500).type('text/plain').send(`Database unavailable: ${err.message}`);
  }
});

module.exports = router;
