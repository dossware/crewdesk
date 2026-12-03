import type {
  AgentMemory,
  AgentTask,
  AgentTaskState,
  AgentTasksSnapshot,
  Channel,
  ChannelCommand,
  ChannelMessage,
  ChannelPage,
  ChannelSummary,
  McpServerConfig,
  McpTestResult,
  RoutineCalendar,
  StorageUsage,
  StoredFileRow,
} from "@openbot/contracts/ipc";
import { MASKED_MCP_SECRET, SIGNED_OUT_CHANNEL_MEMBER_ID } from "@openbot/contracts/ipc";
import type { TeamChannelsApi } from "@openbot/team-client/team-api-requests";
import type { AgentMemoriesApi } from "../conversation/memories-port";
import {
  createLocalWorkspaceApi,
  type LocalAgent,
  type LocalConversation,
  type LocalFile,
  type LocalGroup,
  type LocalMcpServer,
  type LocalMemory,
  type LocalMessage,
  type LocalTask,
} from "../local-workspace/local-workspace-api";
import type { ScheduleSource } from "../schedule/schedule-port";
import type { TasksSource } from "../tasks/tasks-port";

const LIBRARY_CAP_BYTES = 200 * 1024 * 1024;

export function isoFrom(ms: number): string {
  return new Date(ms).toISOString();
}

function clock(hour: number, minute: number): string {
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function taskState(status: LocalTask["status"]): AgentTaskState {
  if (status === "running") return "running";
  if (status === "queued") return "queued";
  return "closed";
}

function taskOutcome(status: LocalTask["status"]): AgentTask["outcome"] {
  if (status === "completed") return "completed";
  if (status === "failed") return "failed";
  if (status === "cancelled") return "interrupted";
  return null;
}

export function toAgentTask(task: LocalTask, agentId: string): AgentTask {
  const owner = task.agentId ?? agentId;
  return {
    id: task.id,
    agentId: owner,
    threadId: task.conversationId ?? task.id,
    origin: "user",
    title: task.title,
    state: taskState(task.status),
    outcome: taskOutcome(task.status),
    hold: null,
    activeTurnId: task.status === "running" ? task.id : null,
    progress: task.status === "running" ? `${task.step}/${task.stepCap}` : task.result,
    error: task.status === "failed" ? (task.result ?? task.log) : null,
    queuedMessages: [],
    createdAt: isoFrom(task.createdAt),
    updatedAt: isoFrom(task.updatedAt),
    closedAt: taskState(task.status) === "closed" ? isoFrom(task.updatedAt) : null,
  };
}

function previewKind(mime: string): StoredFileRow["previewKind"] {
  if (mime.startsWith("image/")) return "image";
  if (mime === "application/pdf") return "pdf";
  if (mime.startsWith("text/") || mime === "application/json") return "text";
  return "none";
}

export function toStoredFile(file: LocalFile): StoredFileRow {
  return {
    id: file.id,
    name: file.name,
    size: file.size,
    kind: file.mime.startsWith("image/") ? "image" : "file",
    mimeType: file.mime,
    previewKind: previewKind(file.mime),
    previewUrl: null,
    source: "workspace",
    agentId: null,
    conversation: null,
    messageId: null,
    createdAt: isoFrom(file.createdAt),
    status: "available",
    deletable: true,
  };
}

export function createLocalTasksSource(accountFetch: typeof fetch): TasksSource {
  const api = createLocalWorkspaceApi(accountFetch);
  return {
    async list(agentId) {
      const { tasks } = await api.listTasks();
      const items = tasks.filter((task) => !task.agentId || task.agentId === agentId);
      const snapshot: AgentTasksSnapshot = {
        agentId,
        tasks: items.map((task) => toAgentTask(task, agentId)),
        limit: 8,
      };
      return snapshot;
    },
    async read(input) {
      const { tasks } = await api.listTasks();
      const task = tasks.find((item) => item.id === input.taskId);
      const text = [task?.prompt, task?.log, task?.result].filter((part) => part && part.length > 0).join("\n\n");
      return {
        agentId: input.agentId,
        threadId: task?.conversationId ?? input.taskId,
        activeTurnId: task?.status === "running" ? input.taskId : null,
        revision: task?.updatedAt ?? 0,
        messages: text
          ? [
              {
                id: input.taskId,
                author: "assistant" as const,
                text,
                createdAt: isoFrom(task?.updatedAt ?? Date.now()),
                status: "completed" as const,
              },
            ]
          : [],
      };
    },
    async start(input) {
      const result = await api.startTask({
        agentId: input.agentId,
        prompt: input.text,
        title: input.text.slice(0, 80),
      });
      return toAgentTask(result.task, input.agentId);
    },
    async send() {
      return {};
    },
    async stop(input) {
      await api.cancelTask(input.taskId);
    },
    async close(input) {
      await api.cancelTask(input.taskId);
    },
    async reopen() {
      return;
    },
    onEvent(_serverId, _apply, reload) {
      const timer = window.setInterval(() => reload(), 4000);
      return () => window.clearInterval(timer);
    },
  };
}

export function createLocalScheduleSource(accountFetch: typeof fetch): ScheduleSource {
  const api = createLocalWorkspaceApi(accountFetch);
  return {
    async calendar() {
      const { schedules } = await api.listSchedules();
      const calendar: RoutineCalendar = {
        routines: schedules.map((item) => ({
          id: item.id,
          name: item.name,
          owner: item.agentId
            ? { kind: "agent" as const, agentId: item.agentId }
            : { kind: "agent" as const, agentId: "none" },
          active: !item.paused,
          timezone: item.timezone,
          schedule: { kind: "daily" as const, time: clock(item.hour, item.minute) },
        })),
        runs: schedules
          .filter((item) => item.nextRunAt)
          .map((item) => ({
            id: `${item.id}-next`,
            routineId: item.id,
            at: isoFrom(item.nextRunAt),
            status: item.paused ? ("cancelled" as const) : ("scheduled" as const),
          })),
      };
      return calendar;
    },
    onStale(_serverId, stale) {
      const timer = window.setInterval(() => stale(), 30_000);
      return () => window.clearInterval(timer);
    },
  };
}

export function createLocalStorageUsage(accountFetch: typeof fetch) {
  const api = createLocalWorkspaceApi(accountFetch);
  return {
    async getUsage(): Promise<StorageUsage> {
      const { files } = await api.listFiles();
      const used = files.reduce((sum, file) => sum + file.size, 0);
      return {
        scope: "host",
        agentId: null,
        conversationId: null,
        scannedAt: new Date().toISOString(),
        freeBytes: Math.max(0, LIBRARY_CAP_BYTES - used),
        breakdown: [{ category: "workspaces", bytes: used, removable: true }],
        agents: [],
        conversations: [],
        files: files.map(toStoredFile),
        truncated: false,
      };
    },
    async deleteFile(fileId: string) {
      await api.deleteFile(fileId);
    },
    async clear() {
      const { files } = await api.listFiles();
      for (const file of files) await api.deleteFile(file.id);
    },
    async download(fileId: string): Promise<{ name: string; mimeType: string; base64: string }> {
      const { files } = await api.listFiles();
      const file = files.find((item) => item.id === fileId);
      const response = await accountFetch(api.downloadFileUrl(fileId));
      const buffer = new Uint8Array(await response.arrayBuffer());
      let binary = "";
      for (const byte of buffer) binary += String.fromCharCode(byte);
      return {
        name: file?.name ?? "file",
        mimeType: file?.mime ?? "application/octet-stream",
        base64: btoa(binary),
      };
    },
    async folders() {
      const { files } = await api.listFiles();
      const names = [...new Set(files.map((file) => file.folder).filter((folder) => folder.length > 0))];
      return names.map((name) => ({ id: name, name, path: name }));
    },
  };
}

const emptyChannelMemories = async (): Promise<never[]> => [];
const ignore = async (): Promise<void> => undefined;

function toChannel(
  group: LocalGroup,
  last: { text: string; at: string; authorName: string } | null = null,
): ChannelSummary {
  return {
    id: group.id,
    name: group.name,
    title: "",
    instructions: "",
    members: group.agentIds.map((agentId) => ({ agentId })),
    leadAgentId: group.agentIds[0] ?? null,
    archived: false,
    revision: group.updatedAt,
    createdAt: isoFrom(group.createdAt),
    unreadCount: 0,
    activeTasks: 0,
    lastMessage: last ? { authorName: last.authorName, text: last.text, at: last.at } : null,
  };
}

function channelFrom(group: LocalGroup): Channel {
  const summary = toChannel(group);
  return {
    id: summary.id,
    name: summary.name,
    title: summary.title,
    instructions: summary.instructions,
    members: summary.members,
    leadAgentId: summary.leadAgentId,
    archived: summary.archived,
    revision: summary.revision,
    createdAt: summary.createdAt,
  };
}

function toChannelMessage(
  row: LocalMessage,
  channelId: string,
  sequence: number,
  agents: readonly LocalAgent[],
): ChannelMessage {
  const agent = row.agentId ? agents.find((item) => item.id === row.agentId) : undefined;
  const isUser = row.role === "user";
  return {
    id: row.id,
    channelId,
    sequence,
    author: isUser
      ? { kind: "member", id: SIGNED_OUT_CHANNEL_MEMBER_ID, name: "You" }
      : { kind: "agent", id: agent?.id ?? row.agentId ?? "agent", name: agent?.name ?? "Agent" },
    taskId: null,
    superseded: false,
    message: {
      id: row.id,
      author: isUser ? "user" : row.role === "system" ? "system" : "assistant",
      text: row.content,
      createdAt: isoFrom(row.createdAt),
      status: "completed",
      ...(row.agentId ? { senderAgentId: row.agentId } : {}),
    },
  };
}

async function conversationForGroup(
  api: ReturnType<typeof createLocalWorkspaceApi>,
  group: LocalGroup,
): Promise<LocalConversation> {
  const listed = await api.listConversations({ groupId: group.id });
  const existing = listed.conversations[0];
  if (existing) return existing;
  const created = await api.createConversation({ groupId: group.id });
  return created.conversation;
}

export function createLocalChannels(
  api: ReturnType<typeof createLocalWorkspaceApi>,
  onChanged: (channelId?: string) => void,
): TeamChannelsApi {
  async function loadGroup(channelId: string): Promise<LocalGroup> {
    const { groups } = await api.listGroups();
    const group = groups.find((item) => item.id === channelId);
    if (!group) throw new Error("The group was not found.");
    return group;
  }

  return {
    listChannels: async () => {
      const [{ groups }, { agents }] = await Promise.all([api.listGroups(), api.listAgents()]);
      const summaries: ChannelSummary[] = [];
      for (const group of groups) {
        const listed = await api.listConversations({ groupId: group.id });
        const conversation = listed.conversations[0];
        let last: { text: string; at: string; authorName: string } | null = null;
        if (conversation) {
          const page = await api.getConversation(conversation.id);
          const message = page.messages.at(-1);
          if (message) {
            const agent = message.agentId ? agents.find((item) => item.id === message.agentId) : undefined;
            last = {
              text: message.content,
              at: isoFrom(message.createdAt),
              authorName: message.role === "user" ? "You" : (agent?.name ?? "Agent"),
            };
          }
        }
        summaries.push(toChannel(group, last));
      }
      return summaries;
    },
    readChannel: async (input) => {
      const group = await loadGroup(input.channelId);
      const { agents } = await api.listAgents();
      const conversation = await conversationForGroup(api, group);
      const page = await api.getConversation(conversation.id);
      const messages = page.messages.map((row, index) => toChannelMessage(row, group.id, index + 1, agents));
      const channelPage: ChannelPage = {
        channel: channelFrom(group),
        messages,
        tasks: [],
        olderCursor: null,
        throughSequence: messages.length,
      };
      return channelPage;
    },
    channelCommand: async (command: ChannelCommand) => {
      if (command.type === "save") {
        const agentIds = command.draft.members.map((member) => member.agentId);
        const existing = await api
          .listGroups()
          .then((result) => result.groups.find((item) => item.id === command.channelId));
        const group = existing
          ? (await api.updateGroup(command.channelId, { name: command.draft.name, agentIds })).group
          : (await api.createGroup({ id: command.channelId, name: command.draft.name, agentIds })).group;
        onChanged(group.id);
        return channelFrom(group);
      }
      if (command.type === "archive") {
        await api.deleteGroup(command.channelId);
        onChanged(command.channelId);
        return {
          id: command.channelId,
          name: "",
          title: "",
          instructions: "",
          members: [],
          leadAgentId: null,
          archived: true,
          revision: Date.now(),
          createdAt: new Date().toISOString(),
        };
      }
      if (command.type === "send") {
        const group = await loadGroup(command.channelId);
        const conversation = await conversationForGroup(api, group);
        const text = command.recipientAgentId
          ? mentionLead(
              command.text,
              command.recipientAgentId,
              group,
              await api.listAgents().then((result) => result.agents),
            )
          : command.text;
        await api.sendMessage(conversation.id, text, command.attachmentDraftIds);
        onChanged(command.channelId);
        return channelFrom(group);
      }
      if (command.type === "read") {
        return channelFrom(await loadGroup(command.channelId));
      }
      throw new Error("This group action is not available on this server.");
    },
    listChannelMemories: () => emptyChannelMemories(),
    createChannelMemory: async () => {
      throw new Error("Group memories are not available on this server.");
    },
    updateChannelMemory: async () => {
      throw new Error("Group memories are not available on this server.");
    },
    deleteChannelMemory: ignore,
    clearChannelMemories: ignore,
    listChannelRoutines: async () => [],
    createChannelRoutine: async () => {
      throw new Error("Group schedules are not available here. Use the Schedule page.");
    },
    updateChannelRoutine: async () => {
      throw new Error("Group schedules are not available here. Use the Schedule page.");
    },
    deleteChannelRoutine: ignore,
    testChannelRoutine: async () => {
      throw new Error("Group schedules are not available here. Use the Schedule page.");
    },
    listChannelRoutineRuns: async () => [],
  };
}

function mentionLead(text: string, agentId: string, group: LocalGroup, agents: readonly LocalAgent[]): string {
  if (!group.agentIds.includes(agentId)) return text;
  const agent = agents.find((item) => item.id === agentId);
  if (!agent) return text;
  const mention = `@${agent.name}`;
  return text.includes(mention) ? text : `${mention} ${text}`.trim();
}

export function toAgentMemory(memory: LocalMemory): AgentMemory {
  const at = isoFrom(memory.createdAt);
  return {
    id: memory.id,
    agentId: memory.agentId,
    text: memory.content,
    origin: "manual",
    sourceTurnId: null,
    createdAt: at,
    updatedAt: at,
  };
}

export function createLocalMemoriesApi(
  api: ReturnType<typeof createLocalWorkspaceApi>,
  onChanged: (agentId: string) => void,
): AgentMemoriesApi {
  return {
    listMemories: async (agentId) => {
      const { memories } = await api.listMemories(agentId);
      return memories.map(toAgentMemory);
    },
    getMemorySelection: async () => null,
    setMemoryInclusion: async () => ({ selections: [], usedBytes: 0, budgetBytes: 8192 }),
    createMemory: async ({ agentId, text }) => {
      const result = await api.createMemory({ agentId, content: text });
      onChanged(agentId);
      return toAgentMemory(result.memory);
    },
    updateMemory: async ({ agentId, memoryId, text }) => {
      const result = await api.updateMemory(memoryId, { content: text });
      onChanged(agentId);
      return toAgentMemory(result.memory);
    },
    deleteMemory: async ({ agentId, memoryId }) => {
      await api.deleteMemory(memoryId);
      onChanged(agentId);
    },
    clearMemories: async (agentId) => {
      await api.clearMemories(agentId);
      onChanged(agentId);
    },
    onEvent: () => () => undefined,
  };
}

export function toMcpConfig(server: LocalMcpServer): McpServerConfig {
  return {
    id: server.id,
    name: server.name,
    transport: server.transport === "sse" ? "sse" : "http",
    enabled: true,
    command: "",
    args: [],
    env: [],
    envPassthrough: [],
    workingDirectory: "",
    url: server.url,
    headers: server.authPresent ? [{ key: server.authHeader ?? "Authorization", value: MASKED_MCP_SECRET }] : [],
  };
}

export function mcpAuthFrom(config: McpServerConfig): { authHeader?: string; authToken?: string } {
  const header = config.headers[0];
  if (!header || header.value === MASKED_MCP_SECRET || !header.value.trim()) return {};
  return { authHeader: header.key || "Authorization", authToken: header.value };
}

export function mcpTestResult(server: LocalMcpServer): McpTestResult {
  return { toolCount: server.tools.length, error: null };
}
