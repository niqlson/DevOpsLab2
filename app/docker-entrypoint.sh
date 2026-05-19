#!/bin/sh
# docker-entrypoint.sh
# Runs DB migration then hands off to the application.
# Using "exec" replaces this shell with the node process so that SIGTERM
# from Docker is delivered directly to Node (PID 1 → graceful shutdown).
set -e

echo "[entrypoint] Running database migration…"
node src/migrate.js

echo "[entrypoint] Starting mywebapp…"
exec node src/index.js
