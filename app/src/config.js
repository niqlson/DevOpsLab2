'use strict';

const fs = require('fs');
const path = require('path');

// Allow overriding config path via env var for local development
const CONFIG_PATH = process.env.MYWEBAPP_CONFIG || '/etc/mywebapp/config.json';

let config;

// ── Container / Docker mode ───────────────────────────────────────────────────
// When DB_HOST is set we assume a container environment and build the config
// directly from environment variables (twelve-factor / Docker-friendly).
if (process.env.DB_HOST) {
  config = {
    app: {
      host: process.env.APP_HOST || '0.0.0.0',
      port: parseInt(process.env.APP_PORT || '3000', 10),
    },
    db: {
      host: process.env.DB_HOST,
      port: parseInt(process.env.DB_PORT || '5432', 10),
      database: process.env.DB_NAME || 'mywebapp',
      user: process.env.DB_USER || 'mywebapp',
      password: process.env.DB_PASSWORD || '',
    },
  };
  console.log('[config] Loaded configuration from environment variables (container mode)');
} else {
  // ── File-based config (VM / bare-metal deployment) ──────────────────────────
  try {
    const raw = fs.readFileSync(CONFIG_PATH, 'utf8');
    config = JSON.parse(raw);
  } catch (err) {
    console.error(`[config] Failed to load config from ${CONFIG_PATH}: ${err.message}`);
    console.error('[config] Hint: set MYWEBAPP_CONFIG env var to point to a config file for local dev,');
    console.error('[config]       or set DB_HOST to enable container/environment-variable mode.');
    process.exit(1);
  }
}

// Validate required fields
const required = [
  ['app', 'host'],
  ['app', 'port'],
  ['db', 'host'],
  ['db', 'port'],
  ['db', 'database'],
  ['db', 'user'],
  ['db', 'password'],
];
for (const [section, key] of required) {
  if (!config[section] || config[section][key] === undefined) {
    console.error(`[config] Missing required field: ${section}.${key}`);
    process.exit(1);
  }
}

module.exports = config;
