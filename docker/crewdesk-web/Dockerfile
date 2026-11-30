# crewdesk-web: the account service and the browser client (apps/auth-api), self-hosted.
# Build from the repository root:
#   docker build -f docker/crewdesk-web/Dockerfile -t crewdesk-web .
# The Worker runs in workerd through `wrangler dev --local`; D1, R2 and Durable Objects are kept on
# disk in /data. See docker/crewdesk-web/entrypoint.sh for the settings.

FROM docker.io/oven/bun:1.4.4 AS bun

# Vite has to run on Node (it fails to load the config under Bun), so the build uses Node with Bun
# copied in for the install.
FROM docker.io/library/node:24-bookworm-slim AS build
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /src
COPY . .
RUN bun install --frozen-lockfile --ignore-scripts
ENV NODE_OPTIONS=--max-old-space-size=6144 CREWDESK_SELF_HOSTED=true
RUN cd apps/auth-api && node ../../node_modules/vite/bin/vite.js build

FROM docker.io/library/node:24-bookworm-slim
WORKDIR /app
# wrangler brings workerd; keep the version in step with the root package catalog.
RUN npm install --omit=dev --no-audit --no-fund --no-save wrangler@4.152.0 \
  && npm cache clean --force
COPY --from=build /src/apps/auth-api/dist ./dist
COPY --from=build /src/apps/auth-api/migrations ./migrations
COPY docker/crewdesk-web/entrypoint.sh docker/crewdesk-web/generate-ticket-keys.mjs docker/crewdesk-web/cron.mjs ./
RUN mkdir -p /data && chown node:node /data /app/dist/server
LABEL org.opencontainers.image.title="crewdesk-web" \
  org.opencontainers.image.description="crewdesk account service and browser client (self-hosted OpenBot auth-api)" \
  org.opencontainers.image.licenses="PolyForm-Noncommercial-1.0.0"
ENV PORT=3100 CREWDESK_APP_DIR=/app CREWDESK_DATA_DIR=/data WRANGLER_SEND_METRICS=false
USER node
VOLUME ["/data"]
EXPOSE 3100
HEALTHCHECK --interval=15s --timeout=5s --start-period=60s --retries=5 \
  CMD node -e 'fetch("http://127.0.0.1:"+(process.env.PORT||3100)+"/health/live").then(r=>process.exit(r.ok?0:1),()=>process.exit(1))'
ENTRYPOINT ["sh", "/app/entrypoint.sh"]
