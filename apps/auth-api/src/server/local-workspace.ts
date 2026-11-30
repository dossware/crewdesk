import { env } from "cloudflare:workers";
import { isDynamicRecord, isString } from "@openbot/contracts/runtime-values";
import { Effect, Result } from "effect";
import { readJsonObject } from "./json-body";
import { decryptApiKey, encryptApiKey } from "./local-workspace-crypto";
import { json } from "./request-auth";
import { requireWorkerBindings, type WorkerBindings } from "./types";

const PROVIDERS = ["anthropic", "openai", "gemini"] as const;
export type LocalProvider = (typeof PROVIDERS)[number];

const FLAME_STYLES = ["aura", "blaze", "wisps"] as const;
const FLAME_COLORS = ["blue", "red", "purple", "gold"] as const;
const FLAME_SHAPES = ["knight", "mage", "beast", "rogue"] as const;
const DEFAULT_AVATAR = "aura.blue.knight";

function isAvatar(value: unknown): value is string {
  if (!isString(value)) return false;
  const [style, color, shape] = value.split(".");
  return (
    FLAME_STYLES.some((item) => item === style) &&
    FLAME_COLORS.some((item) => item === color) &&
    FLAME_SHAPES.some((item) => item === shape)
  );
}

const MODELS: Record<LocalProvider, string> = {
  anthropic: "claude-sonnet-4-5",
  openai: "gpt-4.1-mini",
  gemini: "gemini-2.0-flash",
};

const NAME_MAX = 80;
const INSTRUCTIONS_MAX = 4000;
const MESSAGE_MAX = 32_000;
const KEY_MIN = 8;
const KEY_MAX = 512;
const TITLE_MAX = 60;
const HISTORY_LIMIT = 40;
const PROVIDER_TIMEOUT_MS = 60_000;

interface SettingsRow {
  provider: string;
  key_ciphertext: string;
  key_iv: string;
  key_last4: string;
}

interface AgentRow {
  id: string;
  name: string;
  avatar: string;
  instructions: string;
  created_at: number;
  updated_at: number;
}

interface ConversationRow {
  id: string;
  agent_id: string;
  title: string;
  created_at: number;
  updated_at: number;
}

interface MessageRow {
  id: string;
  role: string;
  content: string;
  created_at: number;
}

function failure(status: number, code: string, message: string): Response {
  return json({ error: { code, message } }, status);
}

function isProvider(value: unknown): value is LocalProvider {
  return isString(value) && PROVIDERS.some((item) => item === value);
}

class ProviderError extends Error {
  readonly code = "provider_error";
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

function trimName(value: unknown): string | null {
  if (!isString(value)) return null;
  const name = value.trim().replace(/\s+/gu, " ");
  if (!name || name.length > NAME_MAX) return null;
  return name;
}

function trimInstructions(value: unknown): string | null {
  if (value === undefined || value === null) return "";
  if (!isString(value) || value.length > INSTRUCTIONS_MAX) return null;
  return value.trim();
}

function trimKey(value: unknown): string | null {
  if (!isString(value)) return null;
  const key = value.trim();
  if (key.length < KEY_MIN || key.length > KEY_MAX) return null;
  return key;
}

function last4(key: string): string {
  return key.slice(-4);
}

function titleFrom(content: string): string {
  const line = content.trim().replace(/\s+/gu, " ");
  if (line.length <= TITLE_MAX) return line || "New chat";
  return `${line.slice(0, TITLE_MAX - 1).trimEnd()}…`;
}

async function queryFirst<T>(database: D1Database, sql: string, ...values: unknown[]): Promise<T | null> {
  const result = await database
    .prepare(sql)
    .bind(...values)
    .first<T>();
  return result ?? null;
}

async function queryAll<T>(database: D1Database, sql: string, ...values: unknown[]): Promise<T[]> {
  const result = await database
    .prepare(sql)
    .bind(...values)
    .all<T>();
  return result.results ?? [];
}

async function queryRun(database: D1Database, sql: string, ...values: unknown[]): Promise<void> {
  await database
    .prepare(sql)
    .bind(...values)
    .run();
}

function encryptionSecret(bindings: WorkerBindings): string | null {
  const secret =
    bindings.WORKSPACE_KEY_SECRET?.trim() ||
    bindings.SITE_REPORT_HASH_SECRET?.trim() ||
    bindings.REMOTE_AUTH_WEBHOOK_SECRET?.trim() ||
    bindings.COMPANY_SIGN_IN_SECRET?.trim() ||
    "";
  return secret.length >= 16 ? secret : null;
}

function providerEndpoint(bindings: WorkerBindings, fallback: string): string {
  const base = bindings.WORKSPACE_PROVIDER_BASE_URL?.trim();
  if (!base) return fallback;
  try {
    const url = new URL(fallback);
    return new URL(`${url.pathname}${url.search}`, base).toString();
  } catch {
    return fallback;
  }
}

function publicAgent(row: AgentRow) {
  return {
    id: row.id,
    name: row.name,
    avatar: row.avatar,
    instructions: row.instructions,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function publicConversation(row: ConversationRow) {
  return {
    id: row.id,
    agentId: row.agent_id,
    title: row.title,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function publicMessage(row: MessageRow) {
  return { id: row.id, role: row.role, content: row.content, createdAt: row.created_at };
}

async function loadSettings(database: D1Database, userId: string): Promise<SettingsRow | null> {
  return queryFirst<SettingsRow>(
    database,
    "SELECT provider, key_ciphertext, key_iv, key_last4 FROM local_workspace_settings WHERE user_id = ?",
    userId,
  );
}

async function requireOwnedAgent(database: D1Database, userId: string, agentId: string): Promise<AgentRow | null> {
  return queryFirst<AgentRow>(
    database,
    "SELECT id, name, avatar, instructions, created_at, updated_at FROM local_workspace_agents WHERE id = ? AND user_id = ?",
    agentId,
    userId,
  );
}

async function requireOwnedConversation(
  database: D1Database,
  userId: string,
  conversationId: string,
): Promise<ConversationRow | null> {
  return queryFirst<ConversationRow>(
    database,
    "SELECT id, agent_id, title, created_at, updated_at FROM local_workspace_conversations WHERE id = ? AND user_id = ?",
    conversationId,
    userId,
  );
}

async function completeChat(options: {
  provider: LocalProvider;
  apiKey: string;
  instructions: string;
  history: MessageRow[];
  userMessage: string;
  bindings: WorkerBindings;
}): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS);
  try {
    if (options.provider === "anthropic") return await completeAnthropic(options, controller.signal);
    if (options.provider === "openai") return await completeOpenAi(options, controller.signal);
    return await completeGemini(options, controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

function historyTurns(history: MessageRow[]): { role: "user" | "assistant"; content: string }[] {
  const turns: { role: "user" | "assistant"; content: string }[] = [];
  for (const row of history) {
    if (row.role !== "user" && row.role !== "assistant") continue;
    if (!row.content.trim()) continue;
    turns.push({ role: row.role, content: row.content });
  }
  return turns.slice(-HISTORY_LIMIT);
}

async function readProviderJson(response: Response) {
  const text = await response.text();
  try {
    const value = JSON.parse(text);
    return isDynamicRecord(value) ? value : null;
  } catch {
    return null;
  }
}

function providerFailure(status: number): never {
  const message =
    status === 401 || status === 403
      ? "The API key was refused. Check the key and provider."
      : status === 429
        ? "The provider rate-limited the request. Try again in a moment."
        : "The provider could not complete this request.";
  throw new ProviderError(message, status >= 400 && status < 600 ? status : 502);
}

function textFromAnthropic(body: Awaited<ReturnType<typeof readProviderJson>>): string | null {
  if (!body) return null;
  for (const part of Array.isArray(body.content) ? body.content : []) {
    if (!isDynamicRecord(part) || part.type !== "text" || !isString(part.text)) continue;
    const text = part.text.trim();
    if (text) return text;
  }
  return null;
}

function textFromOpenAi(body: Awaited<ReturnType<typeof readProviderJson>>): string | null {
  if (!body || !Array.isArray(body.choices)) return null;
  const first = body.choices[0];
  if (!isDynamicRecord(first) || !isDynamicRecord(first.message) || !isString(first.message.content)) return null;
  const text = first.message.content.trim();
  return text || null;
}

function textFromGemini(body: Awaited<ReturnType<typeof readProviderJson>>): string | null {
  if (!body || !Array.isArray(body.candidates)) return null;
  const first = body.candidates[0];
  if (!isDynamicRecord(first) || !isDynamicRecord(first.content) || !Array.isArray(first.content.parts)) return null;
  const text = first.content.parts
    .map((part) => (isDynamicRecord(part) && isString(part.text) ? part.text : ""))
    .join("")
    .trim();
  return text || null;
}

async function completeAnthropic(
  options: {
    apiKey: string;
    instructions: string;
    history: MessageRow[];
    userMessage: string;
    bindings: WorkerBindings;
  },
  signal: AbortSignal,
): Promise<string> {
  const messages = [...historyTurns(options.history), { role: "user" as const, content: options.userMessage }];
  const response = await fetch(providerEndpoint(options.bindings, "https://api.anthropic.com/v1/messages"), {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
      "anthropic-version": "2023-06-01",
      "x-api-key": options.apiKey,
    },
    body: JSON.stringify({
      model: MODELS.anthropic,
      max_tokens: 4096,
      system: options.instructions || undefined,
      messages,
    }),
  });
  if (!response.ok) providerFailure(response.status);
  const text = textFromAnthropic(await readProviderJson(response));
  if (!text) providerFailure(502);
  return text;
}

async function completeOpenAi(
  options: {
    apiKey: string;
    instructions: string;
    history: MessageRow[];
    userMessage: string;
    bindings: WorkerBindings;
  },
  signal: AbortSignal,
): Promise<string> {
  const messages: { role: string; content: string }[] = [];
  if (options.instructions) messages.push({ role: "system", content: options.instructions });
  for (const turn of historyTurns(options.history)) messages.push(turn);
  messages.push({ role: "user", content: options.userMessage });
  const response = await fetch(providerEndpoint(options.bindings, "https://api.openai.com/v1/chat/completions"), {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${options.apiKey}`,
    },
    body: JSON.stringify({ model: MODELS.openai, messages }),
  });
  if (!response.ok) providerFailure(response.status);
  const text = textFromOpenAi(await readProviderJson(response));
  if (!text) providerFailure(502);
  return text;
}

async function completeGemini(
  options: {
    apiKey: string;
    instructions: string;
    history: MessageRow[];
    userMessage: string;
    bindings: WorkerBindings;
  },
  signal: AbortSignal,
): Promise<string> {
  const contents = historyTurns(options.history).map((turn) => ({
    role: turn.role === "assistant" ? "model" : "user",
    parts: [{ text: turn.content }],
  }));
  contents.push({ role: "user", parts: [{ text: options.userMessage }] });
  const response = await fetch(
    providerEndpoint(
      options.bindings,
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent",
    ),
    {
      method: "POST",
      signal,
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": options.apiKey,
      },
      body: JSON.stringify({
        system_instruction: options.instructions ? { parts: [{ text: options.instructions }] } : undefined,
        contents,
      }),
    },
  );
  if (!response.ok) providerFailure(response.status);
  const text = textFromGemini(await readProviderJson(response));
  if (!text) providerFailure(502);
  return text;
}

export const handleLocalWorkspace: (
  request: Request,
  path: string,
  userId: string,
) => Effect.Effect<Response, unknown, never> = Effect.fn("LocalWorkspace.handle")(function* (
  request: Request,
  path: string,
  userId: string,
) {
  const bindings = requireWorkerBindings(env);
  const database = bindings.DB;
  const secret = encryptionSecret(bindings);
  if (!secret) return failure(503, "workspace_unavailable", "This server is missing a key-encryption secret.");

  if (path === "v1/local/settings" && request.method === "GET") {
    const row = yield* Effect.tryPromise(() => loadSettings(database, userId));
    return json({
      provider: row && isProvider(row.provider) ? row.provider : null,
      keyPresent: Boolean(row),
      keyLast4: row?.key_last4 ?? null,
    });
  }

  if (path === "v1/local/settings" && request.method === "PUT") {
    const body = yield* readJsonObject(request);
    if (!isProvider(body.provider)) return failure(400, "invalid_provider", "Choose Anthropic, Gemini or OpenAI.");
    const apiKey = trimKey(body.apiKey);
    const existing = yield* Effect.tryPromise(() => loadSettings(database, userId));
    if (!apiKey && !existing) return failure(400, "invalid_key", "Enter an API key.");
    const now = Date.now();
    if (apiKey) {
      const sealed = yield* Effect.tryPromise(() => encryptApiKey(secret, apiKey));
      yield* Effect.tryPromise(() =>
        queryRun(
          database,
          `INSERT INTO local_workspace_settings (user_id, provider, key_ciphertext, key_iv, key_last4, updated_at)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(user_id) DO UPDATE SET
               provider = excluded.provider,
               key_ciphertext = excluded.key_ciphertext,
               key_iv = excluded.key_iv,
               key_last4 = excluded.key_last4,
               updated_at = excluded.updated_at`,
          userId,
          body.provider,
          sealed.ciphertext,
          sealed.iv,
          last4(apiKey),
          now,
        ),
      );
      return json({ provider: body.provider, keyPresent: true, keyLast4: last4(apiKey) });
    }
    yield* Effect.tryPromise(() =>
      queryRun(
        database,
        "UPDATE local_workspace_settings SET provider = ?, updated_at = ? WHERE user_id = ?",
        body.provider,
        now,
        userId,
      ),
    );
    return json({ provider: body.provider, keyPresent: true, keyLast4: existing?.key_last4 ?? null });
  }

  if (path === "v1/local/agents" && request.method === "GET") {
    const rows = yield* Effect.tryPromise(() =>
      queryAll<AgentRow>(
        database,
        "SELECT id, name, avatar, instructions, created_at, updated_at FROM local_workspace_agents WHERE user_id = ? ORDER BY updated_at DESC",
        userId,
      ),
    );
    return json({ agents: rows.map(publicAgent) });
  }

  if (path === "v1/local/agents" && request.method === "POST") {
    const body = yield* readJsonObject(request);
    const name = trimName(body.name);
    const avatar = isAvatar(body.avatar) ? body.avatar : DEFAULT_AVATAR;
    const instructions = trimInstructions(body.instructions);
    if (!name) return failure(400, "invalid_name", "Enter a name for the agent.");
    if (instructions === null) return failure(400, "invalid_instructions", "The instructions are too long.");
    const now = Date.now();
    const row: AgentRow = {
      id: crypto.randomUUID(),
      name,
      avatar,
      instructions,
      created_at: now,
      updated_at: now,
    };
    yield* Effect.tryPromise(() =>
      queryRun(
        database,
        "INSERT INTO local_workspace_agents (id, user_id, name, avatar, instructions, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        row.id,
        userId,
        row.name,
        row.avatar,
        row.instructions,
        row.created_at,
        row.updated_at,
      ),
    );
    return json({ agent: publicAgent(row) }, 201);
  }

  const agentMatch = /^v1\/local\/agents\/([^/]+)$/u.exec(path);
  if (agentMatch) {
    const agentId = agentMatch[1];
    if (!agentId) return failure(404, "not_found", "The agent was not found.");
    const agent = yield* Effect.tryPromise(() => requireOwnedAgent(database, userId, decodeURIComponent(agentId)));
    if (!agent) return failure(404, "not_found", "The agent was not found.");
    if (request.method === "PATCH") {
      const body = yield* readJsonObject(request);
      const name = body.name === undefined ? agent.name : trimName(body.name);
      const avatar = body.avatar === undefined ? agent.avatar : body.avatar;
      const instructions = body.instructions === undefined ? agent.instructions : trimInstructions(body.instructions);
      if (!name) return failure(400, "invalid_name", "Enter a name for the agent.");
      if (!isAvatar(avatar)) return failure(400, "invalid_avatar", "Choose a valid avatar.");
      if (instructions === null) return failure(400, "invalid_instructions", "The instructions are too long.");
      const now = Date.now();
      yield* Effect.tryPromise(() =>
        queryRun(
          database,
          "UPDATE local_workspace_agents SET name = ?, avatar = ?, instructions = ?, updated_at = ? WHERE id = ? AND user_id = ?",
          name,
          avatar,
          instructions,
          now,
          agent.id,
          userId,
        ),
      );
      return json({ agent: publicAgent({ ...agent, name, avatar, instructions, updated_at: now }) });
    }
    if (request.method === "DELETE") {
      yield* Effect.tryPromise(async () => {
        const conversations = await queryAll<{ id: string }>(
          database,
          "SELECT id FROM local_workspace_conversations WHERE user_id = ? AND agent_id = ?",
          userId,
          agent.id,
        );
        for (const conversation of conversations) {
          await queryRun(database, "DELETE FROM local_workspace_messages WHERE conversation_id = ?", conversation.id);
        }
        await queryRun(
          database,
          "DELETE FROM local_workspace_conversations WHERE user_id = ? AND agent_id = ?",
          userId,
          agent.id,
        );
        await queryRun(database, "DELETE FROM local_workspace_agents WHERE id = ? AND user_id = ?", agent.id, userId);
      });
      return json({ deleted: true });
    }
  }

  if (path === "v1/local/conversations" && request.method === "GET") {
    const agentId = new URL(request.url).searchParams.get("agentId");
    const rows = yield* Effect.tryPromise(() =>
      agentId
        ? queryAll<ConversationRow>(
            database,
            "SELECT id, agent_id, title, created_at, updated_at FROM local_workspace_conversations WHERE user_id = ? AND agent_id = ? ORDER BY updated_at DESC",
            userId,
            agentId,
          )
        : queryAll<ConversationRow>(
            database,
            "SELECT id, agent_id, title, created_at, updated_at FROM local_workspace_conversations WHERE user_id = ? ORDER BY updated_at DESC",
            userId,
          ),
    );
    return json({ conversations: rows.map(publicConversation) });
  }

  if (path === "v1/local/conversations" && request.method === "POST") {
    const body = yield* readJsonObject(request);
    const requestedAgentId = body.agentId;
    if (!isString(requestedAgentId)) return failure(400, "invalid_agent", "Choose an agent.");
    const agent = yield* Effect.tryPromise(() => requireOwnedAgent(database, userId, requestedAgentId));
    if (!agent) return failure(404, "not_found", "The agent was not found.");
    const now = Date.now();
    const row: ConversationRow = {
      id: crypto.randomUUID(),
      agent_id: agent.id,
      title: "New chat",
      created_at: now,
      updated_at: now,
    };
    yield* Effect.tryPromise(() =>
      queryRun(
        database,
        "INSERT INTO local_workspace_conversations (id, user_id, agent_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
        row.id,
        userId,
        row.agent_id,
        row.title,
        row.created_at,
        row.updated_at,
      ),
    );
    return json({ conversation: publicConversation(row) }, 201);
  }

  const messageMatch = /^v1\/local\/conversations\/([^/]+)\/messages$/u.exec(path);
  if (messageMatch && request.method === "POST") {
    const conversationId = messageMatch[1];
    if (!conversationId) return failure(404, "not_found", "The conversation was not found.");
    const conversation = yield* Effect.tryPromise(() =>
      requireOwnedConversation(database, userId, decodeURIComponent(conversationId)),
    );
    if (!conversation) return failure(404, "not_found", "The conversation was not found.");
    const body = yield* readJsonObject(request);
    if (!isString(body.content) || !body.content.trim() || body.content.length > MESSAGE_MAX) {
      return failure(400, "invalid_message", "Enter a message.");
    }
    const content = body.content.trim();
    const settings = yield* Effect.tryPromise(() => loadSettings(database, userId));
    if (!settings || !isProvider(settings.provider)) {
      return failure(400, "missing_key", "Add an API key in Settings before you chat.");
    }
    const agent = yield* Effect.tryPromise(() => requireOwnedAgent(database, userId, conversation.agent_id));
    if (!agent) return failure(404, "not_found", "The agent was not found.");
    const opened = yield* Effect.result(
      Effect.tryPromise(() => decryptApiKey(secret, settings.key_ciphertext, settings.key_iv)),
    );
    if (Result.isFailure(opened)) {
      return failure(500, "key_unreadable", "The saved API key could not be read. Enter the key again in Settings.");
    }
    const apiKey = opened.success;
    const history = yield* Effect.tryPromise(() =>
      queryAll<MessageRow>(
        database,
        "SELECT id, role, content, created_at FROM local_workspace_messages WHERE conversation_id = ? ORDER BY created_at ASC",
        conversation.id,
      ),
    );
    const now = Date.now();
    const userMessage: MessageRow = {
      id: crypto.randomUUID(),
      role: "user",
      content,
      created_at: now,
    };
    yield* Effect.tryPromise(() =>
      queryRun(
        database,
        "INSERT INTO local_workspace_messages (id, conversation_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)",
        userMessage.id,
        conversation.id,
        userMessage.role,
        userMessage.content,
        userMessage.created_at,
      ),
    );
    const provider = settings.provider;
    if (!isProvider(provider)) {
      return failure(400, "missing_key", "Add an API key in Settings before you chat.");
    }
    const completion = yield* Effect.result(
      Effect.tryPromise(() =>
        completeChat({
          provider,
          apiKey,
          instructions: agent.instructions,
          history,
          userMessage: content,
          bindings,
        }),
      ),
    );
    if (Result.isFailure(completion)) {
      const error = completion.failure;
      const status = error instanceof ProviderError ? error.status : 502;
      const message =
        error instanceof Error && error.message ? error.message : "The provider could not complete this request.";
      return failure(status >= 400 && status < 600 ? status : 502, "provider_error", message);
    }
    const replyText = completion.success;
    const reply: MessageRow = {
      id: crypto.randomUUID(),
      role: "assistant",
      content: replyText,
      created_at: Date.now(),
    };
    const title = conversation.title === "New chat" ? titleFrom(content) : conversation.title;
    yield* Effect.tryPromise(async () => {
      await queryRun(
        database,
        "INSERT INTO local_workspace_messages (id, conversation_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)",
        reply.id,
        conversation.id,
        reply.role,
        reply.content,
        reply.created_at,
      );
      await queryRun(
        database,
        "UPDATE local_workspace_conversations SET title = ?, updated_at = ? WHERE id = ? AND user_id = ?",
        title,
        reply.created_at,
        conversation.id,
        userId,
      );
      await queryRun(
        database,
        "UPDATE local_workspace_agents SET updated_at = ? WHERE id = ? AND user_id = ?",
        reply.created_at,
        conversation.agent_id,
        userId,
      );
    });
    return json({
      message: publicMessage(userMessage),
      reply: publicMessage(reply),
      conversation: publicConversation({ ...conversation, title, updated_at: reply.created_at }),
    });
  }

  const conversationMatch = /^v1\/local\/conversations\/([^/]+)$/u.exec(path);
  if (conversationMatch) {
    const conversationId = conversationMatch[1];
    if (!conversationId) return failure(404, "not_found", "The conversation was not found.");
    const conversation = yield* Effect.tryPromise(() =>
      requireOwnedConversation(database, userId, decodeURIComponent(conversationId)),
    );
    if (!conversation) return failure(404, "not_found", "The conversation was not found.");
    if (request.method === "GET") {
      const messages = yield* Effect.tryPromise(() =>
        queryAll<MessageRow>(
          database,
          "SELECT id, role, content, created_at FROM local_workspace_messages WHERE conversation_id = ? ORDER BY created_at ASC",
          conversation.id,
        ),
      );
      return json({ conversation: publicConversation(conversation), messages: messages.map(publicMessage) });
    }
    if (request.method === "DELETE") {
      yield* Effect.tryPromise(async () => {
        await queryRun(database, "DELETE FROM local_workspace_messages WHERE conversation_id = ?", conversation.id);
        await queryRun(
          database,
          "DELETE FROM local_workspace_conversations WHERE id = ? AND user_id = ?",
          conversation.id,
          userId,
        );
      });
      return json({ deleted: true });
    }
  }

  return failure(404, "not_found", "This path was not found.");
});
