# Builds the React app, then serves it (and proxies /api to the backend) with Caddy.
# Build context is the project root (see docker-compose.yml).

# ---------- stage 1: build the frontend ----------
FROM node:22-alpine AS build
WORKDIR /frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY frontend/ ./
# Empty string = the site and the API share one address, so the app calls relative /api/... URLs
ENV REACT_APP_API_URL=""
RUN npm run build

# ---------- stage 2: Caddy ----------
FROM caddy:2-alpine
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /frontend/build /srv
