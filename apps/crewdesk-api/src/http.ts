// The HTTP layer: routing, authentication, body parsing, validation and the error shape. It holds
// no SQL; every data operation goes through the Store.

import { createHash, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import type { z } from "zod";
import { camelCaseKeys, DuplicateCaseError, isJsonValue, snakeCaseKeys, toSnakeCase } from "./case";
import type { DataApiConfig } from "./config";
import { ApiError } from "./errors";
import { schemaVersion } from "./migrations";
import * as S from "./schemas";
import type { Store } from "./store";

type Params = { [name: string]: string };
type Handler = (context: RequestContext) => Promise<Response>;

interface RequestContext {
  request: Request;
  url: URL;
  params: Params;
}

interface Route {
  method: string;
  path: string;
  pattern: RegExp;
  names: string[];
  handler: Handler;
}

const API_VERSION = "v1";
const OPENAPI_PATH = new URL("../openapi.yaml", import.meta.url);
const OPENAPI_YAML = readFileSync(OPENAPI_PATH, "utf8");
const OPENAPI_DOCUMENT = Bun.YAML.parse(OPENAPI_YAML);

function json(body: unknown, status = 200): Response {
  const encoded = status === 204 ? null : JSON.stringify(isJsonValue(body) ? snakeCaseKeys(body) : body);
  return new Response(encoded, {
    status,
    headers: status === 204 ? {} : { "content-type": "application/json; charset=utf-8" },
  });
}

function errorResponse(error: ApiError): Response {
  const body: { code: string; message: string; details?: ApiError["details"] } = {
    code: error.code,
    message: error.message,
  };
  if (error.details) body.details = error.details;
  return json({ error: body }, error.status);
}

function validationError(error: z.ZodError, where: "body" | "query"): ApiError {
  const details = error.issues.map((issue) => ({
    path: [where, ...issue.path.map((part) => toSnakeCase(String(part)))].join("."),
    message: issue.message,
  }));
  return new ApiError(400, "validation_failed", `the request ${where} is not valid`, details);
}

function parseWith<T extends z.ZodType>(schema: T, value: unknown, where: "body" | "query"): z.output<T> {
  let normalized: unknown = value;
  try {
    if (isJsonValue(value)) normalized = camelCaseKeys(value);
  } catch (error) {
    if (error instanceof DuplicateCaseError) {
      throw new ApiError(400, "validation_failed", `the request ${where} is not valid`, [
        { path: where, message: error.message },
      ]);
    }
    throw error;
  }
  const result = schema.safeParse(normalized);
  if (!result.success) throw validationError(result.error, where);
  return result.data;
}

function query<T extends z.ZodType>(context: RequestContext, schema: T): z.output<T> {
  return parseWith(schema, Object.fromEntries(context.url.searchParams), "query");
}

function param(context: RequestContext, name: string): string {
  const value = context.params[name];
  if (value === undefined) throw new Error(`route has no parameter ${name}`);
  return value;
}

function tokenDigest(token: string): Buffer {
  return createHash("sha256").update(token).digest();
}

export class DataApi {
  readonly #store: Store;
  readonly #config: DataApiConfig;
  readonly #routes: Route[] = [];
  readonly #tokenDigest: Buffer | null;
  readonly #startedAt = Date.now();

  constructor(store: Store, config: DataApiConfig) {
    this.#store = store;
    this.#config = config;
    this.#tokenDigest = config.apiToken ? tokenDigest(config.apiToken) : null;
    this.#registerRoutes();
  }

  /** Every route as "METHOD /path/{param}", in the spelling of the OpenAPI document. */
  routeList(): string[] {
    return this.#routes.map((route) => `${route.method} ${route.path}`);
  }

  #route(method: string, path: string, handler: Handler): void {
    const names: string[] = [];
    const source = path.replace(/:([a-zA-Z]+)/gu, (_match, name: string) => {
      names.push(name);
      return "([^/]+)";
    });
    const openApiPath = path.replace(/:([a-zA-Z]+)/gu, "{$1}");
    this.#routes.push({ method, path: openApiPath, pattern: new RegExp(`^${source}$`, "u"), names, handler });
  }

  async #body<T extends z.ZodType>(request: Request, schema: T): Promise<z.output<T>> {
    const type = request.headers.get("content-type") ?? "";
    if (!type.toLowerCase().startsWith("application/json")) {
      throw new ApiError(415, "unsupported_media_type", "send the body as application/json");
    }
    const declared = Number(request.headers.get("content-length") ?? "0");
    if (declared > this.#config.maxBodyBytes)
      throw new ApiError(413, "payload_too_large", "the request body is too large");
    const raw = await request.text();
    if (Buffer.byteLength(raw) > this.#config.maxBodyBytes) {
      throw new ApiError(413, "payload_too_large", "the request body is too large");
    }
    let value: unknown;
    try {
      value = JSON.parse(raw);
    } catch {
      throw new ApiError(400, "bad_request", "the request body is not valid JSON");
    }
    return parseWith(schema, value, "body");
  }

  #authorized(request: Request): boolean {
    if (this.#tokenDigest === null) return true;
    const header = request.headers.get("authorization") ?? "";
    const match = /^Bearer\s+(.+)$/iu.exec(header);
    if (!match?.[1]) return false;
    return timingSafeEqual(tokenDigest(match[1].trim()), this.#tokenDigest);
  }

  #withCors(response: Response): Response {
    if (this.#config.corsOrigin === null) return response;
    response.headers.set("access-control-allow-origin", this.#config.corsOrigin);
    response.headers.set("access-control-allow-headers", "authorization, content-type");
    response.headers.set("access-control-allow-methods", "GET, POST, PATCH, PUT, DELETE, OPTIONS");
    response.headers.set("vary", "origin");
    return response;
  }

  /** The fetch handler for Bun.serve. Never throws: every failure becomes the JSON error shape. */
  async fetch(request: Request, clientIp = "unknown"): Promise<Response> {
    return this.#withSecurityHeaders(this.#withCors(await this.#handle(request, clientIp)));
  }

  /** Baseline browser security headers on every response. */
  #withSecurityHeaders(response: Response): Response {
    const h = response.headers;
    h.set("strict-transport-security", "max-age=63072000; includeSubDomains; preload");
    h.set("x-content-type-options", "nosniff");
    h.set("x-frame-options", "DENY");
    h.set("referrer-policy", "strict-origin-when-cross-origin");
    h.set("permissions-policy", "camera=(), microphone=(), geolocation=()");
    if (!h.has("content-security-policy")) {
      const isDocs = (h.get("content-type") ?? "").startsWith("text/html");
      h.set(
        "content-security-policy",
        isDocs
          ? "default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; img-src 'self' data: https:; font-src 'self' data: https://cdn.jsdelivr.net; connect-src 'self' https://cdn.jsdelivr.net; worker-src blob:; frame-ancestors 'none'; base-uri 'self'"
          : "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
      );
    }
    return response;
  }

  /** Failed bearer-token attempts per client in the current window. */
  #authFailures = new Map<string, { count: number; resetAt: number }>();

  #authBlocked(clientIp: string): boolean {
    const entry = this.#authFailures.get(clientIp);
    if (!entry || entry.resetAt <= Date.now()) return false;
    return entry.count >= AUTH_FAILURE_LIMIT;
  }

  #recordAuthFailure(clientIp: string): void {
    const now = Date.now();
    if (this.#authFailures.size > 10_000) {
      for (const [k, v] of this.#authFailures) if (v.resetAt <= now) this.#authFailures.delete(k);
    }
    const entry = this.#authFailures.get(clientIp);
    if (!entry || entry.resetAt <= now)
      this.#authFailures.set(clientIp, { count: 1, resetAt: now + AUTH_FAILURE_WINDOW_MS });
    else entry.count += 1;
  }

  async #handle(request: Request, clientIp: string): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { status: 204 });
    try {
      if (url.pathname.startsWith("/api/") && !this.#authorized(request)) {
        if (this.#authBlocked(clientIp)) {
          console.warn(JSON.stringify({ event: "auth_rate_limited", path: url.pathname, client: clientIp }));
          const response = errorResponse(new ApiError(429, "rate_limited", "too many failed authentication attempts"));
          response.headers.set("retry-after", String(AUTH_FAILURE_WINDOW_MS / 1000));
          return response;
        }
        this.#recordAuthFailure(clientIp);
        // Never log the presented token.
        console.warn(
          JSON.stringify({ event: "auth_failure", method: request.method, path: url.pathname, client: clientIp }),
        );
        const response = errorResponse(new ApiError(401, "unauthorized", "send a valid Authorization: Bearer token"));
        response.headers.set("www-authenticate", 'Bearer realm="crewdesk"');
        return response;
      }
      let pathMatched = false;
      for (const route of this.#routes) {
        const match = route.pattern.exec(url.pathname);
        if (!match) continue;
        pathMatched = true;
        if (route.method !== request.method && !(route.method === "GET" && request.method === "HEAD")) continue;
        const params: Params = {};
        route.names.forEach((name, index) => {
          params[name] = decodeURIComponent(match[index + 1] ?? "");
        });
        return await route.handler({ request, url, params });
      }
      if (pathMatched)
        return errorResponse(new ApiError(405, "method_not_allowed", `${request.method} is not allowed here`));
      return errorResponse(new ApiError(404, "not_found", `no route for ${request.method} ${url.pathname}`));
    } catch (error) {
      if (error instanceof ApiError) return errorResponse(error);
      console.error("[crewdesk] unhandled error", error instanceof Error ? error.message : error);
      return errorResponse(new ApiError(500, "internal", "the server failed to answer this request"));
    }
  }

  #registerRoutes(): void {
    const store = this.#store;
    const v = `/api/${API_VERSION}`;

    // Service ------------------------------------------------------------------------------------
    this.#route("GET", "/healthz", async () => {
      const started = performance.now();
      try {
        await store.db.ping();
        return json({
          status: "ok",
          database: {
            dialect: store.db.dialect,
            reachable: true,
            latencyMs: Math.round((performance.now() - started) * 10) / 10,
            schemaVersion: await schemaVersion(store.db),
          },
          uptimeSeconds: Math.round((Date.now() - this.#startedAt) / 1000),
        });
      } catch (error) {
        console.error("[crewdesk] health check failed", error instanceof Error ? error.message : error);
        return json({ status: "error", database: { dialect: store.db.dialect, reachable: false } }, 503);
      }
    });
    this.#route("GET", "/readyz", async () => {
      try {
        await store.db.ping();
        return json({ status: "ready" });
      } catch {
        return json({ status: "not_ready" }, 503);
      }
    });
    this.#route("GET", "/openapi.yaml", async () => {
      return new Response(OPENAPI_YAML, { headers: { "content-type": "application/yaml; charset=utf-8" } });
    });
    this.#route("GET", "/openapi.json", async () => {
      return new Response(JSON.stringify(OPENAPI_DOCUMENT), {
        headers: { "content-type": "application/json; charset=utf-8" },
      });
    });
    this.#route(
      "GET",
      "/docs",
      async () => new Response(DOCS_HTML, { headers: { "content-type": "text/html; charset=utf-8" } }),
    );
    this.#route("GET", `${v}/stats`, async () => json(await store.stats()));

    // Agents -------------------------------------------------------------------------------------
    this.#route("GET", `${v}/agents`, async (c) => json(await store.listAgents(query(c, S.AgentListQuery))));
    this.#route("POST", `${v}/agents`, async (c) =>
      json(await store.createAgent(await this.#body(c.request, S.AgentCreate)), 201),
    );
    this.#route("GET", `${v}/agents/:agentId`, async (c) => json(await store.getAgent(param(c, "agentId"))));
    this.#route("PATCH", `${v}/agents/:agentId`, async (c) =>
      json(await store.updateAgent(param(c, "agentId"), await this.#body(c.request, S.AgentUpdate))),
    );
    this.#route("DELETE", `${v}/agents/:agentId`, async (c) => {
      await store.deleteAgent(param(c, "agentId"));
      return json(null, 204);
    });

    // Agent tasks --------------------------------------------------------------------------------
    this.#route("GET", `${v}/agents/:agentId/tasks`, async (c) =>
      json(await store.listAgentTasks(param(c, "agentId"), query(c, S.TaskListQuery))),
    );
    this.#route("POST", `${v}/agents/:agentId/tasks`, async (c) =>
      json(await store.createAgentTask(param(c, "agentId"), await this.#body(c.request, S.AgentTaskCreate)), 201),
    );
    this.#route("GET", `${v}/tasks/:taskId`, async (c) => json(await store.getAgentTask(param(c, "taskId"))));
    this.#route("PATCH", `${v}/tasks/:taskId`, async (c) =>
      json(await store.updateAgentTask(param(c, "taskId"), await this.#body(c.request, S.AgentTaskUpdate))),
    );
    this.#route("POST", `${v}/tasks/:taskId/close`, async (c) => json(await store.closeAgentTask(param(c, "taskId"))));
    this.#route("DELETE", `${v}/tasks/:taskId`, async (c) => {
      await store.deleteAgentTask(param(c, "taskId"));
      return json(null, 204);
    });

    // Messages and queues ------------------------------------------------------------------------
    this.#route("POST", `${v}/messages`, async (c) =>
      json({ data: await store.sendMessage(await this.#body(c.request, S.MessageSend)) }, 201),
    );
    this.#route("GET", `${v}/messages/:messageId`, async (c) => json(await store.getMessage(param(c, "messageId"))));
    this.#route("PATCH", `${v}/messages/:messageId`, async (c) =>
      json(await store.updateMessageStatus(param(c, "messageId"), await this.#body(c.request, S.MessageStatusUpdate))),
    );
    this.#route("GET", `${v}/agents/:agentId/messages`, async (c) =>
      json(await store.listAgentMessages(param(c, "agentId"), query(c, S.MessageListQuery))),
    );
    this.#route("GET", `${v}/agents/:agentId/queue`, async (c) => json(await store.queueState(param(c, "agentId"))));
    this.#route("POST", `${v}/agents/:agentId/queue/pause`, async (c) =>
      json(await store.setQueuePaused(param(c, "agentId"), true)),
    );
    this.#route("POST", `${v}/agents/:agentId/queue/resume`, async (c) =>
      json(await store.setQueuePaused(param(c, "agentId"), false)),
    );
    this.#route("POST", `${v}/agents/:agentId/queue/claim`, async (c) => {
      const message = await store.claimNextMessage(param(c, "agentId"));
      return message ? json(message) : json(null, 204);
    });

    // Channels -----------------------------------------------------------------------------------
    this.#route("GET", `${v}/channels`, async (c) => json(await store.listChannels(query(c, S.ChannelListQuery))));
    this.#route("POST", `${v}/channels`, async (c) =>
      json(await store.createChannel(await this.#body(c.request, S.ChannelCreate)), 201),
    );
    this.#route("GET", `${v}/channels/:channelId`, async (c) => json(await store.getChannel(param(c, "channelId"))));
    this.#route("PATCH", `${v}/channels/:channelId`, async (c) =>
      json(await store.updateChannel(param(c, "channelId"), await this.#body(c.request, S.ChannelUpdate))),
    );
    this.#route("DELETE", `${v}/channels/:channelId`, async (c) => {
      await store.deleteChannel(param(c, "channelId"));
      return json(null, 204);
    });
    this.#route("GET", `${v}/channels/:channelId/messages`, async (c) =>
      json(await store.listChannelMessages(param(c, "channelId"), query(c, S.ChannelMessageListQuery))),
    );
    this.#route("POST", `${v}/channels/:channelId/messages`, async (c) =>
      json(
        await store.postChannelMessage(param(c, "channelId"), await this.#body(c.request, S.ChannelMessageCreate)),
        201,
      ),
    );
    this.#route("GET", `${v}/channels/:channelId/tasks`, async (c) =>
      json(await store.listChannelTasks(param(c, "channelId"), query(c, S.ChannelTaskListQuery))),
    );
    this.#route("POST", `${v}/channels/:channelId/tasks`, async (c) =>
      json(await store.createChannelTask(param(c, "channelId"), await this.#body(c.request, S.ChannelTaskCreate)), 201),
    );
    this.#route("PATCH", `${v}/channels/:channelId/tasks/:taskId`, async (c) =>
      json(
        await store.updateChannelTask(
          param(c, "channelId"),
          param(c, "taskId"),
          await this.#body(c.request, S.ChannelTaskUpdate),
        ),
      ),
    );

    // Attachments --------------------------------------------------------------------------------
    this.#route("GET", `${v}/attachments`, async (c) =>
      json(await store.listAttachments(query(c, S.AttachmentListQuery))),
    );
    this.#route("POST", `${v}/attachments`, async (c) =>
      json(await store.createAttachment(await this.#body(c.request, S.AttachmentCreate)), 201),
    );
    this.#route("GET", `${v}/attachments/:attachmentId`, async (c) =>
      json(await store.getAttachment(param(c, "attachmentId"))),
    );
    this.#route("DELETE", `${v}/attachments/:attachmentId`, async (c) => {
      await store.deleteAttachment(param(c, "attachmentId"));
      return json(null, 204);
    });
  }
}

// Scalar renders /openapi.json. It loads @scalar/api-reference from a CDN in the browser; the API
// itself has no runtime dependency on it.
const AUTH_FAILURE_LIMIT = 20;
const AUTH_FAILURE_WINDOW_MS = 60_000;

const DOCS_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>crewdesk API</title>
  </head>
  <body>
    <div id="app"></div>
    <script type="module">
      import { createApiReference } from "https://cdn.jsdelivr.net/npm/@scalar/api-reference@1.85.0/esm.js";
      createApiReference("#app", { url: "/openapi.json" });
    </script>
  </body>
</html>`;
