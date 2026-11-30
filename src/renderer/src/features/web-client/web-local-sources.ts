import type {
  AgentTask,
  AgentTaskState,
  AgentTasksSnapshot,
  RoutineCalendar,
  StorageUsage,
  StoredFileRow,
} from "@openbot/contracts/ipc";
import { createLocalWorkspaceApi, type LocalFile, type LocalTask } from "../local-workspace/local-workspace-api";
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
