# ══════════════════════════════════════════════════════════════════════════════
# Dockerfile — mywebapp (OPTIMIZED, layer-cache-aware)
# Lab 2 research note: this is the "good" Dockerfile for layer comparison.
# ══════════════════════════════════════════════════════════════════════════════
FROM node:18-alpine

# ── Security: run as a dedicated non-root user ────────────────────────────────
RUN addgroup -S mywebapp && adduser -S mywebapp -G mywebapp

WORKDIR /app

# ── Layer 1: dependency manifests (changes rarely → stays cached) ─────────────
# Copy only package.json + package-lock.json first.
# As long as dependencies don't change, Docker reuses the cached npm ci layer
# even when source files change.
COPY package*.json ./

# ── Layer 2: install production dependencies (cached unless deps change) ───────
RUN npm ci --only=production

# ── Layer 3: application source (changes frequently → placed last) ─────────────
COPY src/ ./src/
COPY docker-entrypoint.sh ./docker-entrypoint.sh
RUN chmod +x docker-entrypoint.sh && chown -R mywebapp:mywebapp /app

USER mywebapp

EXPOSE 3000

# Liveness check — mirrors /health/alive endpoint
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s \
  CMD wget -qO- http://localhost:3000/health/alive || exit 1

# Run migration then start the server
ENTRYPOINT ["./docker-entrypoint.sh"]
