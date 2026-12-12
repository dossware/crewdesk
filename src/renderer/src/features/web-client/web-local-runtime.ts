import { encodeFlameLook, flameAvatarSeed, lookFromAgentId, parseFlameLook } from "@openbot/contracts/flame-avatar";
import type {
  AgentProviderRef,
  AgentStatus,
  ClientAgentModelOption,
  ClientAgentSummary,
  ConversationMessage,
  ConversationPage,
  ConversationReadState,
  QueueSnapshot,
} from "@openbot/contracts/ipc";
import {
  CHANNEL_CHATS_CAPABILITY,
  isAgentProviderRef,
  MCP_SERVERS_CAPABILITY,
  STORAGE_CAPABILITY,
} from "@openbot/contracts/ipc";
import { isDynamicRecord, isString } from "@openbot/contracts/runtime-values";
import { TEAM_API_ROUTES } from "@openbot/contracts/team-api-routes";
import { AGENT_TASKS_CAPABILITY, AGENT_TASKS_ROUTES } from "@openbot/contracts/team-protocol/agent-tasks-v1";
import { MCP_ROUTES } from "@openbot/contracts/team-protocol/mcp-v1";
import { PROVIDERS_V8_CAPABILITY, PROVIDERS_V8_ROUTES } from "@openbot/contracts/team-protocol/providers-v8";
import { WORKFLOWS_CAPABILITY } from "@openbot/contracts/team-protocol/workflows-v1";
import type { RemoteTeamHost } from "@openbot/team-client/remote-directory";
import type { TeamApiRequest } from "@openbot/team-client/team-api-requests";
import {
  createLocalWorkspaceApi,
  type LocalAgent,
  type LocalConversation,
  type LocalMessage,
  type LocalProvider,
} from "../local-workspace/local-workspace-api";
import type { WebRuntimeFactory } from "./web-client-context";
import {
  createLocalChannels,
  createLocalMemoriesApi,
  createLocalStorageUsage,
  isoFrom,
  mcpAuthFrom,
  mcpTestResult,
  toMcpConfig,
} from "./web-local-sources";
import type { WebWorkspaceRuntime } from "./web-runtime";

const LOCAL_HOST_ID = "local-server";
const LOCAL_HOST: RemoteTeamHost = {
  hostId: LOCAL_HOST_ID,
  name: "This server",
  logoKey: null,
  devicePublicKey: "local",
  membershipId: "local-member",
  role: "owner",
};

const PROVIDER_TO_LOCAL: Record<string, LocalProvider> = {
  claude: "anthropic",
  codex: "openai",
  // OpenCode rail is the OpenAI-compatible / local-model slot — map it to Ollama.
  opencode: "ollama",
  ollama: "ollama",
  gemini: "gemini",
  // Contracts register Gemini as the "antigravity" provider (displayName "Gemini").
  antigravity: "gemini",
  anthropic: "anthropic",
  openai: "openai",
};

const LOCAL_TO_CLIENT: Record<LocalProvider, string> = {
  anthropic: "claude",
  openai: "codex",
  gemini: "antigravity",
  ollama: "opencode",
};

function asProvider(id: string): AgentProviderRef {
  return isAgentProviderRef(id) ? id : "opencode";
}

const DEFAULT_OLLAMA_MODEL = "qwen3.8:latest";
const DEFAULT_CLAUDE_MODEL = "claude-sonnet-5-5";

const MODEL_OPTIONS: ClientAgentModelOption[] = [
  {
    provider: "claude",
    id: DEFAULT_CLAUDE_MODEL,
    name: "Claude Sonnet 5.5",
    description: "Anthropic",
    defaultReasoningEffort: "none",
    supportedReasoningEfforts: ["none", "low", "medium", "high"],
  },
  {
    provider: "claude",
    id: "claude-opus-5-5",
    name: "Claude Opus 5.5",
    description: "Anthropic",
    defaultReasoningEffort: "none",
    supportedReasoningEfforts: ["none", "low", "medium", "high"],
  },
  {
    provider: "claude",
    id: "claude-haiku-5-5",
    name: "Claude Haiku 5.5",
    description: "Anthropic",
    defaultReasoningEffort: "none",
    supportedReasoningEfforts: ["none", "low", "medium", "high"],
  },
  {
    provider: "opencode",
    id: DEFAULT_OLLAMA_MODEL,
    name: "Qwen3.8",
    description: "Ollama · dossware",
    defaultReasoningEffort: "none",
    supportedReasoningEfforts: ["none"],
  },
  {
    provider: "opencode",
    id: "scb10x/typhoon-ocr1.5-3b:latest",
    name: "Typhoon OCR 1.5",
    description: "Ollama OCR · Thai",
    defaultReasoningEffort: "none",
    supportedReasoningEfforts: ["none"],
  },
  {
    provider: "opencode",
    id: "glm-ocr:latest",
    name: "GLM OCR",
    description: "Ollama OCR",
    defaultReasoningEffort: "none",
    supportedReasoningEfforts: ["none"],
  },
  {
    provider: "antigravity",
    id: "gemini-3-flash-preview",
    name: "Gemini 3 Flash",
    description: "Google Gemini · Vertex",
    defaultReasoningEffort: "none",
    supportedReasoningEfforts: ["none"],
  },
  {
    provider: "antigravity",
    id: "gemini-3.1-pro-preview",
    name: "Gemini 3.1 Pro",
    description: "Google Gemini · Vertex",
    defaultReasoningEffort: "none",
    supportedReasoningEfforts: ["none"],
  },
];

function resolveCatalogModel(
  model: string | null | undefined,
  provider?: string | null,
): { provider: AgentProviderRef; model: string } {
  const raw = typeof model === "string" ? model.trim() : "";
  // Retired Hermes tag → plain Qwen on the Ollama rail.
  if (/hermes/i.test(raw)) {
    return { provider: "opencode", model: DEFAULT_OLLAMA_MODEL };
  }
  const byId = raw ? MODEL_OPTIONS.find((item) => item.id === raw) : undefined;
  if (byId) return { provider: asProvider(byId.provider), model: byId.id };
  const rail = provider ? asProvider(provider) : "opencode";
  const byRail = MODEL_OPTIONS.find((item) => item.provider === rail);
  if (byRail) return { provider: asProvider(byRail.provider), model: byRail.id };
  return { provider: "opencode", model: DEFAULT_OLLAMA_MODEL };
}

function seedFrom(agent: LocalAgent): {
  avatarSeed: string;
  avatarHue: 0 | 30 | 55 | 100 | 150 | 185 | 215 | 245 | 280 | 320 | null;
} {
  const look = parseFlameLook(agent.avatar) ?? lookFromAgentId(agent.id);
  return { avatarSeed: flameAvatarSeed(look), avatarHue: null };
}

function encodeAvatar(input: { avatarSeed?: string | undefined }): string {
  const seed = input.avatarSeed ?? "agent";
  const look = parseFlameLook(seed) ?? lookFromAgentId(seed);
  return encodeFlameLook(look);
}

function toSummary(
  agent: LocalAgent,
  conversation: LocalConversation | undefined,
  provider: AgentProviderRef,
  model: string,
): ClientAgentSummary {
  const look = seedFrom(agent);
  return {
    id: agent.id,
    name: agent.name,
    title: agent.title,
    description: agent.instructions,
    notifications: true,
    provider,
    model,
    reasoningEffort: "none",
    threadId: null,
    workspacePath: "/",
    preview: conversation?.title ?? "",
    updatedAt: isoFrom(conversation?.updatedAt ?? agent.updatedAt),
    avatarSeed: look.avatarSeed,
    avatarHue: look.avatarHue,
    avatarUrl: agent.avatarUrl ?? null,
  };
}

function toMessage(row: LocalMessage): ConversationMessage {
  return {
    id: row.id,
    author: row.role === "user" ? "user" : row.role === "system" ? "system" : "assistant",
    text: row.content,
    createdAt: isoFrom(row.createdAt),
    status: "completed",
    ...(row.agentId ? { senderAgentId: row.agentId } : {}),
  };
}

function emptyQueue(agentId: string): QueueSnapshot {
  return { agentId, deliveries: [] };
}

function emptyReads(): ConversationReadState {
  return { unreadCount: 0, firstUnreadMessageId: null, throughMessageId: null };
}

async function buildStatus(api: ReturnType<typeof createLocalWorkspaceApi>): Promise<AgentStatus> {
  const settings = await api.getSettings();
  const keys = settings.providerKeys ?? {
    anthropic: settings.keyPresent && settings.provider === "anthropic",
    openai: settings.keyPresent && settings.provider === "openai",
    gemini: settings.keyPresent && settings.provider === "gemini",
    ollama: settings.keyPresent && settings.provider === "ollama",
  };
  const chatReady = settings.keyPresent || keys.anthropic || keys.openai || keys.gemini || keys.ollama;
  const active = settings.provider ? LOCAL_TO_CLIENT[settings.provider] : null;
  // Claude + Ollama (opencode rail) + Gemini (Vertex via the VM bridge, no key needed). Hermes retired.
  const providerIds = ["claude", "opencode", "antigravity"] as const;
  return {
    phase: "ready",
    cliVersion: null,
    auth: { kind: "unknown" },
    providers: providerIds.map((id) => {
      const local = PROVIDER_TO_LOCAL[id];
      // Gemini runs on Vertex through the VM bridge, so it is always ready.
      const hasKey = id === "antigravity" || Boolean(local && keys[local]);
      return {
        id: asProvider(id),
        state: "available" as const,
        version: null,
        message: hasKey
          ? id === "opencode"
            ? "Ollama ready."
            : id === "antigravity"
              ? "Gemini on Vertex ready."
              : null
          : id === "opencode"
            ? "Connect Ollama in Settings (pick Ollama, leave the key blank)."
            : "Add an API key in Settings to use this provider.",
        apiKeyInUse: Boolean(active === id && hasKey),
        ...(id === "opencode" ? { displayName: "Ollama" } : {}),
      };
    }),
    capabilities: {
      chat: chatReady ? "ready" : "setup-required",
      browser: "unavailable",
      computerUse: "unavailable",
    },
    message: chatReady ? null : "Add an API key in Settings to chat.",
    fullAccess: true,
  };
}

const unavailable = async () => {
  throw new Error("This action is not available on this server.");
};

function pathnameOf(path: string): string {
  try {
    return new URL(path, "http://local.invalid").pathname;
  } catch {
    return path;
  }
}

function clockTime(hour: number, minute: number): string {
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function parseClock(time: string): { hour: number; minute: number } | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/u.exec(time.trim());
  if (!match) return null;
  return { hour: Number(match[1]), minute: Number(match[2]) };
}

function isoFromMs(value: number): string {
  return new Date(value).toISOString();
}

function scheduleToRoutine(
  item: {
    id: string;
    name: string;
    prompt: string;
    hour: number;
    minute: number;
    timezone: string;
    paused: boolean;
    agentId: string | null;
    nextRunAt: number;
    createdAt: number;
    updatedAt: number;
  },
  agentId: string,
) {
  const createdAt = isoFromMs(item.createdAt);
  const updatedAt = isoFromMs(item.updatedAt);
  return {
    id: item.id,
    agentId: item.agentId ?? agentId,
    name: item.name,
    instruction: item.prompt,
    active: !item.paused,
    timezone: item.timezone,
    trigger: {
      id: item.id,
      routineId: item.id,
      schedule: { kind: "daily" as const, time: clockTime(item.hour, item.minute) },
      nextRunAt: isoFromMs(item.nextRunAt),
      createdAt,
      updatedAt,
    },
    createdAt,
    updatedAt,
  };
}

async function listMcpConfigs(api: ReturnType<typeof createLocalWorkspaceApi>) {
  return (await api.listMcpServers()).servers.map(toMcpConfig);
}

export const createLocalWebRuntime: WebRuntimeFactory = (_accountId, events, accountFetch) => {
  const api = createLocalWorkspaceApi(accountFetch);
  const storage = createLocalStorageUsage(accountFetch);
  const conversations = new Map<string, string>();
  let revision = 1;
  let connected = false;

  async function conversationIdFor(agentId: string): Promise<string> {
    const cached = conversations.get(agentId);
    if (cached) return cached;
    const listed = await api.listConversations();
    const existing = listed.conversations.find((item) => item.agentId === agentId && !item.groupId);
    if (existing) {
      conversations.set(agentId, existing.id);
      return existing.id;
    }
    const created = await api.createConversation({ agentId });
    conversations.set(agentId, created.conversation.id);
    return created.conversation.id;
  }

  async function pageFor(agentId: string): Promise<ConversationPage> {
    const conversationId = await conversationIdFor(agentId);
    const result = await api.getConversation(conversationId);
    revision += 1;
    return {
      agentId,
      threadId: null,
      activeTurnId: null,
      revision,
      messages: result.messages.map(toMessage),
      references: {},
      pageInfo: { hasOlder: false, olderCursor: null },
      readState: emptyReads(),
    };
  }

  const request: TeamApiRequest = async (method, path, decode, body) => {
    if (path === TEAM_API_ROUTES.agents.status && method === "GET") {
      return decode(await buildStatus(api));
    }
    if (path === PROVIDERS_V8_ROUTES.apiKeyState) {
      const settings = await api.getSettings();
      const provider = isDynamicRecord(body) && isString(body.provider) ? body.provider : "";
      const local = PROVIDER_TO_LOCAL[provider];
      const saved = Boolean(
        local && (settings.providerKeys?.[local] || (settings.keyPresent && settings.provider === local)),
      );
      const status = saved ? "saved" : "missing";
      return decode({ status });
    }
    if (path === PROVIDERS_V8_ROUTES.apiKeySet) {
      if (!isDynamicRecord(body) || !isString(body.provider) || !isString(body.key)) {
        throw new Error("Enter a provider API key.");
      }
      const local = PROVIDER_TO_LOCAL[body.provider];
      if (!local) throw new Error("Choose Anthropic, Gemini, OpenAI or Ollama.");
      await api.saveSettings({
        provider: local,
        apiKey: local === "ollama" ? body.key.trim() || "ollama-local" : body.key,
        ...(local === "ollama" || body.provider === "opencode" ? { model: DEFAULT_OLLAMA_MODEL } : {}),
      });
      return decode({});
    }
    if (path === PROVIDERS_V8_ROUTES.apiKeyClear) {
      throw new Error("Clearing a saved key is not supported yet. Save a new key to replace it.");
    }
    if (
      path === PROVIDERS_V8_ROUTES.runtimesStatus ||
      path === PROVIDERS_V8_ROUTES.runtimesCheck ||
      path === PROVIDERS_V8_ROUTES.runtimesDownload ||
      path === PROVIDERS_V8_ROUTES.runtimesCancel
    ) {
      return decode({
        revision: 1,
        providers: (["claude", "codex", "antigravity", "opencode"] as const).map((id) => ({
          id: asProvider(id),
          phase: "ready",
          progress: null,
          message: null,
          version: null,
        })),
        toolRuntimes: [],
      });
    }
    const route = pathnameOf(path);
    if (route === AGENT_TASKS_ROUTES.list && method === "POST") {
      const agentId = isDynamicRecord(body) && isString(body.agentId) ? body.agentId : "";
      return decode({ agentId, tasks: [], limit: 4 });
    }
    if (
      (route === AGENT_TASKS_ROUTES.read ||
        route === AGENT_TASKS_ROUTES.start ||
        route === AGENT_TASKS_ROUTES.send ||
        route === AGENT_TASKS_ROUTES.stop ||
        route === AGENT_TASKS_ROUTES.close ||
        route === AGENT_TASKS_ROUTES.reopen) &&
      method === "POST"
    ) {
      throw new Error("Agent threads are not available on this server yet.");
    }
    const memoryMatch = /^\/v1\/agents\/([^/]+)\/memories(?:\/([^/]+))?$/u.exec(route);
    if (memoryMatch) {
      const agentId = decodeURIComponent(memoryMatch[1] ?? "");
      const memoryId = memoryMatch[2] ? decodeURIComponent(memoryMatch[2]) : undefined;
      const memories = createLocalMemoriesApi(api, (id) => {
        events.event(LOCAL_HOST_ID, { type: "memories-changed", agentId: id });
      });
      if (method === "GET" && !memoryId) return decode(await memories.listMemories(agentId));
      if (method === "POST" && !memoryId) {
        const text = isDynamicRecord(body) && isString(body.text) ? body.text : "";
        return decode(await memories.createMemory({ agentId, text }));
      }
      if (method === "PATCH" && memoryId) {
        const text = isDynamicRecord(body) && isString(body.text) ? body.text : "";
        return decode(await memories.updateMemory({ agentId, memoryId, text }));
      }
      if (method === "DELETE" && memoryId) {
        await memories.deleteMemory({ agentId, memoryId });
        return decode(undefined);
      }
      if (method === "DELETE" && !memoryId) {
        await memories.clearMemories(agentId);
        return decode(undefined);
      }
    }

    const routineMatch = /^\/v1\/agents\/([^/]+)\/routines(?:\/([^/]+))?(?:\/(test|runs))?$/u.exec(route);
    if (routineMatch) {
      const agentId = decodeURIComponent(routineMatch[1] ?? "");
      const routineId = routineMatch[2] ? decodeURIComponent(routineMatch[2]) : undefined;
      const action = routineMatch[3];
      const listed = await api.listSchedules();
      const forAgent = listed.schedules.filter((item) => item.agentId === agentId);
      if (method === "GET" && !routineId && !action) {
        return decode(forAgent.map((item) => scheduleToRoutine(item, agentId)));
      }
      if (method === "POST" && !routineId && !action) {
        if (!isDynamicRecord(body) || !isString(body.name) || !isString(body.instruction)) {
          throw new Error("Enter a name and instruction for the routine.");
        }
        const schedule = isDynamicRecord(body.schedule) ? body.schedule : null;
        const time =
          schedule && (schedule.kind === "daily" || schedule.kind === "weekdays") && isString(schedule.time)
            ? parseClock(schedule.time)
            : schedule && schedule.kind === "hourly" && typeof schedule.minute === "number"
              ? { hour: 0, minute: schedule.minute }
              : null;
        if (!time) throw new Error("This server only supports daily routines with a clock time (HH:MM).");
        const timezone = isString(body.timezone) && body.timezone.trim() ? body.timezone.trim() : "Asia/Bangkok";
        const created = await api.createSchedule({
          name: body.name.trim() || "Routine",
          prompt: body.instruction,
          hour: time.hour,
          minute: time.minute,
          timezone,
          agentId,
        });
        return decode(scheduleToRoutine(created.schedule, agentId));
      }
      if (routineId && method === "PATCH" && !action) {
        const existing = forAgent.find((item) => item.id === routineId);
        if (!existing) throw new Error("That routine was not found.");
        if (
          isDynamicRecord(body) &&
          typeof body.active === "boolean" &&
          body.name === undefined &&
          body.instruction === undefined &&
          body.schedule === undefined &&
          body.timezone === undefined
        ) {
          const updated = await api.setSchedulePaused(routineId, !body.active);
          return decode(scheduleToRoutine(updated.schedule, agentId));
        }
        const name = isDynamicRecord(body) && isString(body.name) ? body.name : existing.name;
        const prompt = isDynamicRecord(body) && isString(body.instruction) ? body.instruction : existing.prompt;
        const timezone =
          isDynamicRecord(body) && isString(body.timezone) && body.timezone.trim()
            ? body.timezone.trim()
            : existing.timezone;
        let hour = existing.hour;
        let minute = existing.minute;
        if (isDynamicRecord(body) && isDynamicRecord(body.schedule) && isString(body.schedule.time)) {
          const parsed = parseClock(body.schedule.time);
          if (!parsed) throw new Error("Use a clock time as HH:MM.");
          hour = parsed.hour;
          minute = parsed.minute;
        }
        const paused = isDynamicRecord(body) && typeof body.active === "boolean" ? !body.active : existing.paused;
        await api.deleteSchedule(routineId);
        const created = await api.createSchedule({
          name,
          prompt,
          hour,
          minute,
          timezone,
          agentId,
        });
        const fresh = paused ? (await api.setSchedulePaused(created.schedule.id, true)).schedule : created.schedule;
        return decode(scheduleToRoutine(fresh, agentId));
      }
      if (routineId && method === "DELETE" && !action) {
        await api.deleteSchedule(routineId);
        return decode(undefined);
      }
      if (routineId && method === "POST" && action === "test") {
        throw new Error("Testing a routine is not available on this server yet. It still runs on its schedule.");
      }
      if (routineId && method === "GET" && action === "runs") {
        return decode([]);
      }
      throw new Error("This routine action is not available on this server.");
    }

    if (route === MCP_ROUTES.list && method === "GET") {
      return decode(await listMcpConfigs(api));
    }
    if (route === MCP_ROUTES.save && method === "POST") {
      const config = isDynamicRecord(body) ? body.config : undefined;
      if (!isDynamicRecord(config) || !isString(config.name) || !isString(config.url)) {
        throw new Error("Enter a name and URL for the connector.");
      }
      if (isString(config.transport) && config.transport === "stdio") {
        throw new Error("This server only supports HTTP or SSE MCP connectors.");
      }
      const transport =
        isString(config.transport) && (config.transport === "sse" || config.transport === "http")
          ? config.transport
          : "http";
      const auth = mcpAuthFrom({
        id: isString(config.id) ? config.id : "",
        name: config.name,
        transport,
        enabled: true,
        command: "",
        args: [],
        env: [],
        envPassthrough: [],
        workingDirectory: "",
        url: config.url,
        headers: Array.isArray(config.headers)
          ? config.headers.flatMap((item) =>
              isDynamicRecord(item) && isString(item.key) && isString(item.value)
                ? [{ key: item.key, value: item.value }]
                : [],
            )
          : [],
      });
      // Bind every visible agent so MCP tools actually enter the chat tool loop.
      const agentIds = (await api.listAgents()).agents.map((item) => item.id);
      const existing =
        isString(config.id) && config.id
          ? (await api.listMcpServers()).servers.find((item) => item.id === config.id)
          : undefined;
      let serverId = existing?.id;
      if (existing) {
        await api.updateMcpServer(existing.id, {
          name: config.name,
          url: config.url,
          transport: existing.transport === "sse" ? "sse" : transport,
          ...auth,
        });
      } else {
        const created = await api.createMcpServer({
          name: config.name,
          url: config.url,
          transport,
          ...auth,
          agentIds,
        });
        serverId = created.server.id;
      }
      if (serverId) await api.setMcpAgents(serverId, agentIds);
      return decode(await listMcpConfigs(api));
    }
    if (route === MCP_ROUTES.remove && method === "POST") {
      const id = isDynamicRecord(body) && isString(body.mcpServerId) ? body.mcpServerId : "";
      if (!id) throw new Error("Choose a connector to remove.");
      await api.deleteMcpServer(id);
      return decode(await listMcpConfigs(api));
    }
    if (route === MCP_ROUTES.toggle && method === "POST") {
      return decode(await listMcpConfigs(api));
    }
    if (route === MCP_ROUTES.test && method === "POST") {
      const config = isDynamicRecord(body) ? body.config : undefined;
      const id = isDynamicRecord(config) && isString(config.id) ? config.id : "";
      const listed = await api.listMcpServers();
      let server = listed.servers.find((item) => item.id === id);
      if (!server) throw new Error("Save the connector first, then test it.");
      // Repair older connectors that were saved without agent access.
      if (server.agentIds.length === 0) {
        const agentIds = (await api.listAgents()).agents.map((item) => item.id);
        if (agentIds.length > 0) {
          server = (await api.setMcpAgents(server.id, agentIds)).server;
        }
      }
      return decode(mcpTestResult(server));
    }
    if (route.startsWith("/v1/workflows/")) {
      const action = route.slice("/v1/workflows/".length);
      const result = await api.workflowRequest(action, isDynamicRecord(body) ? body : {});
      if (
        action === "create" ||
        action === "rename" ||
        action === "delete" ||
        action === "save-graph" ||
        action === "restore-version"
      ) {
        const workflowId =
          (isDynamicRecord(body) && isString(body.workflowId) && body.workflowId) ||
          (isDynamicRecord(result) && isDynamicRecord(result.summary) && isString(result.summary.id)
            ? result.summary.id
            : "local");
        events.event(LOCAL_HOST_ID, { type: "workflows-changed", workflowId });
      }
      return decode(result);
    }
    throw new Error("This setting is not available on this server.");
  };

  const channelListeners = new Set<() => void>();
  const channels = createLocalChannels(api, (channelId) => {
    revision += 1;
    events.event(LOCAL_HOST_ID, { type: "channels-changed", channelId: channelId ?? "", revision });
    for (const listener of channelListeners) listener();
  });

  const runtime: WebWorkspaceRuntime = {
    admin: {
      request,
      download: request,
      team: {
        getPresence: async () => ({ serverId: LOCAL_HOST_ID, members: [], updatedAt: new Date().toISOString() }),
        listMembers: async () => [],
        listInvites: async () => [],
        createInvite: unavailable,
        updateMember: unavailable,
        removeMember: unavailable,
        revokeInvite: unavailable,
      },
    },
    browser: {
      startLiveView: unavailable,
      stopLiveView: async () => undefined,
      sendLiveViewInput: async () => undefined,
      onLiveViewEvent: () => () => undefined,
    },
    browserTabs: async () => [],
    openBrowserTab: unavailable,
    navigateBrowserTab: unavailable,
    reloadBrowserTab: unavailable,
    stopBrowserTab: unavailable,
    answerBrowserHttpSignIn: unavailable,
    closeBrowserTab: unavailable,
    takeBrowserControl: unavailable,
    releaseBrowserControl: unavailable,
    startBrowserTeach: unavailable,
    stopBrowserTeach: unavailable,
    respondToTakeover: async () => undefined,
    listHosts: async () => [LOCAL_HOST],
    leaveHost: unavailable,
    previewInvite: unavailable,
    acceptInvite: unavailable,
    async connect() {
      connected = true;
      events.connection({ hostId: LOCAL_HOST_ID, state: "online", message: null });
      // Seed Ollama only when nothing is configured yet — don't wipe Claude picks.
      // Also repair MCP connectors that were saved without agent bindings.
      void api
        .getSettings()
        .then(async (settings) => {
          const hasProvider =
            Boolean(settings.provider) &&
            (settings.keyPresent ||
              Boolean(settings.providerKeys?.anthropic) ||
              Boolean(settings.providerKeys?.openai) ||
              Boolean(settings.providerKeys?.gemini) ||
              Boolean(settings.providerKeys?.ollama));
          if (!hasProvider) {
            await api.saveSettings({
              provider: "ollama",
              apiKey: "ollama-local",
              model: DEFAULT_OLLAMA_MODEL,
            });
          }
          const [{ servers }, { agents }] = await Promise.all([api.listMcpServers(), api.listAgents()]);
          const agentIds = agents.map((item) => item.id);
          if (agentIds.length === 0) return;
          await Promise.all(
            servers
              .filter((server) => server.agentIds.length === 0)
              .map((server) => api.setMcpAgents(server.id, agentIds).catch(() => undefined)),
          );
        })
        .catch(() => undefined);
      return [
        "conversation-pagination",
        "agent-create-model",
        AGENT_TASKS_CAPABILITY,
        STORAGE_CAPABILITY,
        PROVIDERS_V8_CAPABILITY,
        CHANNEL_CHATS_CAPABILITY,
        MCP_SERVERS_CAPABILITY,
        WORKFLOWS_CAPABILITY,
      ];
    },
    async disconnect() {
      connected = false;
      events.connection({ hostId: LOCAL_HOST_ID, state: "offline", message: null });
    },
    async listAgents() {
      const [agents, conversationsList, settings] = await Promise.all([
        api.listAgents(),
        api.listConversations(),
        api.getSettings(),
      ]);
      const resolved = resolveCatalogModel(
        settings.model,
        settings.provider ? LOCAL_TO_CLIENT[settings.provider] : "opencode",
      );
      return agents.agents.map((agent) =>
        toSummary(
          agent,
          conversationsList.conversations.find((item) => item.agentId === agent.id && !item.groupId),
          resolved.provider,
          resolved.model,
        ),
      );
    },
    conversation: (agentId) => pageFor(agentId),
    conversationAround: (agentId) => pageFor(agentId),
    markRead: async () => emptyReads(),
    markUnreadFrom: async () => emptyReads(),
    conversationReads: async () => ({}),
    focusUse: async () => undefined,
    async send(agentId, text, fileIds) {
      const conversationId = await conversationIdFor(agentId);
      const result = await api.sendMessage(conversationId, text, fileIds);
      revision += 1;
      events.event(LOCAL_HOST_ID, { type: "conversation-invalidated", agentId, revision });
      return result.reply.id;
    },
    stop: async () => undefined,
    setTyping: () => undefined,
    setWorkflowSpot: () => undefined,
    queue: (agentId) => Promise.resolve(emptyQueue(agentId)),
    activeQueues: async (agentIds) => ({ queues: [], omitted: agentIds }),
    editQueue: async (input) => emptyQueue(input.agentId),
    cancelQueued: async () => undefined,
    steerQueued: async () => undefined,
    updateQueued: async () => undefined,
    reorderQueue: async () => undefined,
    approve: async () => undefined,
    answer: async () => undefined,
    async upload(file) {
      const result = await api.uploadFile({ file, scope: "personal" });
      const uploaded = result.file;
      return {
        id: uploaded.id,
        name: uploaded.name,
        size: uploaded.size,
        kind: uploaded.mime.startsWith("image/") ? "image" : "file",
        mimeType: uploaded.mime,
        previewKind: uploaded.mime.startsWith("image/") ? "image" : uploaded.mime.startsWith("text/") ? "text" : "none",
        previewUrl: null,
      };
    },
    cancelUpload: async () => undefined,
    discard: async () => undefined,
    download: (fileId) => storage.download(fileId),
    downloadPreview: (fileId) => storage.download(fileId),
    sharedFile: async () => {
      throw new Error("Shared file paths are not used on this server.");
    },
    workspaceFile: async () => {
      throw new Error("Workspace file paths are not used on this server.");
    },
    workspaceDirectory: async () => ({
      name: "/",
      path: "/",
      root: "/",
      parentPath: null,
      entries: [],
      truncated: false,
    }),
    react: async () => undefined,
    async setAvatar(agentId, image) {
      if (!image) {
        await api.updateAgent(agentId, { avatarUrl: null });
        return;
      }
      const blob = new Blob([image.bytes], { type: image.mimeType });
      const extension = image.mimeType === "image/png" ? "png" : image.mimeType === "image/webp" ? "webp" : "jpg";
      const file = new File([blob], `avatar.${extension}`, { type: image.mimeType });
      const uploaded = await api.uploadFile({ file, scope: "personal" });
      await api.updateAgent(agentId, { avatarUrl: api.downloadFileUrl(uploaded.file.id) });
    },
    agentAvatar: async (_agentId, avatarUrl) => avatarUrl,
    models: async () => MODEL_OPTIONS,
    status: () => buildStatus(api),
    vertexLive: {
      requestTicket: (agentId: string) => api.requestLiveTicket(agentId),
    },
    channels: {
      ...channels,
      setChannelImage: async (input) =>
        channels.readChannel({ channelId: input.channelId }).then((page) => page.channel),
      onListChanged: (listener: () => void) => {
        channelListeners.add(listener);
        return () => {
          channelListeners.delete(listener);
        };
      },
    },
    async createAgent(input) {
      const created = await api.createAgent({
        name: input.name,
        avatar: encodeAvatar(input),
        instructions: input.description,
      });
      const resolved = resolveCatalogModel(
        input.model ? String(input.model) : undefined,
        input.provider ? String(input.provider) : undefined,
      );
      const local = PROVIDER_TO_LOCAL[resolved.provider] ?? "ollama";
      if (local === "ollama") {
        await api.saveSettings({
          provider: "ollama",
          apiKey: "ollama-local",
          model: resolved.model,
        });
      } else {
        const settings = await api.getSettings();
        const hasKey = settings.providerKeys?.[local] || (settings.keyPresent && settings.provider === local);
        if (!hasKey) {
          throw new Error(
            local === "anthropic"
              ? "Add an Anthropic API key in Settings first."
              : "Add an API key in Settings before choosing a model.",
          );
        }
        await api.saveSettings({ provider: local, model: resolved.model });
      }
      if (input.initialMessage.trim()) {
        const conversationId = await conversationIdFor(created.agent.id);
        await api.sendMessage(conversationId, input.initialMessage).catch(() => undefined);
      }
      return toSummary(created.agent, undefined, resolved.provider, resolved.model);
    },
    async duplicateAgent(agentId) {
      const { agents } = await api.listAgents();
      const source = agents.find((item) => item.id === agentId);
      if (!source) throw new Error("The agent was not found.");
      const created = await api.createAgent({
        name: `${source.name} copy`,
        avatar: source.avatar,
        instructions: source.instructions,
        title: source.title,
      });
      return {
        agent: toSummary(created.agent, undefined, "opencode", DEFAULT_OLLAMA_MODEL),
        layout: { revision: 0, sections: [], order: ["people", "unassigned"], agentAssignments: {}, agentOrder: [] },
      };
    },
    async updateAgent(input) {
      await api.updateAgent(input.agentId, {
        ...(input.name ? { name: input.name } : {}),
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { instructions: input.description } : {}),
        ...(input.avatarSeed ? { avatar: encodeAvatar(input) } : {}),
      });
      if (input.provider || input.model) {
        const modelId = input.model ? String(input.model) : "";
        const providerId = input.provider ? String(input.provider) : "";
        // Prefer catalog inference so Ollama (opencode) picks don't collide with Claude.
        const fromCatalog = modelId ? MODEL_OPTIONS.find((item) => item.id === modelId)?.provider : undefined;
        const resolved = resolveCatalogModel(modelId || undefined, providerId || fromCatalog);
        const nextLocal = PROVIDER_TO_LOCAL[resolved.provider] ?? PROVIDER_TO_LOCAL[providerId];
        if (!nextLocal) throw new Error("Add an API key in Settings before choosing a model.");
        let settings = await api.getSettings();
        let hasKey = settings.providerKeys?.[nextLocal] || (settings.keyPresent && settings.provider === nextLocal);
        if (!hasKey && nextLocal === "ollama") {
          settings = await api.saveSettings({
            provider: "ollama",
            apiKey: "ollama-local",
            model: resolved.model,
          });
          hasKey = true;
        }
        // Gemini without a saved API key runs on Vertex through the VM (no key to paste).
        if (!hasKey && nextLocal === "gemini") {
          settings = await api.saveSettings({
            provider: "gemini",
            model: resolved.model,
          });
          hasKey = true;
        }
        if (!hasKey) {
          throw new Error(
            nextLocal === "anthropic"
              ? "Add an Anthropic API key in Settings first."
              : nextLocal === "openai"
                ? "Add an OpenAI API key in Settings first."
                : nextLocal === "gemini"
                  ? "Add a Gemini API key in Settings first."
                  : "Add an API key in Settings before choosing a model.",
          );
        }
        await api.saveSettings({
          provider: nextLocal,
          ...(nextLocal === "ollama" ? { apiKey: "ollama-local" } : {}),
          model: resolved.model,
        });
      }
    },
    async deleteAgent(agentId) {
      await api.deleteAgent(agentId);
      conversations.delete(agentId);
    },
    search: async () => ({ results: [], total: 0, nextCursor: null }),
    async dispose() {
      if (connected) await runtime.disconnect();
    },
  };
  return runtime;
};
