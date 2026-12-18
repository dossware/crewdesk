// Entry point: `bun src/server.ts`. See docs/API.md for the environment variables.

import { createApp } from "./app";
import { isLoopbackHost, loadConfig } from "./config";

const config = loadConfig();
const { api, store } = await createApp(config);

if (!isLoopbackHost(config.host) && config.apiToken === null) {
  // Fail closed: never expose the API unauthenticated beyond loopback.
  console.error(
    `[crewdesk] refusing to listen on ${config.host} without API_TOKEN: set API_TOKEN (>=16 chars) or bind HOST to 127.0.0.1`,
  );
  process.exit(1);
}

const server = Bun.serve({
  hostname: config.host,
  port: config.port,
  maxRequestBodySize: config.maxBodyBytes,
  fetch: (request, server) => api.fetch(request, server.requestIP(request)?.address ?? "unknown"),
});

console.log(
  `[crewdesk] listening on http://${server.hostname}:${server.port} (store: ${store.db.dialect}${
    config.apiToken ? ", bearer auth on" : ""
  })`,
);

async function shutdown(signal: string): Promise<void> {
  console.log(`[crewdesk] ${signal}: closing`);
  await server.stop();
  await store.db.close();
  process.exit(0);
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
