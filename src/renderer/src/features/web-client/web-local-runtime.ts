import type {
  AgentProviderRef,
  AgentStatus,
  ClientAgentModelOption,
  ClientAgentSummary,
  ConversationMessage,
  ConversationPage,
  ConversationReadState,
  CreateAgentInput,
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
import { AGENT_TASKS_CAPABILITY } from "@openbot/contracts/team-protocol/agent-tasks-v1";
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
  gemini: "gemini",
  anthropic: "anthropic",
  openai: "openai",
};

const LOCAL_TO_CLIENT: Record<LocalProvider, string> = {
  anthropic: "claude",
  openai: "codex",
  gemini: "gemini",
};

function asProvider(id: string): AgentProviderRef {
  return isAgentProviderRef(id) ? id : "claude";
}

const MODEL_OPTIONS: ClientAgentModelOption[] = [
  {
    provider: "claude",
    id: "claude-sonnet-4-5",
    name: "Claude Sonnet 4.5",
    description: "Anthropic",
    defaultReasoningEffort: "none",
    supportedReasoningEfforts: ["none", "low", "medium", "high"],
  },
  {
    provider: "codex",
    id: "gpt-4.1-mini",
    name: "GPT-4.1 mini",
    description: "OpenAI",
    defaultReasoningEffort: "none",
    supportedReasoningEfforts: ["none", "low", "medium", "high"],
  },
  {
    provider: asProvider("gemini"),
    id: "gemini-2.0-flash",
    name: "Gemini 2.0 Flash",
    description: "Google",
    defaultReasoningEffort: "none",
    supportedReasoningEfforts: ["none"],
  },
];

function seedFrom(agent: LocalAgent): {
  avatarSeed: string;
  avatarHue: 0 | 30 | 55 | 100 | 150 | 185 | 215 | 245 | 280 | 320 | null;
} {
  if (agent.avatar.startsWith("s/")) {
    const parts = agent.avatar.split("/");
    const seed = parts[1] ?? "agent";
    const hue = Number(parts[2]);
    const hues = [0, 30, 55, 100, 150, 185, 215, 245, 280, 320] as const;
    return {
      avatarSeed: seed,
      avatarHue: hues.find((item) => item === hue) ?? null,
    };
  }
  const hues = [0, 30, 55, 100, 150, 185, 215, 245, 280, 320] as const;
  const index = agent.id.split("").reduce((sum, char) => sum + char.charCodeAt(0), 0) % hues.length;
  return { avatarSeed: `agent-${agent.id.slice(0, 8).toLowerCase()}`, avatarHue: hues[index] ?? 215 };
}

function encodeAvatar(input: CreateAgentInput): string {
  return `s/${input.avatarSeed}/${input.avatarHue ?? ""}/${input.avatarColor ?? ""}`;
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
    avatarUrl: null,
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
  const chatReady = settings.keyPresent;
  const active = settings.provider ? LOCAL_TO_CLIENT[settings.provider] : null;
  return {
    phase: "ready",
    cliVersion: null,
    auth: { kind: "unknown" },
    providers: (["claude", "codex"] as const).map((id) => ({
      id,
      state: chatReady && active === id ? "available" : "sign-in-required",
      version: null,
      message: null,
      apiKeyInUse: chatReady && active === id,
    })),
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
      const status = settings.keyPresent && settings.provider === local ? "saved" : "missing";
      return decode({ status });
    }
    if (path === PROVIDERS_V8_ROUTES.apiKeySet) {
      if (!isDynamicRecord(body) || !isString(body.provider) || !isString(body.key)) {
        throw new Error("Enter a provider API key.");
      }
      const local = PROVIDER_TO_LOCAL[body.provider];
      if (!local) throw new Error("Choose Anthropic, Gemini or OpenAI.");
      await api.saveSettings({ provider: local, apiKey: body.key });
      return decode({});
    }
    if (path === PROVIDERS_V8_ROUTES.apiKeyClear) {
      throw new Error("Clearing a saved key is not supported yet. Save a new key to replace it.");
    }
    if (path === PROVIDERS_V8_ROUTES.runtimesStatus) {
      return decode({
        revision: 1,
        providers: (["claude", "codex"] as const).map((id) => ({
          id,
          phase: "ready",
          progress: null,
          message: null,
          version: null,
        })),
        toolRuntimes: [],
      });
    }
    const route = pathnameOf(path);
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
    if (route === MCP_ROUTES.list && method === "GET") {
      return decode(await listMcpConfigs(api));
    }
    if (route === MCP_ROUTES.save && method === "POST") {
      const config = isDynamicRecord(body) ? body.config : undefined;
      if (!isDynamicRecord(config) || !isString(config.name) || !isString(config.url)) {
        throw new Error("Enter a name and URL for the connector.");
      }
      if (isString(config.transport) && config.transport === "stdio") {
        throw new Error("This server only supports HTTP MCP connectors.");
      }
      const auth = mcpAuthFrom({
        id: isString(config.id) ? config.id : "",
        name: config.name,
        transport: "http",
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
      const existing =
        isString(config.id) && config.id
          ? (await api.listMcpServers()).servers.find((item) => item.id === config.id)
          : undefined;
      if (existing) {
        await api.updateMcpServer(existing.id, {
          name: config.name,
          url: config.url,
          transport: existing.transport,
          ...auth,
        });
      } else {
        await api.createMcpServer({ name: config.name, url: config.url, transport: "http", ...auth });
      }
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
      const server = listed.servers.find((item) => item.id === id);
      if (server) return decode(mcpTestResult(server));
      throw new Error("Save the connector first, then test it.");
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
      const provider = asProvider(settings.provider ? LOCAL_TO_CLIENT[settings.provider] : "claude");
      const model =
        MODEL_OPTIONS.find((item) => item.provider === provider)?.id ?? MODEL_OPTIONS[0]?.id ?? "claude-sonnet-4-5";
      return agents.agents.map((agent) =>
        toSummary(
          agent,
          conversationsList.conversations.find((item) => item.agentId === agent.id && !item.groupId),
          provider,
          model,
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
    async setAvatar() {
      return;
    },
    agentAvatar: async (_agentId, avatarUrl) => avatarUrl,
    models: async () => MODEL_OPTIONS,
    status: () => buildStatus(api),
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
      if (input.initialMessage.trim()) {
        const conversationId = await conversationIdFor(created.agent.id);
        await api.sendMessage(conversationId, input.initialMessage).catch(() => undefined);
      }
      const settings = await api.getSettings();
      const provider = asProvider(settings.provider ? LOCAL_TO_CLIENT[settings.provider] : "claude");
      const model = MODEL_OPTIONS.find((item) => item.provider === provider)?.id ?? "claude-sonnet-4-5";
      return toSummary(created.agent, undefined, provider, model);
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
        agent: toSummary(created.agent, undefined, "claude", "claude-sonnet-4-5"),
        layout: { revision: 0, sections: [], order: ["people", "unassigned"], agentAssignments: {}, agentOrder: [] },
      };
    },
    async updateAgent(input) {
      await api.updateAgent(input.agentId, {
        ...(input.name ? { name: input.name } : {}),
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { instructions: input.description } : {}),
        ...(input.avatarSeed
          ? { avatar: `s/${input.avatarSeed}/${input.avatarHue ?? ""}/${input.avatarColor ?? ""}` }
          : {}),
      });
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
