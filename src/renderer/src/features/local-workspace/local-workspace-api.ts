import {
  type AgentLook,
  DEFAULT_FLAME_LOOK,
  encodeFlameLook,
  FLAME_COLORS,
  FLAME_SHAPES,
  FLAME_STYLES,
  type FlameColor,
  type FlameShape,
  type FlameStyle,
  isFlameColor,
  isFlameShape,
  isFlameStyle,
  parseFlameLook,
} from "@openbot/contracts/flame-avatar";

import { isDynamicRecord, isNumber, isString } from "@openbot/contracts/runtime-values";

export const LOCAL_PROVIDERS = ["anthropic", "openai", "gemini", "ollama"] as const;
export type LocalProvider = (typeof LOCAL_PROVIDERS)[number];

export {
  type AgentLook,
  FLAME_COLORS,
  FLAME_SHAPES,
  FLAME_STYLES,
  type FlameColor,
  type FlameShape,
  type FlameStyle,
  isFlameColor,
  isFlameShape,
  isFlameStyle,
};

export const DEFAULT_AGENT_LOOK = DEFAULT_FLAME_LOOK;
export const parseAgentLook = parseFlameLook;
export const encodeAgentLook = encodeFlameLook;

export type AgentScope = "personal" | "shared";
export type McpTransport = "http" | "sse";
export type TaskStatus = "queued" | "running" | "completed" | "failed" | "cancelled";
export const SEARCH_PROVIDERS = ["brave", "tavily", "searxng"] as const;
export type SearchProvider = (typeof SEARCH_PROVIDERS)[number];

export type LocalAvatar = string;

export interface LocalSettings {
  provider: LocalProvider | null;
  model: string | null;
  keyPresent: boolean;
  keyLast4: string | null;
  providerKeys: Record<LocalProvider, boolean>;
  isAdmin: boolean;
  searchProvider: SearchProvider | null;
  searchKeyPresent: boolean;
  searchKeyLast4: string | null;
  searchEndpoint: string | null;
}

export interface LocalMemory {
  id: string;
  agentId: string;
  agentName: string | null;
  content: string;
  createdAt: number;
}

export interface LocalAgent {
  id: string;
  name: string;
  avatar: LocalAvatar;
  avatarUrl?: string | null;
  instructions: string;
  title: string;
  scope: AgentScope;
  /** This agent's own AI provider/model; null = follows the account default. */
  provider?: LocalProvider | null;
  model?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface LocalConversation {
  id: string;
  agentId: string;
  groupId: string | null;
  turnAgentId: string | null;
  title: string;
  createdAt: number;
  updatedAt: number;
}

export interface LocalMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  agentId: string | null;
  createdAt: number;
}

export interface LocalGroup {
  id: string;
  name: string;
  agentIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface LocalTask {
  id: string;
  title: string;
  prompt: string;
  status: TaskStatus;
  step: number;
  stepCap: number;
  log: string;
  result: string | null;
  conversationId: string | null;
  agentId: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface LocalFile {
  id: string;
  name: string;
  folder: string;
  scope: AgentScope;
  mime: string;
  size: number;
  createdAt: number;
  updatedAt: number;
}

export interface LocalSchedule {
  id: string;
  name: string;
  prompt: string;
  hour: number;
  minute: number;
  timezone: string;
  paused: boolean;
  agentId: string | null;
  groupId: string | null;
  lastRunAt: number | null;
  nextRunAt: number;
  createdAt: number;
  updatedAt: number;
}

export interface LocalMcpTool {
  name: string;
  description: string;
}

export interface LocalMcpServer {
  id: string;
  name: string;
  url: string;
  transport: McpTransport;
  authHeader: string | null;
  authPresent: boolean;
  tools: LocalMcpTool[];
  agentIds: string[];
  createdAt: number;
  updatedAt: number;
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
      headers: requestHeaders(method, init),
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
    saveSettings: (input: { provider: LocalProvider; apiKey?: string; model?: string | null }) =>
      request("v1/local/settings", { method: "PUT", body: JSON.stringify(input) }, readSettings),
    liveStatus: () =>
      request("v1/local/live/status", {}, (value) => {
        const data = record(value);
        if (data?.enabled !== true) return null;
        return {
          enabled: true as const,
          provider: isString(data.provider) ? data.provider : "vertex",
          model: isString(data.model) ? data.model : "",
        };
      }),
    requestLiveTicket: (agentId: string) =>
      request("v1/local/live/ticket", { method: "POST", body: JSON.stringify({ agentId }) }, (value) => {
        const data = record(value);
        if (!data || !isString(data.ticket) || !isString(data.wsPath) || !isString(data.agentName)) return null;
        return {
          ticket: data.ticket,
          wsPath: data.wsPath,
          agentName: data.agentName,
          system: isString(data.system) ? data.system : "",
          agentId: isString(data.agentId) ? data.agentId : agentId,
          expiresAt: typeof data.expiresAt === "number" ? data.expiresAt : 0,
        };
      }),
    saveSearchSettings: (input: { provider: SearchProvider; apiKey?: string; endpoint?: string }) =>
      request("v1/local/settings/search", { method: "PUT", body: JSON.stringify(input) }, readSearchSettings),
    listMemories: (agentId?: string) =>
      request(
        agentId ? `v1/local/memories?agentId=${encodeURIComponent(agentId)}` : "v1/local/memories",
        {},
        (value) => {
          const memories = record(value)?.memories;
          if (!Array.isArray(memories)) return null;
          const list = memories.map(readMemory).filter((item): item is LocalMemory => item !== null);
          return list.length === memories.length ? { memories: list } : null;
        },
      ),
    createMemory: (input: { agentId: string; content: string }) =>
      request("v1/local/memories", { method: "POST", body: JSON.stringify(input) }, (value) => {
        const memory = readMemory(record(value)?.memory);
        return memory ? { memory } : null;
      }),
    updateMemory: (id: string, input: { content: string }) =>
      request(
        `v1/local/memories/${encodeURIComponent(id)}`,
        { method: "PATCH", body: JSON.stringify(input) },
        (value) => {
          const memory = readMemory(record(value)?.memory);
          return memory ? { memory } : null;
        },
      ),
    deleteMemory: (id: string) =>
      request(`v1/local/memories/${encodeURIComponent(id)}`, { method: "DELETE", body: "{}" }, () => ({
        deleted: true,
      })),
    clearMemories: (agentId: string) =>
      request(`v1/local/memories?agentId=${encodeURIComponent(agentId)}`, { method: "DELETE", body: "{}" }, () => ({
        deleted: true,
      })),
    listAgents: () =>
      request("v1/local/agents", {}, (value) => {
        const agents = record(value)?.agents;
        if (!Array.isArray(agents)) return null;
        // Skip undecodable rows (e.g. bad seed avatars) instead of failing the whole workspace.
        const list = agents.map(readAgent).filter((item): item is LocalAgent => item !== null);
        return { agents: list, isAdmin: record(value)?.isAdmin === true };
      }),
    createAgent: (input: {
      name: string;
      avatar: LocalAvatar;
      instructions?: string;
      title?: string;
      scope?: AgentScope;
      provider?: LocalProvider | null;
      model?: string | null;
    }) =>
      request("v1/local/agents", { method: "POST", body: JSON.stringify(input) }, (value) => {
        const agent = readAgent(record(value)?.agent);
        return agent ? { agent } : null;
      }),
    updateAgent: (
      id: string,
      input: {
        name?: string;
        avatar?: LocalAvatar;
        avatarUrl?: string | null;
        instructions?: string;
        title?: string;
        scope?: AgentScope;
        provider?: LocalProvider | null;
        model?: string | null;
      },
    ) =>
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
    listGroups: () =>
      request("v1/local/groups", {}, (value) => {
        const groups = record(value)?.groups;
        if (!Array.isArray(groups)) return null;
        const list = groups.map(readGroup).filter((item): item is LocalGroup => item !== null);
        return list.length === groups.length ? { groups: list } : null;
      }),
    createGroup: (input: { id?: string; name: string; agentIds: string[] }) =>
      request("v1/local/groups", { method: "POST", body: JSON.stringify(input) }, (value) => {
        const group = readGroup(record(value)?.group);
        return group ? { group } : null;
      }),
    updateGroup: (id: string, input: { name?: string; agentIds?: string[] }) =>
      request(
        `v1/local/groups/${encodeURIComponent(id)}`,
        { method: "PATCH", body: JSON.stringify(input) },
        (value) => {
          const group = readGroup(record(value)?.group);
          return group ? { group } : null;
        },
      ),
    deleteGroup: (id: string) =>
      request(`v1/local/groups/${encodeURIComponent(id)}`, { method: "DELETE", body: "{}" }, () => ({ deleted: true })),
    listConversations: (query?: { agentId?: string; groupId?: string }) => {
      const params = new URLSearchParams();
      if (query?.agentId) params.set("agentId", query.agentId);
      if (query?.groupId) params.set("groupId", query.groupId);
      const suffix = params.size > 0 ? `?${params.toString()}` : "";
      return request(`v1/local/conversations${suffix}`, {}, (value) => {
        const conversations = record(value)?.conversations;
        if (!Array.isArray(conversations)) return null;
        const list = conversations.map(readConversation).filter((item): item is LocalConversation => item !== null);
        return list.length === conversations.length ? { conversations: list } : null;
      });
    },
    createConversation: (input: { agentId?: string; groupId?: string }) =>
      request("v1/local/conversations", { method: "POST", body: JSON.stringify(input) }, (value) => {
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
    sendMessage: (conversationId: string, content: string, fileIds: string[] = []) =>
      request(
        `v1/local/conversations/${encodeURIComponent(conversationId)}/messages`,
        { method: "POST", body: JSON.stringify({ content, fileIds }) },
        readSendResult,
      ),
    listTasks: () =>
      request("v1/local/tasks", {}, (value) => {
        const tasks = record(value)?.tasks;
        if (!Array.isArray(tasks)) return null;
        const list = tasks.map(readTask).filter((item): item is LocalTask => item !== null);
        return list.length === tasks.length ? { tasks: list } : null;
      }),
    startTask: (input: { prompt: string; title?: string; agentId: string; conversationId?: string }) =>
      request("v1/local/tasks", { method: "POST", body: JSON.stringify(input) }, (value) => {
        const task = readTask(record(value)?.task);
        return task ? { task } : null;
      }),
    cancelTask: (id: string) =>
      request(`v1/local/tasks/${encodeURIComponent(id)}/cancel`, { method: "POST", body: "{}" }, (value) => {
        const task = readTask(record(value)?.task);
        return task ? { task } : null;
      }),
    listMcpServers: () =>
      request("v1/local/mcp", {}, (value) => {
        const servers = record(value)?.servers;
        if (!Array.isArray(servers)) return null;
        const list = servers.map(readMcp).filter((item): item is LocalMcpServer => item !== null);
        return list.length === servers.length ? { servers: list } : null;
      }),
    createMcpServer: (input: {
      name: string;
      url: string;
      transport: McpTransport;
      authHeader?: string;
      authToken?: string;
      agentIds?: string[];
    }) =>
      request("v1/local/mcp", { method: "POST", body: JSON.stringify(input) }, (value) => {
        const server = readMcp(record(value)?.server);
        return server ? { server } : null;
      }),
    updateMcpServer: (
      id: string,
      input: {
        name?: string;
        url?: string;
        transport?: McpTransport;
        authHeader?: string;
        authToken?: string;
      },
    ) =>
      request(`v1/local/mcp/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(input) }, (value) => {
        const server = readMcp(record(value)?.server);
        return server ? { server } : null;
      }),
    setMcpAgents: (id: string, agentIds: string[]) =>
      request(
        `v1/local/mcp/${encodeURIComponent(id)}/agents`,
        { method: "PUT", body: JSON.stringify({ agentIds }) },
        (value) => {
          const server = readMcp(record(value)?.server);
          return server ? { server } : null;
        },
      ),
    deleteMcpServer: (id: string) =>
      request(`v1/local/mcp/${encodeURIComponent(id)}`, { method: "DELETE", body: "{}" }, () => ({ deleted: true })),
    listFiles: () =>
      request("v1/local/library", {}, (value) => {
        const files = record(value)?.files;
        if (!Array.isArray(files)) return null;
        const list = files.map(readFileRecord).filter((item): item is LocalFile => item !== null);
        return list.length === files.length ? { files: list } : null;
      }),
    uploadFile: (input: { file?: File; name?: string; content?: string; folder?: string; scope?: AgentScope }) => {
      if (input.file) {
        const form = new FormData();
        form.set("file", input.file);
        if (input.name) form.set("name", input.name);
        if (input.folder) form.set("folder", input.folder);
        if (input.scope) form.set("scope", input.scope);
        return request("v1/local/library", { method: "POST", body: form }, (value) => {
          const file = readFileRecord(record(value)?.file);
          return file ? { file } : null;
        });
      }
      return request("v1/local/library", { method: "POST", body: JSON.stringify(input) }, (value) => {
        const file = readFileRecord(record(value)?.file);
        return file ? { file } : null;
      });
    },
    deleteFile: (id: string) =>
      request(`v1/local/library/${encodeURIComponent(id)}`, { method: "DELETE", body: "{}" }, () => ({
        deleted: true,
      })),
    downloadFileUrl: (id: string) => `/api/browser/v1/local/library/${encodeURIComponent(id)}/content`,
    listSchedules: () =>
      request("v1/local/schedules", {}, (value) => {
        const schedules = record(value)?.schedules;
        if (!Array.isArray(schedules)) return null;
        const list = schedules.map(readSchedule).filter((item): item is LocalSchedule => item !== null);
        return list.length === schedules.length ? { schedules: list } : null;
      }),
    createSchedule: (input: {
      name?: string;
      prompt: string;
      hour: number;
      minute: number;
      timezone?: string;
      agentId?: string;
      groupId?: string;
    }) =>
      request("v1/local/schedules", { method: "POST", body: JSON.stringify(input) }, (value) => {
        const schedule = readSchedule(record(value)?.schedule);
        return schedule ? { schedule } : null;
      }),
    setSchedulePaused: (id: string, paused: boolean) =>
      request(
        `v1/local/schedules/${encodeURIComponent(id)}`,
        { method: "PATCH", body: JSON.stringify({ paused }) },
        (value) => {
          const schedule = readSchedule(record(value)?.schedule);
          return schedule ? { schedule } : null;
        },
      ),
    deleteSchedule: (id: string) =>
      request(`v1/local/schedules/${encodeURIComponent(id)}`, { method: "DELETE", body: "{}" }, () => ({
        deleted: true,
      })),
    workflowRequest: (action: string, body: unknown = {}) =>
      request(
        `v1/local/workflows/${encodeURIComponent(action)}`,
        { method: "POST", body: JSON.stringify(body) },
        (value) => (value === null ? null : value),
      ),
  };
}

function requestHeaders(method: string, init: RequestInit): HeadersInit | undefined {
  if (method === "GET") return init.headers;
  if (init.body instanceof FormData) {
    const next = new Headers(init.headers);
    next.set("X-OpenBot-Browser", "1");
    return next;
  }
  const next = new Headers(init.headers);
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

function isScope(value: unknown): value is AgentScope {
  return value === "personal" || value === "shared";
}

function isTaskStatus(value: unknown): value is TaskStatus {
  return (
    value === "queued" || value === "running" || value === "completed" || value === "failed" || value === "cancelled"
  );
}

function isTransport(value: unknown): value is McpTransport {
  return value === "http" || value === "sse";
}

function readSettings(value: unknown): LocalSettings | null {
  const data = record(value);
  if (!data) return null;
  const provider = data.provider === null ? null : isLocalProvider(data.provider) ? data.provider : null;
  if (data.provider !== null && provider === null && data.provider !== undefined) return null;
  if (typeof data.keyPresent !== "boolean") return null;
  if (!(data.keyLast4 === null || isString(data.keyLast4))) return null;
  const model = data.model === null || data.model === undefined ? null : isString(data.model) ? data.model : null;
  const providerKeys: Record<LocalProvider, boolean> = {
    anthropic: false,
    openai: false,
    gemini: false,
    ollama: false,
  };
  if (isDynamicRecord(data.providerKeys)) {
    for (const key of LOCAL_PROVIDERS) {
      providerKeys[key] = data.providerKeys[key] === true;
    }
  } else if (provider) {
    providerKeys[provider] = data.keyPresent;
  }
  const search = readSearchFields(data);
  return {
    provider,
    model,
    keyPresent: data.keyPresent,
    keyLast4: data.keyLast4,
    providerKeys,
    isAdmin: data.isAdmin === true,
    ...search,
  };
}

export function isSearchProvider(value: unknown): value is SearchProvider {
  return typeof value === "string" && SEARCH_PROVIDERS.some((item) => item === value);
}

function readSearchFields(
  data: ReturnType<typeof record>,
): Omit<LocalSettings, "provider" | "keyPresent" | "keyLast4" | "isAdmin"> {
  const searchProvider =
    data && (data.searchProvider === null || data.searchProvider === undefined)
      ? null
      : data && isSearchProvider(data.searchProvider)
        ? data.searchProvider
        : null;
  return {
    searchProvider,
    searchKeyPresent: Boolean(data?.searchKeyPresent),
    searchKeyLast4: data && isString(data.searchKeyLast4) ? data.searchKeyLast4 : null,
    searchEndpoint: data && isString(data.searchEndpoint) ? data.searchEndpoint : null,
  };
}

function readSearchSettings(value: unknown): ReturnType<typeof readSearchFields> | null {
  const data = record(value);
  if (!data) return null;
  return readSearchFields(data);
}

function readMemory(value: unknown): LocalMemory | null {
  const data = record(value);
  if (!data || !isString(data.id) || !isString(data.agentId) || !isString(data.content) || !isNumber(data.createdAt)) {
    return null;
  }
  return {
    id: data.id,
    agentId: data.agentId,
    agentName:
      data.agentName === null || data.agentName === undefined ? null : isString(data.agentName) ? data.agentName : null,
    content: data.content,
    createdAt: data.createdAt,
  };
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
    avatarUrl: isString(data.avatarUrl) ? data.avatarUrl : data.avatarUrl === null ? null : undefined,
    instructions: data.instructions,
    title: isString(data.title) ? data.title : "",
    scope: isScope(data.scope) ? data.scope : "personal",
    provider: isLocalProvider(data.provider) ? data.provider : null,
    model: isString(data.model) ? data.model : null,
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
    groupId: isString(data.groupId) ? data.groupId : null,
    turnAgentId: isString(data.turnAgentId) ? data.turnAgentId : null,
    title: data.title,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
}

function readMessage(value: unknown): LocalMessage | null {
  const data = record(value);
  if (!data || !isString(data.id) || !isString(data.content) || !isNumber(data.createdAt)) return null;
  if (data.role !== "user" && data.role !== "assistant" && data.role !== "system") return null;
  return {
    id: data.id,
    role: data.role,
    content: data.content,
    agentId: isString(data.agentId) ? data.agentId : null,
    createdAt: data.createdAt,
  };
}

function readGroup(value: unknown): LocalGroup | null {
  const data = record(value);
  if (!data || !isString(data.id) || !isString(data.name) || !Array.isArray(data.agentIds)) return null;
  if (!isNumber(data.createdAt) || !isNumber(data.updatedAt)) return null;
  if (!data.agentIds.every((item) => isString(item))) return null;
  return {
    id: data.id,
    name: data.name,
    agentIds: data.agentIds,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
}

function readTask(value: unknown): LocalTask | null {
  const data = record(value);
  if (!data || !isString(data.id) || !isString(data.title) || !isString(data.prompt) || !isTaskStatus(data.status))
    return null;
  if (!isNumber(data.step) || !isNumber(data.stepCap) || !isNumber(data.createdAt) || !isNumber(data.updatedAt))
    return null;
  if (!isString(data.log)) return null;
  return {
    id: data.id,
    title: data.title,
    prompt: data.prompt,
    status: data.status,
    step: data.step,
    stepCap: data.stepCap,
    log: data.log,
    result: isString(data.result) ? data.result : null,
    conversationId: isString(data.conversationId) ? data.conversationId : null,
    agentId: isString(data.agentId) ? data.agentId : null,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
}

function readFileRecord(value: unknown): LocalFile | null {
  const data = record(value);
  if (!data || !isString(data.id) || !isString(data.name) || !isString(data.folder) || !isString(data.mime))
    return null;
  if (!isNumber(data.size) || !isNumber(data.createdAt) || !isNumber(data.updatedAt)) return null;
  return {
    id: data.id,
    name: data.name,
    folder: data.folder,
    scope: isScope(data.scope) ? data.scope : "personal",
    mime: data.mime,
    size: data.size,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
}

function readSchedule(value: unknown): LocalSchedule | null {
  const data = record(value);
  if (!data || !isString(data.id) || !isString(data.name) || !isString(data.prompt) || !isString(data.timezone))
    return null;
  if (
    !isNumber(data.hour) ||
    !isNumber(data.minute) ||
    !isNumber(data.nextRunAt) ||
    !isNumber(data.createdAt) ||
    !isNumber(data.updatedAt)
  ) {
    return null;
  }
  return {
    id: data.id,
    name: data.name,
    prompt: data.prompt,
    hour: data.hour,
    minute: data.minute,
    timezone: data.timezone,
    paused: data.paused === true,
    agentId: isString(data.agentId) ? data.agentId : null,
    groupId: isString(data.groupId) ? data.groupId : null,
    lastRunAt: isNumber(data.lastRunAt) ? data.lastRunAt : null,
    nextRunAt: data.nextRunAt,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
}

function readMcp(value: unknown): LocalMcpServer | null {
  const data = record(value);
  if (!data || !isString(data.id) || !isString(data.name) || !isString(data.url) || !isTransport(data.transport))
    return null;
  if (typeof data.authPresent !== "boolean" || !Array.isArray(data.tools) || !Array.isArray(data.agentIds)) return null;
  if (!isNumber(data.createdAt) || !isNumber(data.updatedAt)) return null;
  const tools: LocalMcpTool[] = [];
  for (const tool of data.tools) {
    if (!isDynamicRecord(tool) || !isString(tool.name)) return null;
    tools.push({ name: tool.name, description: isString(tool.description) ? tool.description : "" });
  }
  if (!data.agentIds.every((item) => isString(item))) return null;
  return {
    id: data.id,
    name: data.name,
    url: data.url,
    transport: data.transport,
    authHeader: isString(data.authHeader) ? data.authHeader : null,
    authPresent: data.authPresent,
    tools,
    agentIds: data.agentIds,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
}

function readSendResult(value: unknown) {
  const data = record(value);
  const message = readMessage(data?.message);
  const conversation = readConversation(data?.conversation);
  const repliesSource = Array.isArray(data?.replies) ? data.replies : data?.reply ? [data.reply] : [];
  const replies = repliesSource.map(readMessage).filter((item): item is LocalMessage => item !== null);
  const reply = replies[replies.length - 1] ?? readMessage(data?.reply);
  if (!message || !reply || !conversation) return null;
  return {
    message,
    reply,
    replies: replies.length > 0 ? replies : [reply],
    conversation,
    agents: Array.isArray(data?.agents)
      ? data.agents.map(readAgent).filter((item): item is LocalAgent => item !== null)
      : [],
    groups: Array.isArray(data?.groups)
      ? data.groups.map(readGroup).filter((item): item is LocalGroup => item !== null)
      : [],
    tasks: Array.isArray(data?.tasks)
      ? data.tasks.map(readTask).filter((item): item is LocalTask => item !== null)
      : [],
    files: Array.isArray(data?.files)
      ? data.files.map(readFileRecord).filter((item): item is LocalFile => item !== null)
      : [],
    schedules: Array.isArray(data?.schedules)
      ? data.schedules.map(readSchedule).filter((item): item is LocalSchedule => item !== null)
      : [],
  };
}
