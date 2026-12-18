import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { z } from "zod";
import { currentLang } from "@/hooks/use-lang";

const BASE_KEY = "crewdesk_server_origin";
const MODE_KEY = "crewdesk_login_mode";
const TOKEN_KEY = "crewdesk_api_token";
const AUTHOR_KEY = "crewdesk_author_name";
const AUTHOR_ID = "person";

export type LoginMode = "cloud" | "org";

export const CLOUD_ORIGIN = "https://crewdesk.dossware.com";

export function normalizeOrigin(raw: string): string {
  let s = raw.trim().replace(/\/+$/, "");
  if (!s) return "";
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  s = s.replace(/\/api\/v1$/i, "");
  return s.replace(/\/+$/, "");
}

const envOrigin = process.env.EXPO_PUBLIC_API_URL;
const defaultOrigin = normalizeOrigin(envOrigin || CLOUD_ORIGIN);

let apiOrigin = defaultOrigin;
let cachedToken = "";
export const appVersion = Constants.expoConfig?.version ?? "1.0.0";

async function readStore(key: string): Promise<string | null> {
  if (Platform.OS === "web") {
    return typeof localStorage !== "undefined" ? localStorage.getItem(key) : null;
  }
  return SecureStore.getItemAsync(key);
}

async function writeStore(key: string, value: string | null): Promise<void> {
  if (Platform.OS === "web") {
    if (typeof localStorage === "undefined") return;
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    return;
  }
  if (value === null) await SecureStore.deleteItemAsync(key);
  else await SecureStore.setItemAsync(key, value);
}

export class CrewdeskApiError extends Error {
  readonly code: "offline" | "unauthorized" | "rejected";

  constructor(code: "offline" | "unauthorized" | "rejected", message: string) {
    super(message);
    this.name = "CrewdeskApiError";
    this.code = code;
  }
}

export async function loadConnection(): Promise<{
  mode: LoginMode;
  origin: string;
  token: string;
  authorName: string;
}> {
  const [modeRaw, originRaw, tokenRaw, authorRaw] = await Promise.all([
    readStore(MODE_KEY),
    readStore(BASE_KEY),
    readStore(TOKEN_KEY),
    readStore(AUTHOR_KEY),
  ]);
  const mode: LoginMode = modeRaw === "org" ? "org" : "cloud";
  const origin = mode === "org" && originRaw ? normalizeOrigin(originRaw) : defaultOrigin;
  apiOrigin = origin || defaultOrigin;
  cachedToken = tokenRaw ?? "";
  return {
    mode,
    origin: apiOrigin,
    token: cachedToken,
    authorName: authorRaw || "Owner",
  };
}

export async function saveConnection(
  mode: LoginMode,
  originRaw: string,
  tokenRaw: string,
  authorName?: string,
): Promise<{ origin: string; token: string }> {
  const origin = normalizeOrigin(mode === "cloud" ? defaultOrigin : originRaw);
  if (!origin) {
    throw new CrewdeskApiError("rejected", currentLang() === "th" ? "กรุณาใส่ลิงก์เซิร์ฟเวอร์" : "Enter the server URL");
  }
  const token = tokenRaw.trim();
  apiOrigin = origin;
  cachedToken = token;
  const writes: Promise<void>[] = [
    writeStore(MODE_KEY, mode),
    writeStore(BASE_KEY, origin),
    writeStore(TOKEN_KEY, token || null),
  ];
  if (authorName !== undefined) {
    writes.push(writeStore(AUTHOR_KEY, authorName.trim() || "Owner"));
  }
  await Promise.all(writes);
  return { origin, token };
}

export async function clearToken(): Promise<void> {
  cachedToken = "";
  await writeStore(TOKEN_KEY, null);
}

const errorSchema = z.object({
  error: z.object({ message: z.string() }),
});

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

let onUnauthorized: () => void = () => {};
export function setUnauthorizedHandler(fn: () => void): void {
  onUnauthorized = fn;
}

async function send<Schema extends z.ZodType>(
  path: string,
  schema: Schema,
  init?: RequestInit,
): Promise<z.output<Schema>> {
  const headers = new Headers(init?.headers);
  if (cachedToken) headers.set("authorization", `Bearer ${cachedToken}`);
  if (init?.body !== undefined) headers.set("content-type", "application/json");
  let response: Response;
  try {
    response = await fetch(`${apiOrigin}${path}`, { ...init, headers });
  } catch {
    throw new CrewdeskApiError("offline", currentLang() === "th" ? "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้" : "Cannot reach the server");
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401) {
      onUnauthorized();
      throw new CrewdeskApiError(
        "unauthorized",
        currentLang() === "th" ? "โทเค็นไม่ถูกต้องหรือหมดอายุ" : "Invalid or expired API token",
      );
    }
    const parsedError = errorSchema.safeParse(payload);
    throw new CrewdeskApiError(
      "rejected",
      parsedError.success ? parsedError.data.error.message : `HTTP ${response.status}`,
    );
  }
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    throw new CrewdeskApiError(
      "rejected",
      currentLang() === "th" ? "รูปแบบข้อมูลจากเซิร์ฟเวอร์ไม่ถูกต้อง" : "Unexpected server response",
    );
  }
  return parsed.data;
}

async function listPage<Item extends z.ZodType>(path: string, item: Item): Promise<Array<z.output<Item>>> {
  const page = await send(path, pageOf(item));
  return page.data;
}

export async function checkConnection(): Promise<"ok" | "offline" | "unauthorized"> {
  try {
    const health = await fetch(`${apiOrigin}/healthz`);
    if (!health.ok) return "offline";
  } catch {
    return "offline";
  }
  try {
    await listAgents();
    return "ok";
  } catch (error) {
    if (error instanceof CrewdeskApiError && error.code === "unauthorized") return "unauthorized";
    return "offline";
  }
}

export async function listAgents(): Promise<Agent[]> {
  return listPage("/api/v1/agents?limit=100", agentSchema);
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
