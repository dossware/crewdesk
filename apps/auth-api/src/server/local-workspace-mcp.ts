import { type DynamicRecord, isDynamicRecord, isString } from "@openbot/contracts/runtime-values";

export const MCP_TRANSPORTS = ["http", "sse"] as const;
export type McpTransport = (typeof MCP_TRANSPORTS)[number];

export function isMcpTransport(value: unknown): value is McpTransport {
  return typeof value === "string" && MCP_TRANSPORTS.some((item) => item === value);
}

export interface McpToolInfo {
  name: string;
  description: string;
  parameters: DynamicRecord;
}

export class McpError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "McpError";
  }
}

/** The MCP server answered 401/403: it needs OAuth sign-in or a token. */
export class McpAuthError extends McpError {
  readonly wwwAuthenticate: string | null;
  constructor(wwwAuthenticate: string | null) {
    super("The MCP server needs sign-in.");
    this.name = "McpAuthError";
    this.wwwAuthenticate = wwwAuthenticate;
  }
}

export function assertRemoteHttpUrl(value: unknown): string {
  if (!isString(value)) throw new McpError("Enter a URL for the MCP server.");
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new McpError("Enter a valid http or https URL.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new McpError("MCP connectors only support remote HTTP or HTTPS URLs.");
  }
  return url.toString();
}

function authHeaders(headerName: string | undefined, authValue: string | undefined): Headers {
  const headers = new Headers();
  if (!authValue) return headers;
  const name = headerName?.trim() || "Authorization";
  headers.set(name, authValue);
  return headers;
}

function redactError(error: unknown): string {
  const message = error instanceof Error && error.message ? error.message : "The MCP server request failed.";
  return message.replace(/(authorization|api[_-]?key|token|secret|bearer)\s*[:=]\s*\S+/giu, "$1=[redacted]");
}

async function readBody(response: Response): Promise<DynamicRecord | null> {
  const text = await response.text();
  const type = response.headers.get("content-type") ?? "";
  if (type.includes("text/event-stream") || text.startsWith("event:") || text.includes("\ndata:")) {
    return parseSseJson(text);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new McpError("The MCP server returned a response that was not JSON.");
  }
}

function parseSseJson(text: string): DynamicRecord | null {
  const blocks = text.split("\n\n");
  let last: DynamicRecord | null = null;
  for (const block of blocks) {
    const dataLines = block
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .filter((line) => line && line !== "[DONE]");
    if (dataLines.length === 0) continue;
    try {
      last = JSON.parse(dataLines.join("\n"));
    } catch {}
  }
  if (last === null) throw new McpError("The MCP server did not return a JSON message.");
  return last;
}

interface JsonRpc {
  jsonrpc: "2.0";
  id?: number;
  method: string;
  params?: DynamicRecord;
}

interface McpSession {
  url: string;
  transport: McpTransport;
  headerName?: string;
  authValue?: string;
  fetchImpl: (input: string | URL, init?: RequestInit) => Promise<Response>;
  sessionId?: string;
  postUrl: string;
}

async function openSession(options: {
  url: string;
  transport: McpTransport;
  headerName?: string;
  authValue?: string;
  fetchImpl?: (input: string | URL, init?: RequestInit) => Promise<Response>;
}): Promise<McpSession> {
  const fetchImpl = options.fetchImpl ?? ((input: string | URL, init?: RequestInit) => fetch(input, init));
  const url = assertRemoteHttpUrl(options.url);
  const session: McpSession = {
    url,
    transport: options.transport,
    headerName: options.headerName,
    authValue: options.authValue,
    fetchImpl,
    postUrl: url,
  };
  if (options.transport === "sse") {
    session.postUrl = await openSseEndpoint(session);
  }
  return session;
}

async function openSseEndpoint(session: McpSession): Promise<string> {
  const headers = authHeaders(session.headerName, session.authValue);
  headers.set("Accept", "text/event-stream");
  const response = await session.fetchImpl(session.url, { method: "GET", headers }).catch((error: unknown) => {
    throw new McpError(redactError(error));
  });
  if (!response.ok) throw new McpError("The MCP server could not open an SSE stream.");
  const sessionId = response.headers.get("mcp-session-id");
  if (sessionId) session.sessionId = sessionId;
  const text = await response.text();
  for (const block of text.split("\n\n")) {
    const event = block
      .split("\n")
      .find((line) => line.startsWith("event:"))
      ?.slice(6)
      .trim();
    const data = block
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .join("\n");
    if (event === "endpoint" && data) {
      return new URL(data, session.url).toString();
    }
  }
  throw new McpError("The MCP server did not provide an SSE endpoint.");
}

async function rpc(session: McpSession, body: JsonRpc): Promise<DynamicRecord | null> {
  const headers = authHeaders(session.headerName, session.authValue);
  headers.set("Content-Type", "application/json");
  headers.set("Accept", "application/json, text/event-stream");
  headers.set("MCP-Protocol-Version", "2025-03-26");
  if (session.sessionId) headers.set("mcp-session-id", session.sessionId);
  const response = await session
    .fetchImpl(session.postUrl, { method: "POST", headers, body: JSON.stringify(body) })
    .catch((error: unknown) => {
      throw new McpError(redactError(error));
    });
  const sessionId = response.headers.get("mcp-session-id");
  if (sessionId) session.sessionId = sessionId;
  if (body.id === undefined) return null;
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new McpAuthError(response.headers.get("www-authenticate"));
    }
    throw new McpError("The MCP server rejected the request.");
  }
  const value = await readBody(response);
  if (!isDynamicRecord(value)) throw new McpError("The MCP server returned an invalid response.");
  if (isDynamicRecord(value.error)) {
    const message = isString(value.error.message) ? value.error.message : "The MCP server returned an error.";
    throw new McpError(redactError(new Error(message)));
  }
  return isDynamicRecord(value.result) ? value.result : value.result == null ? null : { value: value.result };
}

export async function listMcpTools(options: {
  url: string;
  transport: McpTransport;
  headerName?: string;
  authValue?: string;
  fetchImpl?: (input: string | URL, init?: RequestInit) => Promise<Response>;
}): Promise<McpToolInfo[]> {
  const session = await openSession(options);
  await rpc(session, {
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "crewdesk-workspace", version: "1" },
    },
  });
  await rpc(session, { jsonrpc: "2.0", method: "notifications/initialized" });
  const result = await rpc(session, { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
  return parseTools(result);
}

export async function callMcpTool(options: {
  url: string;
  transport: McpTransport;
  headerName?: string;
  authValue?: string;
  name: string;
  arguments: DynamicRecord;
  fetchImpl?: (input: string | URL, init?: RequestInit) => Promise<Response>;
}): Promise<string> {
  const session = await openSession(options);
  await rpc(session, {
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "crewdesk-workspace", version: "1" },
    },
  });
  await rpc(session, { jsonrpc: "2.0", method: "notifications/initialized" });
  const result = await rpc(session, {
    jsonrpc: "2.0",
    id: 2,
    method: "tools/call",
    params: { name: options.name, arguments: options.arguments },
  });
  return formatToolResult(result);
}

export function parseTools(result: DynamicRecord | null): McpToolInfo[] {
  if (!isDynamicRecord(result) || !Array.isArray(result.tools)) return [];
  const tools: McpToolInfo[] = [];
  for (const item of result.tools) {
    if (!isDynamicRecord(item) || !isString(item.name) || !item.name.trim()) continue;
    const description = isString(item.description) ? item.description : "";
    const schema = isDynamicRecord(item.inputSchema) ? item.inputSchema : { type: "object", properties: {} };
    tools.push({ name: item.name, description, parameters: schema });
  }
  return tools;
}

function formatToolResult(result: DynamicRecord | null): string {
  if (isString(result)) return result;
  if (!isDynamicRecord(result)) return JSON.stringify(result ?? {});
  if (isString(result.content)) return result.content;
  if (Array.isArray(result.content)) {
    const parts: string[] = [];
    for (const part of result.content) {
      if (isString(part)) {
        parts.push(part);
        continue;
      }
      if (isDynamicRecord(part) && isString(part.text)) parts.push(part.text);
      else if (isDynamicRecord(part)) parts.push(JSON.stringify(part));
    }
    return parts.join("\n") || JSON.stringify(result);
  }
  return JSON.stringify(result);
}

export function mcpToolName(serverId: string, toolName: string): string {
  const short = serverId.replaceAll("-", "").slice(0, 8);
  const safe = toolName.replace(/[^a-zA-Z0-9_-]/gu, "_").slice(0, 80);
  return `mcp_${short}_${safe}`;
}

export function parseMcpToolName(name: string): { shortId: string; toolName: string } | null {
  const match = /^mcp_([a-zA-Z0-9]{8})_(.+)$/u.exec(name);
  if (!match?.[1] || !match[2]) return null;
  return { shortId: match[1], toolName: match[2] };
}
