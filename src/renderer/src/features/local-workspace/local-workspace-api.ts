import { isDynamicRecord, isNumber, isString } from "@openbot/contracts/runtime-values";

export const LOCAL_PROVIDERS = ["anthropic", "openai", "gemini"] as const;
export type LocalProvider = (typeof LOCAL_PROVIDERS)[number];

export const FLAME_STYLES = ["aura", "blaze", "wisps"] as const;
export const FLAME_COLORS = ["blue", "red", "purple", "gold"] as const;
export const FLAME_SHAPES = ["knight", "mage", "beast", "rogue"] as const;
export type FlameStyle = (typeof FLAME_STYLES)[number];
export type FlameColor = (typeof FLAME_COLORS)[number];
export type FlameShape = (typeof FLAME_SHAPES)[number];

export interface AgentLook {
  style: FlameStyle;
  color: FlameColor;
  shape: FlameShape;
}

export const DEFAULT_AGENT_LOOK: AgentLook = { style: "aura", color: "blue", shape: "knight" };

export function isFlameStyle(value: unknown): value is FlameStyle {
  return typeof value === "string" && FLAME_STYLES.some((item) => item === value);
}

export function isFlameColor(value: unknown): value is FlameColor {
  return typeof value === "string" && FLAME_COLORS.some((item) => item === value);
}

export function isFlameShape(value: unknown): value is FlameShape {
  return typeof value === "string" && FLAME_SHAPES.some((item) => item === value);
}

export function parseAgentLook(value: unknown): AgentLook | null {
  if (typeof value !== "string") return null;
  const [style, color, shape] = value.split(".");
  if (!isFlameStyle(style) || !isFlameColor(color) || !isFlameShape(shape)) return null;
  return { style, color, shape };
}

export function encodeAgentLook(look: AgentLook): string {
  return `${look.style}.${look.color}.${look.shape}`;
}

export type LocalAvatar = string;

export interface LocalSettings {
  provider: LocalProvider | null;
  keyPresent: boolean;
  keyLast4: string | null;
}

export interface LocalAgent {
  id: string;
  name: string;
  avatar: LocalAvatar;
  instructions: string;
  createdAt: number;
  updatedAt: number;
}

export interface LocalConversation {
  id: string;
  agentId: string;
  title: string;
  createdAt: number;
  updatedAt: number;
}

export interface LocalMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  createdAt: number;
}

export class LocalWorkspaceError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "LocalWorkspaceError";
  }
}

export function createLocalWorkspaceApi(accountFetch: typeof fetch) {
  async function request<T>(path: string, init: RequestInit = {}, read: (value: unknown) => T | null): Promise<T> {
    const method = init.method ?? "GET";
    const response = await accountFetch(`/api/browser/${path}`, {
      ...init,
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: requestHeaders(method, init.headers),
    }).catch(() => {
      throw new LocalWorkspaceError("network", "The workspace request failed.");
    });
    const value = await response.json().catch(() => null);
    if (!response.ok) {
      const error = workspaceError(value);
      throw new LocalWorkspaceError(error.code, error.message);
    }
    const parsed = read(value);
    if (!parsed) throw new LocalWorkspaceError("invalid_response", "The workspace response is invalid.");
    return parsed;
  }

  return {
    getSettings: () => request("v1/local/settings", {}, readSettings),
    saveSettings: (input: { provider: LocalProvider; apiKey?: string }) =>
      request("v1/local/settings", { method: "PUT", body: JSON.stringify(input) }, readSettings),
    listAgents: () =>
      request("v1/local/agents", {}, (value) => {
        const agents = record(value)?.agents;
        if (!Array.isArray(agents)) return null;
        const list = agents.map(readAgent).filter((item): item is LocalAgent => item !== null);
        return list.length === agents.length ? { agents: list } : null;
      }),
    createAgent: (input: { name: string; avatar: LocalAvatar; instructions?: string }) =>
      request("v1/local/agents", { method: "POST", body: JSON.stringify(input) }, (value) => {
        const agent = readAgent(record(value)?.agent);
        return agent ? { agent } : null;
      }),
    updateAgent: (id: string, input: { name?: string; avatar?: LocalAvatar; instructions?: string }) =>
      request(
        `v1/local/agents/${encodeURIComponent(id)}`,
        { method: "PATCH", body: JSON.stringify(input) },
        (value) => {
          const agent = readAgent(record(value)?.agent);
          return agent ? { agent } : null;
        },
      ),
    deleteAgent: (id: string) =>
      request(`v1/local/agents/${encodeURIComponent(id)}`, { method: "DELETE", body: "{}" }, () => ({ deleted: true })),
    listConversations: (agentId?: string) =>
      request(
        agentId ? `v1/local/conversations?agentId=${encodeURIComponent(agentId)}` : "v1/local/conversations",
        {},
        (value) => {
          const conversations = record(value)?.conversations;
          if (!Array.isArray(conversations)) return null;
          const list = conversations.map(readConversation).filter((item): item is LocalConversation => item !== null);
          return list.length === conversations.length ? { conversations: list } : null;
        },
      ),
    createConversation: (agentId: string) =>
      request("v1/local/conversations", { method: "POST", body: JSON.stringify({ agentId }) }, (value) => {
        const conversation = readConversation(record(value)?.conversation);
        return conversation ? { conversation } : null;
      }),
    getConversation: (id: string) =>
      request(`v1/local/conversations/${encodeURIComponent(id)}`, {}, (value) => {
        const conversation = readConversation(record(value)?.conversation);
        const messages = record(value)?.messages;
        if (!conversation || !Array.isArray(messages)) return null;
        const list = messages.map(readMessage).filter((item): item is LocalMessage => item !== null);
        return list.length === messages.length ? { conversation, messages: list } : null;
      }),
    deleteConversation: (id: string) =>
      request(`v1/local/conversations/${encodeURIComponent(id)}`, { method: "DELETE", body: "{}" }, () => ({
        deleted: true,
      })),
    sendMessage: (conversationId: string, content: string) =>
      request(
        `v1/local/conversations/${encodeURIComponent(conversationId)}/messages`,
        { method: "POST", body: JSON.stringify({ content }) },
        (value) => {
          const data = record(value);
          const message = readMessage(data?.message);
          const reply = readMessage(data?.reply);
          const conversation = readConversation(data?.conversation);
          return message && reply && conversation ? { message, reply, conversation } : null;
        },
      ),
  };
}

function requestHeaders(method: string, headers: RequestInit["headers"]): HeadersInit | undefined {
  if (method === "GET") return headers;
  const next = new Headers(headers);
  next.set("Content-Type", "application/json");
  next.set("X-OpenBot-Browser", "1");
  return next;
}

function workspaceError(value: unknown): { code: string; message: string } {
  const error = isDynamicRecord(value) && isDynamicRecord(value.error) ? value.error : null;
  return {
    code: error && isString(error.code) ? error.code : "request_failed",
    message: error && isString(error.message) ? error.message : "The workspace request failed.",
  };
}

function record(value: unknown) {
  return isDynamicRecord(value) ? value : null;
}

function readSettings(value: unknown): LocalSettings | null {
  const data = record(value);
  if (!data) return null;
  const provider = data.provider === null ? null : isLocalProvider(data.provider) ? data.provider : null;
  if (data.provider !== null && provider === null && data.provider !== undefined) return null;
  if (typeof data.keyPresent !== "boolean") return null;
  if (!(data.keyLast4 === null || isString(data.keyLast4))) return null;
  return { provider, keyPresent: data.keyPresent, keyLast4: data.keyLast4 };
}

function isLocalProvider(value: unknown): value is LocalProvider {
  return isString(value) && LOCAL_PROVIDERS.some((item) => item === value);
}

function readAgent(value: unknown): LocalAgent | null {
  const data = record(value);
  if (
    !data ||
    !isString(data.id) ||
    !isString(data.name) ||
    !isString(data.avatar) ||
    !parseAgentLook(data.avatar) ||
    !isString(data.instructions)
  )
    return null;
  if (!isNumber(data.createdAt) || !isNumber(data.updatedAt)) return null;
  return {
    id: data.id,
    name: data.name,
    avatar: data.avatar,
    instructions: data.instructions,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
}

function readConversation(value: unknown): LocalConversation | null {
  const data = record(value);
  if (!data || !isString(data.id) || !isString(data.agentId) || !isString(data.title)) return null;
  if (!isNumber(data.createdAt) || !isNumber(data.updatedAt)) return null;
  return {
    id: data.id,
    agentId: data.agentId,
    title: data.title,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
}

function readMessage(value: unknown): LocalMessage | null {
  const data = record(value);
  if (!data || !isString(data.id) || !isString(data.content) || !isNumber(data.createdAt)) return null;
  if (data.role !== "user" && data.role !== "assistant" && data.role !== "system") return null;
  return { id: data.id, role: data.role, content: data.content, createdAt: data.createdAt };
}
