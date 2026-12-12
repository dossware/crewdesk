# crewdesk-browser: headless Chromium for workspace agents (browser_* tools).
# Build from this directory:
#   docker build -t crewdesk-browser .
# The image ships Chromium for the same Playwright version as playwright-core below.
FROM mcr.microsoft.com/playwright:v1.64.1-noble
WORKDIR /app
RUN npm init -y >/dev/null \
  && npm install --omit=dev --no-audit --no-fund playwright-core@1.64.1 \
  && npm cache clean --force
COPY server.mjs ./server.mjs
LABEL org.opencontainers.image.title="crewdesk-browser" \
  org.opencontainers.image.description="Headless Chromium for crewdesk workspace agents" \
  org.opencontainers.image.licenses="PolyForm-Noncommercial-1.0.0"
ENV BROWSER_BRIDGE_PORT=3102
EXPOSE 3102
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e 'fetch("http://127.0.0.1:3102/health").then(r=>process.exit(r.ok?0:1),()=>process.exit(1))'
CMD ["node", "server.mjs"]
