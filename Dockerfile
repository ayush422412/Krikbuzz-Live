FROM node:24-bookworm-slim AS client-build
WORKDIR /build/client
COPY client/package*.json ./
RUN npm ci
COPY client/ ./
ENV VITE_API_BASE_URL=/api
RUN npm run build

FROM node:24-bookworm-slim AS server-build
WORKDIR /build/server
COPY server/package*.json ./
RUN npm ci
COPY server/ ./
RUN npm run build && npm prune --omit=dev

FROM caddy:2 AS caddy
FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends redis-server ca-certificates util-linux \
    && rm -rf /var/lib/apt/lists/*
COPY --from=caddy /usr/bin/caddy /usr/bin/caddy
WORKDIR /app/server
COPY --from=server-build /build/server/dist ./dist
COPY --from=server-build /build/server/node_modules ./node_modules
COPY --from=server-build /build/server/package.json ./package.json
COPY --from=client-build /build/client/dist /srv
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY deploy/entrypoint.sh /usr/local/bin/krikbuzz-entrypoint
RUN chmod +x /usr/local/bin/krikbuzz-entrypoint
ENV NODE_ENV=production PORT=5000 REDIS_URL=redis://127.0.0.1:6379 \
    IMAGE_DIR=/data/uploads TRUST_PROXY=127.0.0.1 XDG_DATA_HOME=/data XDG_CONFIG_HOME=/config
EXPOSE 80 443 443/udp
ENTRYPOINT ["/usr/local/bin/krikbuzz-entrypoint"]
