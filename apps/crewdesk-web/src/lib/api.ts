import { z } from "zod";
import { t } from "./text";

const BASE_KEY = "crewdesk.base";
const TOKEN_KEY = "crewdesk.token";
const AUTHOR_NAME_KEY = "crewdesk.author";
const AUTHOR_ID = "person";

export class CrewdeskRequestError extends Error {
  readonly code: "offline" | "unauthorized" | "rejected";

  constructor(code: "offline" | "unauthorized" | "rejected", message: string) {
    super(message);
    this.name = "CrewdeskRequestError";
    this.code = code;
  }
}

export function problemMessage(error: unknown): string {
  if (error instanceof CrewdeskRequestError) return error.message;
  return t("crewdeskWeb.error.generic");
}

export function savedBase(): string {
  return sessionStorage.getItem(BASE_KEY) ?? "";
}

export function savedAuthorName(): string {
  return sessionStorage.getItem(AUTHOR_NAME_KEY) ?? t("crewdeskWeb.channel.defaultName");
}

export function saveAuthorName(name: string): void {
  sessionStorage.setItem(AUTHOR_NAME_KEY, name);
}

export function saveConnection(base: string, token: string): void {
  sessionStorage.setItem(BASE_KEY, base.trim().replace(/\/$/u, ""));
  const trimmed = token.trim();
  if (trimmed) sessionStorage.setItem(TOKEN_KEY, trimmed);
  else sessionStorage.removeItem(TOKEN_KEY);
}

const errorSchema = z.object({
  error: z.object({ message: z.string() }),
});

async function send<Schema extends z.ZodType>(
  path: string,
  schema: Schema,
  init?: RequestInit,
): Promise<z.output<Schema>> {
  const headers = new Headers(init?.headers);
  const token = sessionStorage.getItem(TOKEN_KEY);
  if (token) headers.set("authorization", `Bearer ${token}`);
  if (init?.body !== undefined) headers.set("content-type", "application/json");
  let response: Response;
  try {
    response = await fetch(`${savedBase()}${path}`, { ...init, headers });
  } catch {
    throw new CrewdeskRequestError("offline", t("crewdeskWeb.connect.failed"));
  }
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (!response.ok) {
    if (response.status === 401) {
      throw new CrewdeskRequestError("unauthorized", t("crewdeskWeb.connect.unauthorized"));
    }
    const parsedError = errorSchema.safeParse(payload);
    throw new CrewdeskRequestError(
      "rejected",
      parsedError.success ? parsedError.data.error.message : t("crewdeskWeb.error.generic"),
    );
  }
  const parsed = schema.safeParse(payload);
  if (!parsed.success) throw new CrewdeskRequestError("rejected", t("crewdeskWeb.error.generic"));
  return parsed.data;
}

function pageOf<Item extends z.ZodType>(item: Item) {
  return z.object({
    data: z.array(item),
    next_cursor: z.string().nullable(),
  });
}

const agentSchema = z.object({
  id: z.string(),
  name: z.string(),
  title: z.string(),
  provider: z.string(),
  model: z.string(),
});
export type Agent = z.infer<typeof agentSchema>;

const taskSchema = z.object({
  id: z.string(),
  title: z.string(),
  closed: z.boolean(),
});
export type AgentTask = z.infer<typeof taskSchema>;

const messageSchema = z.object({
  id: z.string(),
  text: z.string(),
  status: z.string(),
});
export type AgentMessage = z.infer<typeof messageSchema>;

const queueSchema = z.object({
  paused: z.boolean(),
  queued: z.number(),
});
export type QueueState = z.infer<typeof queueSchema>;

const channelSchema = z.object({
  id: z.string(),
  name: z.string(),
  title: z.string(),
});
export type Channel = z.infer<typeof channelSchema>;

const channelMessageSchema = z.object({
  id: z.string(),
  text: z.string(),
  author: z.object({ name: z.string() }),
});
export type ChannelMessage = z.infer<typeof channelMessageSchema>;

const channelTaskSchema = z.object({
  id: z.string(),
  instruction: z.string(),
  state: z.string(),
});
export type ChannelTask = z.infer<typeof channelTaskSchema>;

async function listPage<Item extends z.ZodType>(path: string, item: Item): Promise<Array<z.output<Item>>> {
  const page = await send(path, pageOf(item));
  return page.data;
}

export async function listAgents(): Promise<Agent[]> {
  return listPage("/api/v1/agents?limit=100", agentSchema);
}

export async function createAgent(input: {
  name: string;
  title: string;
  provider: string;
  model: string;
}): Promise<Agent> {
  return send("/api/v1/agents", agentSchema, {
    method: "POST",
    body: JSON.stringify({ ...input, description: "", instructions: "" }),
  });
}

export async function getAgent(agentId: string): Promise<Agent> {
  return send(`/api/v1/agents/${agentId}`, agentSchema);
}

export async function listTasks(agentId: string): Promise<AgentTask[]> {
  return listPage(`/api/v1/agents/${agentId}/tasks?limit=100`, taskSchema);
}

export async function createTask(agentId: string, title: string): Promise<AgentTask> {
  return send(`/api/v1/agents/${agentId}/tasks`, taskSchema, {
    method: "POST",
    body: JSON.stringify({ title, origin: "user" }),
  });
}

export async function closeTask(taskId: string): Promise<AgentTask> {
  return send(`/api/v1/tasks/${taskId}/close`, taskSchema, { method: "POST" });
}

export async function listMessages(agentId: string): Promise<AgentMessage[]> {
  return listPage(`/api/v1/agents/${agentId}/messages?limit=100`, messageSchema);
}

export async function sendMessage(agentId: string, text: string): Promise<AgentMessage[]> {
  const page = await send("/api/v1/messages", z.object({ data: z.array(messageSchema) }), {
    method: "POST",
    body: JSON.stringify({ recipientAgentIds: [agentId], senderKind: "user", text }),
  });
  return page.data;
}

export async function queueState(agentId: string): Promise<QueueState> {
  return send(`/api/v1/agents/${agentId}/queue`, queueSchema);
}

export async function setQueuePaused(agentId: string, paused: boolean): Promise<QueueState> {
  const action = paused ? "pause" : "resume";
  return send(`/api/v1/agents/${agentId}/queue/${action}`, queueSchema, { method: "POST" });
}

export async function listChannels(): Promise<Channel[]> {
  return listPage("/api/v1/channels?limit=100", channelSchema);
}

export async function createChannel(name: string): Promise<Channel> {
  return send("/api/v1/channels", channelSchema, {
    method: "POST",
    body: JSON.stringify({ name, title: name }),
  });
}

export async function getChannel(channelId: string): Promise<Channel> {
  return send(`/api/v1/channels/${channelId}`, channelSchema);
}

export async function listChannelMessages(channelId: string): Promise<ChannelMessage[]> {
  return listPage(`/api/v1/channels/${channelId}/messages?limit=100`, channelMessageSchema);
}

export async function postChannelMessage(channelId: string, authorName: string, text: string): Promise<ChannelMessage> {
  return send(`/api/v1/channels/${channelId}/messages`, channelMessageSchema, {
    method: "POST",
    body: JSON.stringify({ authorKind: "member", authorId: AUTHOR_ID, authorName, text }),
  });
}

export async function listChannelTasks(channelId: string): Promise<ChannelTask[]> {
  return listPage(`/api/v1/channels/${channelId}/tasks?limit=100`, channelTaskSchema);
}

export async function createChannelTask(channelId: string, instruction: string): Promise<ChannelTask> {
  return send(`/api/v1/channels/${channelId}/tasks`, channelTaskSchema, {
    method: "POST",
    body: JSON.stringify({ instruction }),
  });
}

export async function checkConnection(): Promise<"ok" | "offline" | "unauthorized"> {
  try {
    const health = await fetch(`${savedBase()}/healthz`);
    if (!health.ok) return "offline";
  } catch {
    return "offline";
  }
  try {
    await listAgents();
    return "ok";
  } catch (error) {
    if (error instanceof CrewdeskRequestError && error.code === "unauthorized") return "unauthorized";
    return "offline";
  }
}
