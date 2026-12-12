import { env, waitUntil } from "cloudflare:workers";
import { storedFlameLook } from "@openbot/contracts/flame-avatar";
import { type DynamicRecord, isDynamicRecord, isString } from "@openbot/contracts/runtime-values";
import { Effect, Result } from "effect";
import { readJsonObject } from "./json-body";
import {
  type AgentScope,
  canEditAgent,
  isAgentScope,
  requestedScope,
  resolveAdminRole,
} from "./local-workspace-access";
import { formatBrowserResult, renderPdfWithBrowser, runBrowserAction } from "./local-workspace-browser";
import {
  decryptApiKey,
  decryptMcpAuth,
  decryptSearchKey,
  encryptApiKey,
  encryptMcpAuth,
  encryptSearchKey,
} from "./local-workspace-crypto";
import {
  DEFAULT_STEP_CAP,
  isStaleJob,
  isTaskStatus,
  type JobHooks,
  type JobTask,
  runJobLoop,
  taskStepPrompt,
} from "./local-workspace-jobs";
import {
  base64ToBytes,
  bytesToBase64,
  bytesToText,
  deleteLibraryBytes,
  isTextMime,
  type LibraryStore,
  libraryStorageKey,
  quotaExceeded,
  readLibraryBytes,
  sanitizeFileName,
  sanitizeFolder,
  textToBytes,
  writeLibraryBytes,
} from "./local-workspace-library";
import {
  assertRemoteHttpUrl,
  callMcpTool,
  isMcpTransport,
  listMcpTools,
  McpAuthError,
  type McpToolInfo,
  mcpToolName,
  parseTools,
} from "./local-workspace-mcp";
import {
  buildAuthorizeUrl,
  discoverMcpOAuth,
  exchangeAuthorizationCode,
  pkcePair,
  randomOAuthToken,
  refreshAccessToken,
  registerOAuthClient,
} from "./local-workspace-mcp-oauth";
import { type MemoryItem, selectRelevantMemories } from "./local-workspace-memory";
import { assertPublicHttpUrl, fetchPublicUrl } from "./local-workspace-net";
import {
  isLocalProvider,
  type LocalProvider,
  ProviderError,
  runToolLoop,
  VERTEX_GEMINI_KEY,
} from "./local-workspace-providers";
import { buildReportHtml } from "./local-workspace-report";
import {
  DEFAULT_SCHEDULE_TIMEZONE,
  isValidHour,
  isValidMinute,
  isValidTimeZone,
  nextDailyRun,
} from "./local-workspace-schedule";
import { formatSearchHits, isSearchProvider, type SearchProvider, webSearch } from "./local-workspace-search";
import {
  ASK_AGENT_MAX_DEPTH,
  agentsForReply,
  buildAgentSystemPrompt,
  DEFAULT_AVATAR,
  dispatchWorkspaceTool,
  emptyEffects,
  mergeEffects,
  type PublicAgent,
  type PublicFile,
  type PublicGroup,
  type PublicSchedule,
  type PublicTask,
  type RosterAgent,
  resolveRosterAgent,
  type StoredMediaFile,
  type ToolDefinition,
  titleFrom,
  WORKSPACE_TOOLS,
  type WorkspaceToolContext,
} from "./local-workspace-tools";
import { generateVertexImage } from "./local-workspace-vertex-image";
import { generateVertexSpeech, generateVertexVideo } from "./local-workspace-vertex-media";
import { handleLocalWorkflows } from "./local-workspace-workflows";
import { json } from "./request-auth";
import { requireWorkerBindings, type WorkerBindings } from "./types";

const NAME_MAX = 80;
const TITLE_MAX = 120;
const INSTRUCTIONS_MAX = 4000;
const MEMORY_MAX = 4000;
const MESSAGE_MAX = 32_000;
const KEY_MIN = 8;
const KEY_MAX = 512;
const AGENT_COLUMNS =
  "id, user_id, name, avatar, avatar_url, instructions, title, scope, provider, model, created_at, updated_at";
const CONVERSATION_COLUMNS = "id, agent_id, group_id, turn_agent_id, title, created_at, updated_at";
const MESSAGE_COLUMNS = "id, role, content, agent_id, created_at";

interface SettingsRow {
  provider: string;
  key_ciphertext: string;
  key_iv: string;
  key_last4: string;
  model: string | null;
}
interface ProviderKeyRow {
  provider: string;
  key_ciphertext: string;
  key_iv: string;
  key_last4: string;
}
interface SearchSettingsRow {
  provider: string;
  key_ciphertext: string | null;
  key_iv: string | null;
  key_last4: string | null;
  endpoint: string | null;
}
interface MemoryRow {
  id: string;
  user_id: string;
  agent_id: string;
  content: string;
  created_at: number;
}
interface AgentRow {
  id: string;
  user_id: string;
  name: string;
  avatar: string;
  avatar_url: string | null;
  instructions: string;
  title: string;
  scope: AgentScope;
  provider: string | null;
  model: string | null;
  created_at: number;
  updated_at: number;
}
interface ConversationRow {
  id: string;
  agent_id: string;
  group_id: string | null;
  turn_agent_id: string | null;
  title: string;
  created_at: number;
  updated_at: number;
}
interface MessageRow {
  id: string;
  role: string;
  content: string;
  agent_id: string | null;
  created_at: number;
}
interface GroupRow {
  id: string;
  name: string;
  created_at: number;
  updated_at: number;
  user_id?: string;
  scope?: string;
}
interface TaskRow {
  id: string;
  user_id: string;
  conversation_id: string | null;
  agent_id: string | null;
  title: string;
  prompt: string;
  status: string;
  step: number;
  step_cap: number;
  log: string;
  result: string | null;
  created_at: number;
  updated_at: number;
}
/** File extension for a generated or captured media type (used in the Library file name). */
function mediaExtension(mimeType: string): "jpg" | "png" | "wav" | "mp3" | "ogg" | "webm" | "mp4" | "pdf" | "bin" {
  if (mimeType.includes("jpeg") || mimeType.includes("jpg")) return "jpg";
  if (mimeType.includes("png")) return "png";
  if (mimeType.includes("wav")) return "wav";
  if (mimeType.includes("mpeg") || mimeType.includes("mp3")) return "mp3";
  if (mimeType.includes("ogg")) return "ogg";
  if (mimeType.includes("webm")) return "webm";
  if (mimeType.includes("mp4")) return "mp4";
  if (mimeType.includes("pdf")) return "pdf";
  return "bin";
}

interface FileRow {
  id: string;
  user_id: string;
  scope: string;
  folder: string;
  name: string;
  mime: string;
  size: number;
  storage_key: string;
  created_at: number;
  updated_at: number;
}
interface ScheduleRow {
  id: string;
  user_id: string;
  name: string;
  prompt: string;
  agent_id: string | null;
  group_id: string | null;
  hour: number;
  minute: number;
  timezone: string;
  paused: number;
  last_run_at: number | null;
  next_run_at: number;
  created_at: number;
  updated_at: number;
}
interface McpRow {
  id: string;
  name: string;
  url: string;
  transport: string;
  auth_header: string | null;
  auth_ciphertext: string | null;
  auth_iv: string | null;
  auth_present: number;
  tools_json: string;
  created_at: number;
  updated_at: number;
}

function failure(status: number, code: string, message: string): Response {
  return json({ error: { code, message } }, status);
}

function trimName(value: unknown): string | null {
  if (!isString(value)) return null;
  const name = value.trim().replace(/\s+/gu, " ");
  if (!name || name.length > NAME_MAX) return null;
  return name;
}

function trimTitle(value: unknown): string | null {
  if (!isString(value)) return null;
  const title = value.trim().replace(/\s+/gu, " ");
  if (title.length > TITLE_MAX) return null;
  return title;
}

function trimMemory(value: unknown): string | null {
  if (!isString(value)) return null;
  const content = value.trim();
  if (!content || content.length > MEMORY_MAX) return null;
  return content;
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

function encryptionSecret(bindings: Partial<WorkerBindings>): string | null {
  const secret =
    bindings.WORKSPACE_KEY_SECRET?.trim() ||
    bindings.SITE_REPORT_HASH_SECRET?.trim() ||
    bindings.REMOTE_AUTH_WEBHOOK_SECRET?.trim() ||
    bindings.COMPANY_SIGN_IN_SECRET?.trim() ||
    "";
  return secret.length >= 16 ? secret : null;
}

function unwrapProviderFailure(error: unknown): Error {
  if (error instanceof ProviderError) return error;
  if (error instanceof Error && error.cause !== undefined) return unwrapProviderFailure(error.cause);
  return error instanceof Error ? error : new Error("");
}

function providerEndpoint(bindings: Partial<WorkerBindings>, fallback: string): string {
  const base = bindings.WORKSPACE_PROVIDER_BASE_URL?.trim();
  if (!base) return fallback;
  try {
    const url = new URL(fallback);
    return new URL(`${url.pathname}${url.search}`, base).toString();
  } catch {
    return fallback;
  }
}

function providerBindings(bindings: Partial<WorkerBindings>) {
  return {
    endpoint: (fallback: string) => providerEndpoint(bindings, fallback),
    ollamaBaseUrl: () => bindings.WORKSPACE_OLLAMA_BASE_URL?.trim() || "https://ollama.dossware.com",
    vertexBridge: () => {
      const secret = encryptionSecret(bindings);
      return secret ? { port: bindings.VERTEX_LIVE_PORT?.trim() || "3101", secret } : null;
    },
  };
}

/** Library file I/O through the vertex-live bridge (real disk on the VM). */
function libraryStore(bindings: Partial<WorkerBindings>): LibraryStore {
  const call = async (
    op: "write" | "read" | "delete",
    payload: { key: string; data?: string },
  ): Promise<DynamicRecord | null> => {
    const secret = encryptionSecret(bindings);
    if (!secret) throw new Error("The Library is not configured on this server.");
    const port = bindings.VERTEX_LIVE_PORT?.trim() || "3101";
    const response = await fetch(`http://127.0.0.1:${port}/v1/local/library/${op}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-workspace-secret": secret },
      body: JSON.stringify(payload),
    });
    const text = await response.text();
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }
    if (!response.ok) {
      console.error("library-bridge", op, response.status, text.slice(0, 300));
      if (response.status === 404 && op === "read") throw new Error("The file was not found.");
      throw new Error(isDynamicRecord(body) && isString(body.error) ? body.error : `Library ${op} failed.`);
    }
    return isDynamicRecord(body) ? body : null;
  };
  return {
    async write(storageKey, bytes) {
      await call("write", { key: storageKey, data: bytesToBase64(bytes) });
    },
    async read(storageKey) {
      const body = await call("read", { key: storageKey });
      if (!isDynamicRecord(body) || !isString(body.data)) throw new Error("The file could not be read.");
      return base64ToBytes(body.data);
    },
    async remove(storageKey) {
      await call("delete", { key: storageKey });
    },
  };
}

function publicAgent(row: AgentRow): PublicAgent {
  return {
    id: row.id,
    name: row.name,
    avatar: row.avatar,
    avatarUrl: row.avatar_url,
    instructions: row.instructions,
    title: row.title ?? "",
    scope: isAgentScope(row.scope) ? row.scope : "personal",
    provider: isLocalProvider(row.provider) ? row.provider : null,
    model: row.model ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Parses an optional per-agent provider/model from a request body. undefined = not provided. */
function parseAgentModel(body: DynamicRecord): { provider?: LocalProvider | null; model?: string | null } | null {
  const out: { provider?: LocalProvider | null; model?: string | null } = {};
  if (body.provider !== undefined) {
    if (body.provider === null || body.provider === "") out.provider = null;
    else if (isLocalProvider(body.provider)) out.provider = body.provider;
    else return null;
  }
  if (body.model !== undefined) {
    if (body.model === null || body.model === "") out.model = null;
    else if (isString(body.model) && body.model.trim().length <= 120) out.model = body.model.trim();
    else return null;
  }
  return out;
}

type AgentRuntime =
  | { ok: true; provider: LocalProvider; apiKey: string; model: string | null }
  | { ok: false; message: string };

/**
 * Which provider/key/model one agent runs on: its own choice if set, otherwise the account default.
 * Gemini/Claude without a saved key use Vertex on this server, Ollama needs no key.
 */
async function resolveAgentRuntime(
  database: D1Database,
  secret: string,
  userId: string,
  agent: Pick<AgentRow, "provider" | "model"> | null,
  fallback: { provider: LocalProvider; apiKey: string; model: string | null },
): Promise<AgentRuntime> {
  const wanted = agent && isLocalProvider(agent.provider) ? agent.provider : null;
  if (!wanted) return { ok: true, ...fallback };
  if (wanted === fallback.provider) return { ok: true, ...fallback, model: agent?.model ?? fallback.model };
  const keyed = await loadProviderKey(database, userId, wanted);
  let apiKey: string | null = null;
  if (keyed) apiKey = await decryptApiKey(secret, keyed.key_ciphertext, keyed.key_iv).catch(() => null);
  if (!apiKey) {
    if (wanted === "ollama") apiKey = "ollama-local";
    else if (wanted === "gemini" || wanted === "anthropic") apiKey = VERTEX_GEMINI_KEY;
  }
  if (!apiKey) return { ok: false, message: `Add a ${wanted} API key in Settings first (this agent uses ${wanted}).` };
  return { ok: true, provider: wanted, apiKey, model: agent?.model ?? null };
}

function publicConversation(row: ConversationRow) {
  return {
    id: row.id,
    agentId: row.agent_id,
    groupId: row.group_id,
    turnAgentId: row.turn_agent_id,
    title: row.title,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function publicMessage(row: MessageRow) {
  return { id: row.id, role: row.role, content: row.content, agentId: row.agent_id, createdAt: row.created_at };
}

function publicGroup(row: GroupRow, agentIds: string[]): PublicGroup {
  return { id: row.id, name: row.name, agentIds, createdAt: row.created_at, updatedAt: row.updated_at };
}

function publicTask(row: TaskRow): PublicTask {
  return {
    id: row.id,
    title: row.title,
    prompt: row.prompt,
    status: row.status,
    step: row.step,
    stepCap: row.step_cap,
    log: row.log,
    result: row.result,
    conversationId: row.conversation_id,
    agentId: row.agent_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function publicFile(row: FileRow): PublicFile {
  return {
    id: row.id,
    name: row.name,
    folder: row.folder,
    scope: isAgentScope(row.scope) ? row.scope : "personal",
    mime: row.mime,
    size: row.size,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function publicSchedule(row: ScheduleRow): PublicSchedule {
  return {
    id: row.id,
    name: row.name,
    prompt: row.prompt,
    hour: row.hour,
    minute: row.minute,
    timezone: row.timezone,
    paused: row.paused === 1,
    agentId: row.agent_id,
    groupId: row.group_id,
    lastRunAt: row.last_run_at,
    nextRunAt: row.next_run_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function parseJsonArray(value: string): unknown[] {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function publicMcp(row: McpRow, agentIds: string[]) {
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    transport: row.transport,
    authHeader: row.auth_header,
    authPresent: row.auth_present === 1,
    tools: parseTools({ tools: parseJsonArray(row.tools_json) }),
    agentIds,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// Central key shared by everyone who has no key of their own (row id is not a real user id).
const SHARED_SETTINGS_USER_ID = "__shared__";

async function loadSettings(database: D1Database, userId: string): Promise<SettingsRow | null> {
  const own = await queryFirst<SettingsRow>(
    database,
    "SELECT provider, key_ciphertext, key_iv, key_last4, model FROM local_workspace_settings WHERE user_id = ?",
    userId,
  );
  if (own) return own;
  return queryFirst<SettingsRow>(
    database,
    "SELECT provider, key_ciphertext, key_iv, key_last4, model FROM local_workspace_settings WHERE user_id = ?",
    SHARED_SETTINGS_USER_ID,
  );
}

async function loadProviderKey(
  database: D1Database,
  userId: string,
  provider: LocalProvider,
): Promise<ProviderKeyRow | null> {
  const keyed = await queryFirst<ProviderKeyRow>(
    database,
    "SELECT provider, key_ciphertext, key_iv, key_last4 FROM local_workspace_provider_keys WHERE user_id = ? AND provider = ?",
    userId,
    provider,
  );
  if (keyed) return keyed;
  const settings = await loadSettings(database, userId);
  if (settings && settings.provider === provider) {
    return {
      provider: settings.provider,
      key_ciphertext: settings.key_ciphertext,
      key_iv: settings.key_iv,
      key_last4: settings.key_last4,
    };
  }
  const shared = await queryFirst<SettingsRow>(
    database,
    "SELECT provider, key_ciphertext, key_iv, key_last4, model FROM local_workspace_settings WHERE user_id = ? AND provider = ?",
    SHARED_SETTINGS_USER_ID,
    provider,
  );
  if (shared) {
    return {
      provider: shared.provider,
      key_ciphertext: shared.key_ciphertext,
      key_iv: shared.key_iv,
      key_last4: shared.key_last4,
    };
  }
  return null;
}

async function listProviderKeyFlags(database: D1Database, userId: string): Promise<Record<LocalProvider, boolean>> {
  const flags: Record<LocalProvider, boolean> = { anthropic: false, openai: false, gemini: false, ollama: false };
  const rows = await queryAll<{ provider: string }>(
    database,
    "SELECT provider FROM local_workspace_provider_keys WHERE user_id = ?",
    userId,
  );
  for (const row of rows) {
    if (isLocalProvider(row.provider)) flags[row.provider] = true;
  }
  const settings = await loadSettings(database, userId);
  if (settings && isLocalProvider(settings.provider)) flags[settings.provider] = true;
  return flags;
}

async function upsertProviderKey(
  database: D1Database,
  userId: string,
  provider: LocalProvider,
  sealed: { ciphertext: string; iv: string },
  suffix: string,
  now: number,
): Promise<void> {
  await queryRun(
    database,
    `INSERT INTO local_workspace_provider_keys (user_id, provider, key_ciphertext, key_iv, key_last4, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, provider) DO UPDATE SET
         key_ciphertext = excluded.key_ciphertext,
         key_iv = excluded.key_iv,
         key_last4 = excluded.key_last4,
         updated_at = excluded.updated_at`,
    userId,
    provider,
    sealed.ciphertext,
    sealed.iv,
    suffix,
    now,
  );
}

async function loadSearchSettings(database: D1Database, userId: string): Promise<SearchSettingsRow | null> {
  return queryFirst<SearchSettingsRow>(
    database,
    "SELECT provider, key_ciphertext, key_iv, key_last4, endpoint FROM local_workspace_search_settings WHERE user_id = ?",
    userId,
  );
}

function publicSearchSettings(row: SearchSettingsRow | null) {
  return {
    searchProvider: row && isSearchProvider(row.provider) ? row.provider : null,
    searchKeyPresent: Boolean(row?.key_ciphertext),
    searchKeyLast4: row?.key_last4 ?? null,
    searchEndpoint: row?.endpoint ?? null,
  };
}

function publicMemory(row: MemoryRow, agentName: string | null) {
  return {
    id: row.id,
    agentId: row.agent_id,
    agentName,
    content: row.content,
    createdAt: row.created_at,
  };
}

async function listAgentMemories(database: D1Database, agentId: string): Promise<MemoryItem[]> {
  const rows = await queryAll<MemoryRow>(
    database,
    "SELECT id, user_id, agent_id, content, created_at FROM local_workspace_memories WHERE agent_id = ? ORDER BY created_at DESC",
    agentId,
  );
  return rows.map((row) => ({ id: row.id, content: row.content, createdAt: row.created_at }));
}

async function loadUserEmail(database: D1Database, userId: string): Promise<string | null> {
  const row = await queryFirst<{ email: string }>(database, "SELECT email FROM users WHERE id = ?", userId);
  return row?.email ?? null;
}

async function ensureAdmin(database: D1Database, bindings: Partial<WorkerBindings>, userId: string): Promise<boolean> {
  const admins = await queryAll<{ user_id: string }>(database, "SELECT user_id FROM local_workspace_admins");
  const email = await loadUserEmail(database, userId);
  const role = resolveAdminRole({
    existingAdmins: admins.map((row) => row.user_id),
    userId,
    userEmail: email,
    ownerEmail: bindings.WORKSPACE_OWNER_EMAIL,
    ownerUserId: bindings.WORKSPACE_OWNER_USER_ID,
  });
  if (role.claim || (role.isAdmin && !admins.some((row) => row.user_id === userId))) {
    await queryRun(
      database,
      "INSERT OR IGNORE INTO local_workspace_admins (user_id, created_at) VALUES (?, ?)",
      userId,
      Date.now(),
    );
  }
  if (role.isAdmin) {
    try {
      await seedCentralWorkspace(database, userId);
    } catch {
      // Seeding must never block sign-in or settings.
    }
  }
  return role.isAdmin;
}

/** One shared agent + one shared workflow for the whole company workspace. */
async function seedCentralWorkspace(database: D1Database, userId: string): Promise<void> {
  const sharedAgent = await queryFirst<{ id: string }>(
    database,
    "SELECT id FROM local_workspace_agents WHERE scope = 'shared' LIMIT 1",
  );
  if (!sharedAgent) {
    await insertAgent(database, userId, {
      name: "เอเจนต์กลาง",
      avatar: DEFAULT_AVATAR,
      instructions:
        "You are the shared company agent for WE RENT THAI. Help every teammate. Prefer Thai when the user writes Thai.",
      title: "Central",
      scope: "shared",
    });
  } else if (sharedAgent) {
    // Repair earlier seed that used an invalid avatar string and broke listAgents decode.
    await queryRun(
      database,
      "UPDATE local_workspace_agents SET avatar = ? WHERE scope = 'shared' AND avatar = 'flame'",
      DEFAULT_AVATAR,
    );
  }
  const sharedGroup = await queryFirst<{ id: string }>(
    database,
    "SELECT id FROM local_workspace_groups WHERE scope = 'shared' LIMIT 1",
  );
  if (!sharedGroup) {
    const members = await queryAll<{ id: string }>(
      database,
      "SELECT id FROM local_workspace_agents WHERE scope = 'shared' ORDER BY created_at ASC",
    );
    if (members.length >= 2) {
      const created = await insertGroup(
        database,
        userId,
        "กลุ่มกลาง",
        members.map((member) => member.id),
      );
      await queryRun(database, "UPDATE local_workspace_groups SET scope = 'shared' WHERE id = ?", created.row.id);
    }
  }
  const sharedWorkflow = await queryFirst<{ id: string }>(
    database,
    "SELECT id FROM local_workspace_workflows WHERE COALESCE(scope, 'personal') = 'shared' LIMIT 1",
  );
  if (!sharedWorkflow) {
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const graphJson = JSON.stringify({ nodes: [], edges: [], strokes: [] });
    await queryRun(
      database,
      "INSERT INTO local_workspace_workflows (id, user_id, title, graph_json, revision, paused, webhook_secrets_json, scope, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      id,
      userId,
      "Workflow กลาง",
      graphJson,
      1,
      0,
      "{}",
      "shared",
      now,
      now,
    );
    await queryRun(
      database,
      "INSERT INTO local_workspace_workflow_versions (id, workflow_id, revision, kind, graph_json, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      crypto.randomUUID(),
      id,
      1,
      "create",
      graphJson,
      now,
    );
  }
}

async function requireVisibleAgent(database: D1Database, userId: string, agentId: string): Promise<AgentRow | null> {
  const row = await queryFirst<AgentRow>(
    database,
    `SELECT ${AGENT_COLUMNS} FROM local_workspace_agents WHERE id = ?`,
    agentId,
  );
  if (!row) return null;
  const scope = isAgentScope(row.scope) ? row.scope : "personal";
  const visible = scope === "shared" || row.user_id === userId;
  return visible ? { ...row, scope } : null;
}

async function listVisibleAgents(database: D1Database, userId: string): Promise<AgentRow[]> {
  const rows = await queryAll<AgentRow>(
    database,
    `SELECT ${AGENT_COLUMNS} FROM local_workspace_agents WHERE user_id = ? OR scope = 'shared' ORDER BY updated_at DESC`,
    userId,
  );
  return rows.map((row) => ({ ...row, scope: isAgentScope(row.scope) ? row.scope : "personal" }));
}

async function requireOwnedConversation(
  database: D1Database,
  userId: string,
  conversationId: string,
): Promise<ConversationRow | null> {
  return queryFirst<ConversationRow>(
    database,
    `SELECT ${CONVERSATION_COLUMNS} FROM local_workspace_conversations WHERE id = ? AND user_id = ?`,
    conversationId,
    userId,
  );
}

async function requireOwnedGroup(database: D1Database, userId: string, groupId: string): Promise<GroupRow | null> {
  return queryFirst<GroupRow>(
    database,
    "SELECT id, name, created_at, updated_at, user_id, scope FROM local_workspace_groups WHERE id = ? AND (user_id = ? OR scope = 'shared')",
    groupId,
    userId,
  );
}

/** Shared (central) groups can only be changed by their creator or a workspace admin. */
function canEditGroup(isAdmin: boolean, userId: string, group: GroupRow): boolean {
  return group.scope !== "shared" || isAdmin || group.user_id === userId;
}

async function groupMemberIds(database: D1Database, groupId: string): Promise<string[]> {
  const rows = await queryAll<{ agent_id: string }>(
    database,
    "SELECT agent_id FROM local_workspace_group_members WHERE group_id = ? ORDER BY added_at ASC",
    groupId,
  );
  return rows.map((row) => row.agent_id);
}

async function loadGroupMembers(database: D1Database, userId: string, groupId: string): Promise<AgentRow[]> {
  const members: AgentRow[] = [];
  for (const id of await groupMemberIds(database, groupId)) {
    const agent = await requireVisibleAgent(database, userId, id);
    if (agent) members.push(agent);
  }
  return members;
}

async function insertAgent(
  database: D1Database,
  userId: string,
  input: {
    name: string;
    avatar: string;
    avatarUrl?: string | null;
    instructions: string;
    title?: string;
    scope: AgentScope;
    provider?: LocalProvider | null;
    model?: string | null;
  },
): Promise<AgentRow> {
  const now = Date.now();
  const row: AgentRow = {
    id: crypto.randomUUID(),
    user_id: userId,
    name: input.name,
    avatar: input.avatar,
    avatar_url: input.avatarUrl ?? null,
    instructions: input.instructions,
    title: input.title ?? "",
    scope: input.scope,
    provider: input.provider ?? null,
    model: input.model ?? null,
    created_at: now,
    updated_at: now,
  };
  await queryRun(
    database,
    "INSERT INTO local_workspace_agents (id, user_id, name, avatar, avatar_url, instructions, title, scope, provider, model, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    row.id,
    row.user_id,
    row.name,
    row.avatar,
    row.avatar_url,
    row.instructions,
    row.title,
    row.scope,
    row.provider,
    row.model,
    row.created_at,
    row.updated_at,
  );
  return row;
}

async function insertGroup(
  database: D1Database,
  userId: string,
  name: string,
  agentIds: string[],
  id?: string,
): Promise<{ row: GroupRow; agentIds: string[] }> {
  const unique = [...new Set(agentIds)];
  const now = Date.now();
  const row: GroupRow = {
    id: id?.trim() ? id.trim() : crypto.randomUUID(),
    name,
    created_at: now,
    updated_at: now,
  };
  await queryRun(
    database,
    "INSERT INTO local_workspace_groups (id, user_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
    row.id,
    userId,
    row.name,
    row.created_at,
    row.updated_at,
  );
  for (const agentId of unique) {
    await queryRun(
      database,
      "INSERT INTO local_workspace_group_members (group_id, agent_id, added_at) VALUES (?, ?, ?)",
      row.id,
      agentId,
      now,
    );
  }
  return { row, agentIds: unique };
}

async function insertConversation(
  database: D1Database,
  userId: string,
  input: { agentId: string; groupId?: string | null; title?: string },
): Promise<ConversationRow> {
  const now = Date.now();
  const row: ConversationRow = {
    id: crypto.randomUUID(),
    agent_id: input.agentId,
    group_id: input.groupId ?? null,
    turn_agent_id: null,
    title: input.title ?? "New chat",
    created_at: now,
    updated_at: now,
  };
  await queryRun(
    database,
    "INSERT INTO local_workspace_conversations (id, user_id, agent_id, group_id, turn_agent_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    row.id,
    userId,
    row.agent_id,
    row.group_id,
    row.turn_agent_id,
    row.title,
    row.created_at,
    row.updated_at,
  );
  return row;
}

async function insertMessage(database: D1Database, conversationId: string, row: MessageRow): Promise<void> {
  await queryRun(
    database,
    "INSERT INTO local_workspace_messages (id, conversation_id, role, content, agent_id, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    row.id,
    conversationId,
    row.role,
    row.content,
    row.agent_id,
    row.created_at,
  );
}

async function insertTask(
  database: D1Database,
  userId: string,
  input: { title: string; prompt: string; agentId: string; conversationId?: string },
): Promise<TaskRow> {
  const now = Date.now();
  const row: TaskRow = {
    id: crypto.randomUUID(),
    user_id: userId,
    conversation_id: input.conversationId ?? null,
    agent_id: input.agentId,
    title: input.title,
    prompt: input.prompt,
    status: "queued",
    step: 0,
    step_cap: DEFAULT_STEP_CAP,
    log: "",
    result: null,
    created_at: now,
    updated_at: now,
  };
  await queryRun(
    database,
    "INSERT INTO local_workspace_tasks (id, user_id, conversation_id, agent_id, title, prompt, status, step, step_cap, log, result, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    row.id,
    row.user_id,
    row.conversation_id,
    row.agent_id,
    row.title,
    row.prompt,
    row.status,
    row.step,
    row.step_cap,
    row.log,
    row.result,
    row.created_at,
    row.updated_at,
  );
  return row;
}

async function loadTask(database: D1Database, taskId: string, userId?: string): Promise<TaskRow | null> {
  return userId
    ? queryFirst<TaskRow>(database, "SELECT * FROM local_workspace_tasks WHERE id = ? AND user_id = ?", taskId, userId)
    : queryFirst<TaskRow>(database, "SELECT * FROM local_workspace_tasks WHERE id = ?", taskId);
}

function taskFromRow(row: TaskRow): JobTask {
  return {
    id: row.id,
    title: row.title,
    prompt: row.prompt,
    status: isTaskStatus(row.status) ? row.status : "failed",
    step: row.step,
    stepCap: row.step_cap,
    log: row.log,
    result: row.result,
    conversationId: row.conversation_id,
    agentId: row.agent_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function saveJobTask(database: D1Database, task: JobTask, userId: string): Promise<void> {
  await queryRun(
    database,
    "UPDATE local_workspace_tasks SET status = ?, step = ?, log = ?, result = ?, updated_at = ? WHERE id = ? AND user_id = ?",
    task.status,
    task.step,
    task.log,
    task.result,
    task.updatedAt,
    task.id,
    userId,
  );
}

async function findOrCreateConversation(
  database: D1Database,
  userId: string,
  input: { agentId: string; groupId?: string | null },
): Promise<ConversationRow> {
  if (input.groupId) {
    const existing = await queryFirst<ConversationRow>(
      database,
      `SELECT ${CONVERSATION_COLUMNS} FROM local_workspace_conversations WHERE user_id = ? AND group_id = ? ORDER BY updated_at DESC`,
      userId,
      input.groupId,
    );
    if (existing) return existing;
    return insertConversation(database, userId, { agentId: input.agentId, groupId: input.groupId });
  }
  const existing = await queryFirst<ConversationRow>(
    database,
    `SELECT ${CONVERSATION_COLUMNS} FROM local_workspace_conversations WHERE user_id = ? AND agent_id = ? AND group_id IS NULL ORDER BY updated_at DESC`,
    userId,
    input.agentId,
  );
  if (existing) return existing;
  return insertConversation(database, userId, { agentId: input.agentId });
}

async function visibleFile(database: D1Database, userId: string, fileId: string): Promise<FileRow | null> {
  const row = await queryFirst<FileRow>(database, "SELECT * FROM local_workspace_files WHERE id = ?", fileId);
  if (!row) return null;
  if (row.scope === "shared" || row.user_id === userId) return row;
  return null;
}

async function usedLibraryBytes(database: D1Database, userId: string, scope: AgentScope): Promise<number> {
  const row =
    scope === "shared"
      ? await queryFirst<{ used: number }>(
          database,
          "SELECT COALESCE(SUM(size), 0) AS used FROM local_workspace_files WHERE scope = 'shared'",
        )
      : await queryFirst<{ used: number }>(
          database,
          "SELECT COALESCE(SUM(size), 0) AS used FROM local_workspace_files WHERE user_id = ? AND scope = 'personal'",
          userId,
        );
  return row?.used ?? 0;
}

function normalizeAuthValue(token: string): string {
  return token.includes(" ") ? token : `Bearer ${token}`;
}

function wantsImageGeneration(text: string, history: readonly { role: string; content: string }[] = []): boolean {
  const raw = text.trim();
  if (!raw || raw.length > 500) return false;
  if (
    /วาด|เจน\s*รูป|สร้างรูป|ทำรูป|generate\s+(an\s+)?image|draw\s+(a|me|an)?|make\s+(a\s+)?(picture|image|logo)|สร้าง\s*โลโก้|โลโก้/iu.test(
      raw,
    )
  ) {
    return true;
  }
  // Short follow-up after the agent offered to draw ("แมวน่ารักๆ", "sunset", …).
  if (raw.length > 80) return false;
  // Declines and unrelated requests ("ไม่ได้ต้องการรูปเว้ย", "ขอข่าว") are never draw requests.
  if (/ไม่(ได้)?\s*ต้อง|ไม่เอา|ไม่ใช่|ไม่ได้|\bno\b|\bnot\b|ข่าว|news|สรุป/iu.test(raw)) return false;
  const lastAssistant = [...history].reverse().find((item) => item.role === "assistant");
  if (!lastAssistant) return false;
  // A reply that already returned an image must not chain into another draw on the next message.
  if (/Generated image with|!\[|Open Library/iu.test(lastAssistant.content)) return false;
  return /วาด|draw|รูป|logo|โลโก้/iu.test(lastAssistant.content);
}

async function mcpAuthValue(secret: string, row: McpRow): Promise<string | undefined> {
  if (!row.auth_present || !row.auth_ciphertext || !row.auth_iv) return undefined;
  return decryptMcpAuth(secret, row.auth_ciphertext, row.auth_iv);
}

interface McpOauthRow {
  server_id: string;
  token_endpoint: string;
  client_id: string;
  resource: string;
  refresh_ciphertext: string | null;
  refresh_iv: string | null;
  access_expires_at: number;
}

/** Like mcpAuthValue, but refreshes an expiring OAuth access token first. */
async function freshMcpAuthValue(database: D1Database, secret: string, row: McpRow): Promise<string | undefined> {
  const oauth = await queryFirst<McpOauthRow>(
    database,
    "SELECT server_id, token_endpoint, client_id, resource, refresh_ciphertext, refresh_iv, access_expires_at FROM local_workspace_mcp_oauth WHERE server_id = ?",
    row.id,
  );
  const stale = oauth !== null && oauth.access_expires_at > 0 && oauth.access_expires_at - 60_000 < Date.now();
  if (!oauth || !stale || !oauth.refresh_ciphertext || !oauth.refresh_iv) return mcpAuthValue(secret, row);
  const refreshToken = await decryptMcpAuth(secret, oauth.refresh_ciphertext, oauth.refresh_iv);
  const next = await refreshAccessToken({
    tokenEndpoint: oauth.token_endpoint,
    refreshToken,
    clientId: oauth.client_id,
    resource: oauth.resource,
  });
  const authValue = `Bearer ${next.accessToken}`;
  const sealed = await encryptMcpAuth(secret, authValue);
  await queryRun(
    database,
    "UPDATE local_workspace_mcp_servers SET auth_ciphertext = ?, auth_iv = ?, auth_present = 1, updated_at = ? WHERE id = ?",
    sealed.ciphertext,
    sealed.iv,
    Date.now(),
    row.id,
  );
  if (next.refreshToken) {
    const rotated = await encryptMcpAuth(secret, next.refreshToken);
    await queryRun(
      database,
      "UPDATE local_workspace_mcp_oauth SET refresh_ciphertext = ?, refresh_iv = ?, access_expires_at = ? WHERE server_id = ?",
      rotated.ciphertext,
      rotated.iv,
      next.expiresAt,
      row.id,
    );
  } else {
    await queryRun(
      database,
      "UPDATE local_workspace_mcp_oauth SET access_expires_at = ? WHERE server_id = ?",
      next.expiresAt,
      row.id,
    );
  }
  return authValue;
}

async function addMcpConnectorRow(
  database: D1Database,
  input: {
    userId: string;
    agentId: string;
    name: string;
    url: string;
    authHeader: string | null;
    sealed: { ciphertext: string; iv: string } | null;
    tools: McpToolInfo[];
  },
): Promise<string> {
  const id = crypto.randomUUID();
  const now = Date.now();
  await queryRun(
    database,
    "INSERT INTO local_workspace_mcp_servers (id, user_id, name, url, transport, auth_header, auth_ciphertext, auth_iv, auth_present, tools_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    id,
    input.userId,
    input.name,
    input.url,
    "http",
    input.sealed ? input.authHeader : null,
    input.sealed?.ciphertext ?? null,
    input.sealed?.iv ?? null,
    input.sealed ? 1 : 0,
    JSON.stringify(input.tools),
    now,
    now,
  );
  await queryRun(
    database,
    "INSERT OR IGNORE INTO local_workspace_mcp_agent_access (server_id, agent_id) VALUES (?, ?)",
    id,
    input.agentId,
  );
  return id;
}

function publicBaseUrl(bindings: Partial<WorkerBindings>, request: Request): string {
  const configured = bindings.PUBLIC_URL?.trim().replace(/\/+$/u, "");
  return configured || new URL(request.url).origin;
}

const MCP_SIGN_IN_WINDOW_MS = 15 * 60 * 1000;

/**
 * Called from chat when the user gives an MCP URL. Connects it directly if it is
 * open; otherwise starts OAuth and returns a sign-in link for the chat to send.
 */
async function addMcpConnectorForAgent(options: {
  database: D1Database;
  userId: string;
  agentId: string;
  publicBase: string;
  input: { url: string; name?: string };
}): Promise<string> {
  const { database, userId, agentId, publicBase, input } = options;
  let url: string;
  try {
    url = assertRemoteHttpUrl(input.url);
  } catch (error) {
    return error instanceof Error ? error.message : "Enter a valid https URL for the MCP server.";
  }
  const agent = await requireVisibleAgent(database, userId, agentId);
  if (!agent) return "The agent was not found.";
  const hostLabel = new URL(url).hostname;
  try {
    const tools = await listMcpTools({ url, transport: "http" });
    const name = input.name || hostLabel;
    await addMcpConnectorRow(database, {
      userId,
      agentId,
      name,
      url,
      authHeader: null,
      sealed: null,
      tools,
    });
    return `Connected ${name} with ${tools.length} tools. ${agent.name} can use them now.`;
  } catch (error) {
    if (!(error instanceof McpAuthError)) {
      return error instanceof Error && error.message ? error.message : "The MCP server could not be reached.";
    }
    try {
      const meta = await discoverMcpOAuth(url, error.wwwAuthenticate);
      const name = input.name || meta.resourceName || hostLabel;
      const redirectUri = `${publicBase}/api/browser/v1/local/mcp/oauth/callback`;
      if (!meta.registrationEndpoint) {
        return `${name} needs sign-in, but its server does not allow automatic client registration, so Crewdesk cannot start sign-in for it. Ask the admin to add an access token in the connector settings.`;
      }
      const clientId = await registerOAuthClient(meta.registrationEndpoint, redirectUri, `Crewdesk (${name})`);
      const state = randomOAuthToken(32);
      const { verifier, challenge } = await pkcePair();
      const now = Date.now();
      await queryRun(
        database,
        "INSERT INTO local_workspace_mcp_oauth_flows (state, user_id, agent_id, name, url, token_endpoint, client_id, redirect_uri, code_verifier, resource, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        state,
        userId,
        agentId,
        name,
        url,
        meta.tokenEndpoint,
        clientId,
        redirectUri,
        verifier,
        meta.resource,
        now,
        now + MCP_SIGN_IN_WINDOW_MS,
      );
      const link = buildAuthorizeUrl({
        authorizeEndpoint: meta.authorizeEndpoint,
        clientId,
        redirectUri,
        state,
        challenge,
        resource: meta.resource,
      });
      return `${name} needs sign-in. Send this link to the user exactly as written: [Sign in to ${name}](${link})\nThe link expires in 15 minutes. After they sign in, the connector is saved and bound to ${agent.name}; they should ask again to use it.`;
    } catch (discoverError) {
      return discoverError instanceof Error && discoverError.message
        ? discoverError.message
        : "This MCP server needs sign-in, and Crewdesk could not start it.";
    }
  }
}

function callbackPage(message: string, status: number): Response {
  const body = `<!doctype html><meta charset="utf-8"><title>Crewdesk</title><body style="font-family:system-ui;padding:32px"><p>${message
    .replace(/&/gu, "&amp;")
    .replace(/</gu, "&lt;")
    .replace(/>/gu, "&gt;")}</p></body>`;
  return new Response(body, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

/** Public OAuth return URL for MCP connectors. Runs before the signed-in gate. */
export async function handleLocalMcpOAuthCallback(request: Request): Promise<Response> {
  const bindings = requireWorkerBindings(env);
  const database = bindings.DB;
  const secret = encryptionSecret(bindings);
  const params = new URL(request.url).searchParams;
  if (params.get("error")) return callbackPage("Sign-in was cancelled or failed. Ask Crewdesk to connect again.", 400);
  const code = params.get("code");
  const state = params.get("state");
  if (!code || !state || !secret) return callbackPage("This sign-in link is incomplete.", 400);
  const flow = await queryFirst<{
    user_id: string;
    agent_id: string;
    name: string;
    url: string;
    token_endpoint: string;
    client_id: string;
    redirect_uri: string;
    code_verifier: string;
    resource: string;
    expires_at: number;
  }>(database, "SELECT * FROM local_workspace_mcp_oauth_flows WHERE state = ?", state);
  if (!flow) return callbackPage("This sign-in link was already used or is not valid.", 400);
  await queryRun(database, "DELETE FROM local_workspace_mcp_oauth_flows WHERE state = ?", state);
  if (flow.expires_at < Date.now())
    return callbackPage("This sign-in link expired. Ask Crewdesk to connect again.", 400);
  try {
    const tokens = await exchangeAuthorizationCode({
      tokenEndpoint: flow.token_endpoint,
      code,
      verifier: flow.code_verifier,
      clientId: flow.client_id,
      redirectUri: flow.redirect_uri,
      resource: flow.resource,
    });
    const authValue = `Bearer ${tokens.accessToken}`;
    const tools = await listMcpTools({
      url: flow.url,
      transport: "http",
      headerName: "Authorization",
      authValue,
    });
    const sealed = await encryptMcpAuth(secret, authValue);
    const serverId = await addMcpConnectorRow(database, {
      userId: flow.user_id,
      agentId: flow.agent_id,
      name: flow.name,
      url: flow.url,
      authHeader: "Authorization",
      sealed,
      tools,
    });
    const refresh = tokens.refreshToken ? await encryptMcpAuth(secret, tokens.refreshToken) : null;
    await queryRun(
      database,
      "INSERT INTO local_workspace_mcp_oauth (server_id, token_endpoint, client_id, resource, refresh_ciphertext, refresh_iv, access_expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      serverId,
      flow.token_endpoint,
      flow.client_id,
      flow.resource,
      refresh?.ciphertext ?? null,
      refresh?.iv ?? null,
      tokens.expiresAt,
    );
    return callbackPage(
      `${flow.name} is connected with ${tools.length} tools. You can close this page and go back to Crewdesk.`,
      200,
    );
  } catch (error) {
    const message = error instanceof Error && error.message ? error.message : "Sign-in could not be completed.";
    return callbackPage(message, 502);
  }
}

// Workspace tools a workflow step may call (web, image, speech, PDF) — chat-only tools are not listed.
const WORKFLOW_TOOL_NAMES = new Set(["web_search", "fetch_url", "generate_image", "generate_speech", "create_pdf"]);

async function mcpToolsForAgent(
  database: D1Database,
  userId: string,
  agentId: string,
): Promise<{ tools: ToolDefinition[]; call: (name: string, input: DynamicRecord) => Promise<string> }> {
  const servers = await queryAll<McpRow>(
    database,
    `SELECT s.id, s.name, s.url, s.transport, s.auth_header, s.auth_ciphertext, s.auth_iv, s.auth_present, s.tools_json, s.created_at, s.updated_at
       FROM local_workspace_mcp_servers s
       JOIN local_workspace_mcp_agent_access a ON a.server_id = s.id
      WHERE s.user_id = ? AND a.agent_id = ?`,
    userId,
    agentId,
  );
  const tools: ToolDefinition[] = [];
  const byName = new Map<string, { server: McpRow; toolName: string }>();
  for (const server of servers) {
    for (const tool of parseTools({ tools: parseJsonArray(server.tools_json) })) {
      const name = mcpToolName(server.id, tool.name);
      tools.push({
        name,
        description: `${tool.description} (MCP: ${server.name})`.trim(),
        parameters: tool.parameters,
      });
      byName.set(name, { server, toolName: tool.name });
    }
  }
  return {
    tools,
    call: async (name, input) => {
      const match = byName.get(name);
      if (!match) return "That MCP tool is not available.";
      const secret = encryptionSecret(requireWorkerBindings(env));
      if (!secret) return "The MCP connector could not be unlocked.";
      const authValue = await freshMcpAuthValue(database, secret, match.server);
      if (!isMcpTransport(match.server.transport)) return "The MCP connector transport is invalid.";
      return callMcpTool({
        url: match.server.url,
        transport: match.server.transport,
        headerName: match.server.auth_header ?? undefined,
        authValue,
        name: match.toolName,
        arguments: input,
      });
    },
  };
}

function toRoster(row: AgentRow): RosterAgent {
  return {
    id: row.id,
    name: row.name,
    scope: isAgentScope(row.scope) ? row.scope : "personal",
    instructions: row.instructions,
  };
}

async function buildInstructions(database: D1Database, userId: string, agent: AgentRow, query = ""): Promise<string> {
  const visible = await listVisibleAgents(database, userId);
  const relevant = selectRelevantMemories(await listAgentMemories(database, agent.id), query || agent.instructions);
  return buildAgentSystemPrompt(
    toRoster(agent),
    visible.filter((item) => item.id !== agent.id).map(toRoster),
    relevant.map((item) => item.content),
  );
}

function createToolContext(options: {
  database: D1Database;
  bindings: Pick<WorkerBindings, "DB"> & Partial<WorkerBindings>;
  userId: string;
  isAdmin: boolean;
  secret: string;
  conversationId?: string;
  currentAgentId?: string;
  askDepth?: number;
  provider?: LocalProvider;
  apiKey?: string;
  model?: string | null;
  scheduleTask: (task: TaskRow) => void;
}): WorkspaceToolContext {
  const { database, bindings, userId, isAdmin, secret } = options;
  const root = libraryStore(bindings);
  const askDepth = options.askDepth ?? 0;
  // Saves generated or captured media to the Library. Browser screenshots go to the user's personal
  // Library (a page can show private information); generated images, speech, and video are shared.
  const storeGeneratedMedia = async (input: {
    bytes: Uint8Array;
    mimeType: string;
    requestedName: string | undefined;
    fallbackName: string;
    folder: string;
    scope: "personal" | "shared";
    model: string;
  }): Promise<StoredMediaFile> => {
    const ext = mediaExtension(input.mimeType);
    const rawName = input.requestedName?.trim() || `${input.fallbackName}-${Date.now()}.${ext}`;
    const name = sanitizeFileName(rawName.toLowerCase().endsWith(`.${ext}`) ? rawName : `${rawName}.${ext}`);
    if (!name) throw new Error("Enter a valid file name.");
    const folder = sanitizeFolder(input.folder);
    const scope = input.scope;
    const used = await usedLibraryBytes(database, userId, scope);
    if (quotaExceeded(used, input.bytes.byteLength)) throw new Error("The Library size limit was reached.");
    const id = crypto.randomUUID();
    const storageKey = libraryStorageKey(scope, userId, id);
    await writeLibraryBytes(root, storageKey, input.bytes);
    const now = Date.now();
    const row: FileRow = {
      id,
      user_id: userId,
      scope,
      folder,
      name,
      mime: input.mimeType,
      size: input.bytes.byteLength,
      storage_key: storageKey,
      created_at: now,
      updated_at: now,
    };
    await queryRun(
      database,
      "INSERT INTO local_workspace_files (id, user_id, scope, folder, name, mime, size, storage_key, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      row.id,
      row.user_id,
      row.scope,
      row.folder,
      row.name,
      row.mime,
      row.size,
      row.storage_key,
      row.created_at,
      row.updated_at,
    );
    const file = publicFile(row);
    return {
      ...file,
      downloadPath: `/api/browser/v1/local/library/${encodeURIComponent(file.id)}/content`,
      model: input.model,
    };
  };
  return {
    isAdmin,
    userId,
    conversationId: options.conversationId,
    currentAgentId: options.currentAgentId,
    askDepth,
    async listAgents() {
      return (await listVisibleAgents(database, userId)).map(toRoster);
    },
    async askAgent(query, message) {
      if (askDepth >= ASK_AGENT_MAX_DEPTH) throw new Error("The consultation depth limit was reached.");
      if (!options.provider || !options.apiKey) {
        throw new Error("Add an API key in Settings before consulting another agent.");
      }
      const visible = await listVisibleAgents(database, userId);
      const target = resolveRosterAgent(query, visible.map(toRoster));
      if (!target) throw new Error("That agent was not found.");
      if (target.id === options.currentAgentId) throw new Error("An agent cannot consult itself.");
      const row = visible.find((item) => item.id === target.id);
      if (!row) throw new Error("That agent was not found.");
      const from = options.currentAgentId ? visible.find((item) => item.id === options.currentAgentId) : null;
      const mcp = await mcpToolsForAgent(database, userId, row.id);
      const nested = createToolContext({
        ...options,
        currentAgentId: row.id,
        askDepth: askDepth + 1,
      });
      nested.callMcpTool = mcp.call;
      const instructions = await buildInstructions(database, userId, row, message);
      const runtime = await resolveAgentRuntime(database, secret, userId, row, {
        provider: options.provider,
        apiKey: options.apiKey,
        model: options.model ?? null,
      });
      if (!runtime.ok) throw new Error(runtime.message);
      return runToolLoop({
        provider: runtime.provider,
        apiKey: runtime.apiKey,
        model: runtime.model,
        instructions,
        history: [],
        userMessage: from ? `${from.name} asked you: ${message}` : message,
        tools: [...WORKSPACE_TOOLS, ...mcp.tools],
        dispatch: async (call) => (await dispatchWorkspaceTool(call, nested)).text,
        bindings: providerBindings(bindings),
      });
    },
    async createAgent(input) {
      return publicAgent(await insertAgent(database, userId, input));
    },
    async createGroup(input) {
      for (const agentId of input.agentIds) {
        const agent = await requireVisibleAgent(database, userId, agentId);
        if (!agent) throw new Error("One of the agents was not found.");
      }
      if (input.agentIds.length < 2) throw new Error("A group needs at least two agents.");
      const created = await insertGroup(database, userId, input.name, input.agentIds);
      return publicGroup(created.row, created.agentIds);
    },
    async addToGroup(input) {
      const group = await requireOwnedGroup(database, userId, input.groupId);
      if (!group) throw new Error("The group was not found.");
      if (!canEditGroup(isAdmin, userId, group)) throw new Error("Only an admin can change a shared group.");
      const now = Date.now();
      for (const agentId of input.agentIds) {
        const agent = await requireVisibleAgent(database, userId, agentId);
        if (!agent) throw new Error("One of the agents was not found.");
        await queryRun(
          database,
          "INSERT OR IGNORE INTO local_workspace_group_members (group_id, agent_id, added_at) VALUES (?, ?, ?)",
          group.id,
          agentId,
          now,
        );
      }
      await queryRun(database, "UPDATE local_workspace_groups SET updated_at = ? WHERE id = ?", now, group.id);
      return publicGroup({ ...group, updated_at: now }, await groupMemberIds(database, group.id));
    },
    async startTask(input) {
      const agent = await requireVisibleAgent(database, userId, input.agentId);
      if (!agent) throw new Error("The agent was not found.");
      const row = await insertTask(database, userId, input);
      options.scheduleTask(row);
      return publicTask(row);
    },
    async saveFile(input) {
      const name = sanitizeFileName(input.name);
      if (!name) throw new Error("Enter a valid file name.");
      const bytes = textToBytes(input.content);
      const used = await usedLibraryBytes(database, userId, input.scope);
      if (quotaExceeded(used, bytes.byteLength)) throw new Error("The Library size limit was reached.");
      const id = crypto.randomUUID();
      const storageKey = libraryStorageKey(input.scope, userId, id);
      await writeLibraryBytes(root, storageKey, bytes);
      const now = Date.now();
      const row: FileRow = {
        id,
        user_id: userId,
        scope: input.scope,
        folder: sanitizeFolder(input.folder),
        name,
        mime: "text/plain",
        size: bytes.byteLength,
        storage_key: storageKey,
        created_at: now,
        updated_at: now,
      };
      await queryRun(
        database,
        "INSERT INTO local_workspace_files (id, user_id, scope, folder, name, mime, size, storage_key, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        row.id,
        row.user_id,
        row.scope,
        row.folder,
        row.name,
        row.mime,
        row.size,
        row.storage_key,
        row.created_at,
        row.updated_at,
      );
      return publicFile(row);
    },
    async readFile(input) {
      const row = input.fileId
        ? await visibleFile(database, userId, input.fileId)
        : await queryFirst<FileRow>(
            database,
            "SELECT * FROM local_workspace_files WHERE name = ? AND (user_id = ? OR scope = 'shared') ORDER BY updated_at DESC",
            input.name,
            userId,
          );
      if (!row) throw new Error("The file was not found.");
      const bytes = await readLibraryBytes(root, row.storage_key);
      if (!isTextMime(row.mime)) return { name: row.name, content: `[binary file ${row.name}, ${row.size} bytes]` };
      return { name: row.name, content: bytesToText(bytes) };
    },
    async listFiles(input) {
      const rows = await queryAll<FileRow>(
        database,
        "SELECT * FROM local_workspace_files WHERE (user_id = ? OR scope = 'shared') ORDER BY updated_at DESC",
        userId,
      );
      return rows
        .filter(
          (row) =>
            (!input.folder || row.folder === sanitizeFolder(input.folder)) &&
            (!input.scope || row.scope === input.scope),
        )
        .map(publicFile);
    },
    async createSchedule(input) {
      const timezone = input.timezone && isValidTimeZone(input.timezone) ? input.timezone : DEFAULT_SCHEDULE_TIMEZONE;
      if (!isValidHour(input.hour) || !isValidMinute(input.minute)) throw new Error("Enter a valid time.");
      if (input.agentId) {
        const agent = await requireVisibleAgent(database, userId, input.agentId);
        if (!agent) throw new Error("The agent was not found.");
      }
      if (input.groupId) {
        const group = await requireOwnedGroup(database, userId, input.groupId);
        if (!group) throw new Error("The group was not found.");
      }
      const now = Date.now();
      const row: ScheduleRow = {
        id: crypto.randomUUID(),
        user_id: userId,
        name: input.name,
        prompt: input.prompt,
        agent_id: input.agentId ?? null,
        group_id: input.groupId ?? null,
        hour: input.hour,
        minute: input.minute,
        timezone,
        paused: 0,
        last_run_at: null,
        next_run_at: nextDailyRun(now, input.hour, input.minute, timezone),
        created_at: now,
        updated_at: now,
      };
      await queryRun(
        database,
        "INSERT INTO local_workspace_schedules (id, user_id, name, prompt, agent_id, group_id, hour, minute, timezone, paused, last_run_at, next_run_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        row.id,
        row.user_id,
        row.name,
        row.prompt,
        row.agent_id,
        row.group_id,
        row.hour,
        row.minute,
        row.timezone,
        row.paused,
        row.last_run_at,
        row.next_run_at,
        row.created_at,
        row.updated_at,
      );
      return publicSchedule(row);
    },
    async webSearch(query) {
      const row = await loadSearchSettings(database, userId);
      if (!row || !isSearchProvider(row.provider)) throw new Error("Add a search provider in Settings.");
      const apiKey =
        row.key_ciphertext && row.key_iv ? await decryptSearchKey(secret, row.key_ciphertext, row.key_iv) : undefined;
      const hits = await webSearch({
        provider: row.provider,
        query,
        apiKey,
        endpoint: row.endpoint ?? undefined,
      });
      return formatSearchHits(hits);
    },
    async fetchUrl(url) {
      const result = await fetchPublicUrl({ url });
      const text = result.text.length > 8000 ? result.text.slice(0, 8000) : result.text;
      return `Fetched ${result.url} (${result.contentType}):\n${text}`;
    },
    async remember(content) {
      const agentId = options.currentAgentId;
      if (!agentId) throw new Error("Memory is only available for an agent.");
      const agent = await requireVisibleAgent(database, userId, agentId);
      if (!agent) throw new Error("The agent was not found.");
      const now = Date.now();
      const id = crypto.randomUUID();
      await queryRun(
        database,
        "INSERT INTO local_workspace_memories (id, user_id, agent_id, content, created_at) VALUES (?, ?, ?, ?, ?)",
        id,
        userId,
        agentId,
        content,
        now,
      );
      return { id, content };
    },
    async recall(query) {
      const agentId = options.currentAgentId;
      if (!agentId) throw new Error("Memory is only available for an agent.");
      return selectRelevantMemories(await listAgentMemories(database, agentId), query);
    },
    async browserAction(input) {
      const sessionKey = `${userId}:${options.currentAgentId ?? options.conversationId ?? "default"}`;
      const result = await runBrowserAction(
        {
          sessionKey,
          action: input.action,
          url: input.url,
          target: input.target,
          text: input.text,
          submit: input.submit,
          key: input.key,
        },
        { browserBridgeSecret: bindings.BROWSER_BRIDGE_SECRET },
      );
      if (input.action !== "screenshot" || !result.screenshotBase64) {
        return { text: formatBrowserResult(result) };
      }
      const file = await storeGeneratedMedia({
        bytes: base64ToBytes(result.screenshotBase64),
        mimeType: "image/png",
        requestedName: input.name,
        fallbackName: "screenshot",
        folder: "Browser",
        scope: "personal",
        model: "chromium",
      });
      const caption = `Screenshot of ${result.title || result.url} saved to your Library as ${file.name}.`;
      return { text: `${caption}\n\n![${file.name}](${file.downloadPath})`, file };
    },
    async generateSpeech(input) {
      const speech = await generateVertexSpeech(
        { text: input.text, voice: input.voice },
        { workspaceKeySecret: encryptionSecret(bindings) ?? undefined, vertexLivePort: bindings.VERTEX_LIVE_PORT },
      );
      return storeGeneratedMedia({
        bytes: speech.bytes,
        mimeType: speech.mimeType,
        requestedName: input.name,
        fallbackName: "speech",
        folder: "Audio",
        scope: "shared",
        model: speech.model || "gemini-tts",
      });
    },
    async generateVideo(input) {
      const video = await generateVertexVideo(
        { prompt: input.prompt, durationSeconds: input.durationSeconds, aspectRatio: input.aspectRatio },
        { workspaceKeySecret: encryptionSecret(bindings) ?? undefined, vertexLivePort: bindings.VERTEX_LIVE_PORT },
      );
      return storeGeneratedMedia({
        bytes: video.bytes,
        mimeType: video.mimeType,
        requestedName: input.name,
        fallbackName: "video",
        folder: "Video",
        scope: "shared",
        model: video.model || "veo",
      });
    },
    async renderReport(input) {
      // Typesets the text as a PDF in headless Chromium, then saves it to the shared Library.
      const html = buildReportHtml(input.title, input.body);
      const bytes = await renderPdfWithBrowser(html, { browserBridgeSecret: bindings.BROWSER_BRIDGE_SECRET });
      return storeGeneratedMedia({
        bytes,
        mimeType: "application/pdf",
        requestedName: input.name ?? input.title,
        fallbackName: "report",
        folder: "Reports",
        scope: "shared",
        model: "chromium",
      });
    },
    async generateImage(input) {
      const stage = (label: string, error: unknown): never => {
        const err = isDynamicRecord(error) ? error : null;
        const code = err && isString(err.code) && err.code ? `${err.code} ` : "";
        const message = err && isString(err.message) ? err.message : String(error);
        throw new Error(`[${label}] ${code}${message}`);
      };
      const image = await generateVertexImage(input.prompt, {
        workspaceKeySecret: encryptionSecret(bindings) ?? undefined,
        vertexLivePort: bindings.VERTEX_LIVE_PORT,
      }).catch((error) => stage("vertex-bridge", error));
      const ext = image.mimeType.includes("jpeg") || image.mimeType.includes("jpg") ? "jpg" : "png";
      const rawName = input.name?.trim() || `image-${Date.now()}.${ext}`;
      const name = sanitizeFileName(rawName.endsWith(`.${ext}`) ? rawName : `${rawName}.${ext}`);
      if (!name) throw new Error("Enter a valid file name.");
      const folder = sanitizeFolder("Generated");
      const scope = "shared" as const;
      const used = await usedLibraryBytes(database, userId, scope).catch((error) => stage("library-usage", error));
      if (quotaExceeded(used, image.bytes.byteLength)) throw new Error("The Library size limit was reached.");
      const id = crypto.randomUUID();
      const storageKey = libraryStorageKey(scope, userId, id);
      await writeLibraryBytes(root, storageKey, image.bytes).catch((error) => stage(`library-write ${root}`, error));
      const now = Date.now();
      const row: FileRow = {
        id,
        user_id: userId,
        scope,
        folder,
        name,
        mime: image.mimeType,
        size: image.bytes.byteLength,
        storage_key: storageKey,
        created_at: now,
        updated_at: now,
      };
      await queryRun(
        database,
        "INSERT INTO local_workspace_files (id, user_id, scope, folder, name, mime, size, storage_key, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        row.id,
        row.user_id,
        row.scope,
        row.folder,
        row.name,
        row.mime,
        row.size,
        row.storage_key,
        row.created_at,
        row.updated_at,
      );
      const file = publicFile(row);
      return {
        ...file,
        downloadPath: `/api/browser/v1/local/library/${encodeURIComponent(file.id)}/content`,
        model: image.model,
      };
    },
  };
}

function jobHooksFor(
  bindings: Pick<WorkerBindings, "DB"> & Partial<WorkerBindings>,
  userId: string,
  secret: string,
): JobHooks {
  const database = bindings.DB;
  return {
    now: () => Date.now(),
    async load(id) {
      const row = await loadTask(database, id, userId);
      return row ? taskFromRow(row) : null;
    },
    async save(task) {
      await saveJobTask(database, task, userId);
    },
    async postResult(task, content) {
      if (!task.conversationId) return;
      const conversation = await requireOwnedConversation(database, userId, task.conversationId);
      if (!conversation) return;
      const now = Date.now();
      await insertMessage(database, conversation.id, {
        id: crypto.randomUUID(),
        role: "assistant",
        content: content || task.title,
        agent_id: task.agentId,
        created_at: now,
      });
      await queryRun(
        database,
        "UPDATE local_workspace_conversations SET updated_at = ? WHERE id = ? AND user_id = ?",
        now,
        conversation.id,
        userId,
      );
    },
    async completeStep(task) {
      const settings = await loadSettings(database, userId);
      if (!settings || !isLocalProvider(settings.provider))
        throw new Error("Add an API key in Settings before running a task.");
      const agent = task.agentId ? await requireVisibleAgent(database, userId, task.agentId) : null;
      const defaultKey = await decryptApiKey(secret, settings.key_ciphertext, settings.key_iv);
      const runtime = await resolveAgentRuntime(database, secret, userId, agent, {
        provider: settings.provider,
        apiKey: defaultKey,
        model: settings.model,
      });
      if (!runtime.ok) throw new Error(runtime.message);
      const apiKey = runtime.apiKey;
      const instructions = agent
        ? await buildInstructions(database, userId, agent, task.prompt)
        : "You are a background workspace agent.";
      return runToolLoop({
        provider: runtime.provider,
        apiKey,
        model: runtime.model,
        instructions,
        history: [],
        userMessage: taskStepPrompt(task),
        tools: WORKSPACE_TOOLS,
        dispatch: async (call) => {
          if (!agent) return "";
          const ctx = createToolContext({
            database,
            bindings,
            userId,
            isAdmin: false,
            secret,
            conversationId: task.conversationId ?? undefined,
            currentAgentId: agent.id,
            askDepth: 0,
            provider: runtime.provider,
            apiKey,
            model: runtime.model,
            scheduleTask: () => undefined,
          });
          return (await dispatchWorkspaceTool(call, ctx)).text;
        },
        bindings: providerBindings(bindings),
      });
    },
  };
}

function launchTask(
  bindings: Pick<WorkerBindings, "DB"> & Partial<WorkerBindings>,
  userId: string,
  secret: string,
  taskId: string,
): void {
  waitUntil(
    runJobLoop(taskId, jobHooksFor(bindings, userId, secret)).then(
      () => undefined,
      () => undefined,
    ),
  );
}

export async function tickLocalWorkspaceJobs(
  bindings: Pick<WorkerBindings, "DB"> & Partial<WorkerBindings>,
): Promise<void> {
  const database = bindings.DB;
  const secret = encryptionSecret(bindings);
  if (!secret) return;
  const now = Date.now();
  const tasks = await queryAll<TaskRow>(
    database,
    "SELECT * FROM local_workspace_tasks WHERE status IN ('queued', 'running')",
  );
  for (const row of tasks) {
    const status = isTaskStatus(row.status) ? row.status : null;
    if (!status || !isStaleJob({ status, updatedAt: row.updated_at }, now)) continue;
    await runJobLoop(row.id, jobHooksFor(bindings, row.user_id, secret));
  }
  const due = await queryAll<ScheduleRow>(
    database,
    "SELECT * FROM local_workspace_schedules WHERE paused = 0 AND next_run_at <= ?",
    now,
  );
  for (const schedule of due) {
    const next = nextDailyRun(now + 1000, schedule.hour, schedule.minute, schedule.timezone);
    await queryRun(
      database,
      "UPDATE local_workspace_schedules SET last_run_at = ?, next_run_at = ?, updated_at = ? WHERE id = ?",
      now,
      next,
      now,
      schedule.id,
    );
    const agentId = schedule.agent_id;
    if (!agentId && !schedule.group_id) continue;
    let conversationAgentId: string | null = agentId;
    if (schedule.group_id) {
      const members = await groupMemberIds(database, schedule.group_id);
      conversationAgentId = conversationAgentId ?? members[0] ?? null;
    }
    if (!conversationAgentId) continue;
    const conversation = await findOrCreateConversation(database, schedule.user_id, {
      agentId: conversationAgentId,
      groupId: schedule.group_id,
    });
    const task = await insertTask(database, schedule.user_id, {
      title: schedule.name,
      prompt: schedule.prompt,
      agentId: conversationAgentId,
      conversationId: conversation.id,
    });
    await runJobLoop(task.id, jobHooksFor(bindings, schedule.user_id, secret));
  }
}

async function attachmentContext(
  database: D1Database,
  bindings: WorkerBindings,
  userId: string,
  fileIds: string[],
): Promise<string> {
  if (fileIds.length === 0) return "";
  const root = libraryStore(bindings);
  const chunks: string[] = [];
  for (const fileId of fileIds) {
    const row = await visibleFile(database, userId, fileId);
    if (!row) continue;
    if (!isTextMime(row.mime)) {
      chunks.push(`[Library file ${row.name} (${row.mime}, ${row.size} bytes)]`);
      continue;
    }
    const bytes = await readLibraryBytes(root, row.storage_key);
    chunks.push(`[Library file ${row.folder ? `${row.folder}/` : ""}${row.name}]\n${bytesToText(bytes)}`);
  }
  return chunks.join("\n\n");
}

function stringIdList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => isString(item) && item.trim() !== "").map((item) => item.trim());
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
  const isAdmin = yield* Effect.tryPromise(() => ensureAdmin(database, bindings, userId));
  const pendingTasks: TaskRow[] = [];
  const scheduleTask = (task: TaskRow) => {
    pendingTasks.push(task);
  };
  const launchPending = () => {
    for (const task of pendingTasks) launchTask(bindings, userId, secret, task.id);
  };

  if (path === "v1/local/live/ticket" && request.method === "POST") {
    const body = yield* readJsonObject(request);
    const agentId = isString(body.agentId) ? body.agentId.trim() : "";
    if (!agentId) return failure(400, "invalid_agent", "Choose an agent for the call.");
    const agent = yield* Effect.tryPromise(() => requireVisibleAgent(database, userId, agentId));
    if (!agent) return failure(404, "not_found", "The agent was not found.");
    const exp = Date.now() + 120_000;
    // Match vertex-live.mjs: base64url(JSON).base64url(HMAC-SHA256)
    const payloadB64 = Buffer.from(JSON.stringify({ sub: userId, agentId: agent.id, exp }), "utf8").toString(
      "base64url",
    );
    const key = yield* Effect.tryPromise(async () => {
      const raw = new TextEncoder().encode(secret);
      return crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    });
    const sigBuf = yield* Effect.tryPromise(() =>
      crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payloadB64)),
    );
    const sig = Buffer.from(sigBuf).toString("base64url");
    return json({
      ticket: `${payloadB64}.${sig}`,
      expiresAt: exp,
      agentId: agent.id,
      agentName: agent.name,
      system: agent.instructions || "",
      wsPath: "/v1/local/live",
    });
  }

  // Reverse-proxy gate for the in-app code editor (Caddy forward_auth): 204 for admins, 403 otherwise.
  if (path === "v1/local/code-access" && request.method === "GET") {
    return isAdmin ? new Response(null, { status: 204 }) : failure(403, "forbidden", "Admins only.");
  }

  if (path === "v1/local/live/status" && request.method === "GET") {
    return json({ enabled: true, provider: "vertex", model: "gemini-live-2.5-flash-native-audio" });
  }

  if (path === "v1/local/settings" && request.method === "GET") {
    const row = yield* Effect.tryPromise(() => loadSettings(database, userId));
    const search = yield* Effect.tryPromise(() => loadSearchSettings(database, userId));
    const providerKeys = yield* Effect.tryPromise(() => listProviderKeyFlags(database, userId));
    return json({
      provider: row && isLocalProvider(row.provider) ? row.provider : null,
      model: row?.model ?? null,
      keyPresent: Boolean(row),
      keyLast4: row?.key_last4 ?? null,
      providerKeys,
      isAdmin,
      ...publicSearchSettings(search),
    });
  }

  if (path === "v1/local/settings" && request.method === "PUT") {
    const body = yield* readJsonObject(request);
    if (!isLocalProvider(body.provider)) {
      return failure(400, "invalid_provider", "Choose Anthropic, Gemini, OpenAI or Ollama.");
    }
    let apiKey = trimKey(body.apiKey) ?? "";
    if (!apiKey && body.provider === "ollama") apiKey = "ollama-local";
    const model =
      body.model === undefined || body.model === null
        ? undefined
        : isString(body.model)
          ? body.model.trim() || null
          : null;
    if (body.model !== undefined && body.model !== null && !isString(body.model)) {
      return failure(400, "invalid_model", "Choose a valid model id.");
    }
    const existing = yield* Effect.tryPromise(() => loadSettings(database, userId));
    const now = Date.now();
    if (apiKey) {
      const sealed = yield* Effect.tryPromise(() => encryptApiKey(secret, apiKey));
      const suffix = last4(apiKey);
      yield* Effect.tryPromise(() => upsertProviderKey(database, userId, body.provider, sealed, suffix, now));
      const nextModel = model === undefined ? (existing?.model ?? null) : model;
      yield* Effect.tryPromise(() =>
        queryRun(
          database,
          `INSERT INTO local_workspace_settings (user_id, provider, key_ciphertext, key_iv, key_last4, model, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(user_id) DO UPDATE SET
               provider = excluded.provider,
               key_ciphertext = excluded.key_ciphertext,
               key_iv = excluded.key_iv,
               key_last4 = excluded.key_last4,
               model = excluded.model,
               updated_at = excluded.updated_at`,
          userId,
          body.provider,
          sealed.ciphertext,
          sealed.iv,
          suffix,
          nextModel,
          now,
        ),
      );
      const search = yield* Effect.tryPromise(() => loadSearchSettings(database, userId));
      const providerKeys = yield* Effect.tryPromise(() => listProviderKeyFlags(database, userId));
      return json({
        provider: body.provider,
        model: nextModel,
        keyPresent: true,
        keyLast4: suffix,
        providerKeys,
        isAdmin,
        ...publicSearchSettings(search),
      });
    }
    const keyed = yield* Effect.tryPromise(() => loadProviderKey(database, userId, body.provider));
    // Gemini, Claude and Ollama can run without a stored key (Vertex ADC / local), so only the others need one.
    const keyless = body.provider === "gemini" || body.provider === "anthropic" || body.provider === "ollama";
    if (!keyed && !existing && !keyless) return failure(400, "invalid_key", "Enter an API key.");
    if (!keyed) {
      // Ollama never needs a stored cloud key — seal a local placeholder and continue.
      // Gemini and Claude without a saved key run through Vertex on this server (ADC), so use the Vertex sentinel.
      if (body.provider === "ollama" || body.provider === "gemini" || body.provider === "anthropic") {
        const placeholder = body.provider === "ollama" ? "ollama-local" : VERTEX_GEMINI_KEY;
        const sealed = yield* Effect.tryPromise(() => encryptApiKey(secret, placeholder));
        const suffix = last4(placeholder);
        const nextModel = model === undefined ? (existing?.provider === body.provider ? existing.model : null) : model;
        const stamp = Date.now();
        yield* Effect.tryPromise(() => upsertProviderKey(database, userId, body.provider, sealed, suffix, stamp));
        yield* Effect.tryPromise(() =>
          queryRun(
            database,
            `INSERT INTO local_workspace_settings (user_id, provider, key_ciphertext, key_iv, key_last4, model, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(user_id) DO UPDATE SET
                 provider = excluded.provider,
                 key_ciphertext = excluded.key_ciphertext,
                 key_iv = excluded.key_iv,
                 key_last4 = excluded.key_last4,
                 model = excluded.model,
                 updated_at = excluded.updated_at`,
            userId,
            body.provider,
            sealed.ciphertext,
            sealed.iv,
            suffix,
            nextModel,
            stamp,
          ),
        );
        const search = yield* Effect.tryPromise(() => loadSearchSettings(database, userId));
        const providerKeys = yield* Effect.tryPromise(() => listProviderKeyFlags(database, userId));
        return json({
          provider: body.provider,
          model: nextModel,
          keyPresent: true,
          keyLast4: suffix,
          providerKeys,
          isAdmin,
          ...publicSearchSettings(search),
        });
      }
      return failure(
        400,
        "missing_key",
        body.provider === "gemini"
          ? "Add a Gemini API key in Settings first."
          : body.provider === "openai"
            ? "Add an OpenAI API key in Settings first."
            : "Add an Anthropic API key in Settings first.",
      );
    }
    const nextModel = model === undefined ? (existing?.provider === body.provider ? existing.model : null) : model;
    yield* Effect.tryPromise(() =>
      queryRun(
        database,
        `INSERT INTO local_workspace_settings (user_id, provider, key_ciphertext, key_iv, key_last4, model, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id) DO UPDATE SET
             provider = excluded.provider,
             key_ciphertext = excluded.key_ciphertext,
             key_iv = excluded.key_iv,
             key_last4 = excluded.key_last4,
             model = excluded.model,
             updated_at = excluded.updated_at`,
        userId,
        body.provider,
        keyed.key_ciphertext,
        keyed.key_iv,
        keyed.key_last4,
        nextModel,
        now,
      ),
    );
    const search = yield* Effect.tryPromise(() => loadSearchSettings(database, userId));
    const providerKeys = yield* Effect.tryPromise(() => listProviderKeyFlags(database, userId));
    return json({
      provider: body.provider,
      model: nextModel,
      keyPresent: true,
      keyLast4: keyed.key_last4,
      providerKeys,
      isAdmin,
      ...publicSearchSettings(search),
    });
  }

  if (path === "v1/local/agents" && request.method === "GET") {
    const rows = yield* Effect.tryPromise(() => listVisibleAgents(database, userId));
    return json({ agents: rows.map(publicAgent), isAdmin });
  }

  if (path === "v1/local/agents" && request.method === "POST") {
    const body = yield* readJsonObject(request);
    const name = trimName(body.name);
    const avatar = storedFlameLook(body.avatar) ?? DEFAULT_AVATAR;
    const instructions = trimInstructions(body.instructions);
    const title = body.title === undefined ? "" : trimTitle(body.title);
    if (!name) return failure(400, "invalid_name", "Enter a name for the agent.");
    if (instructions === null) return failure(400, "invalid_instructions", "The instructions are too long.");
    if (title === null) return failure(400, "invalid_title", "The role is too long.");
    const scope = requestedScope(body.scope, isAdmin);
    const agentModel = parseAgentModel(body);
    if (!agentModel) return failure(400, "invalid_model", "Choose a valid provider and model.");
    const row = yield* Effect.tryPromise(() =>
      insertAgent(database, userId, { name, avatar, instructions, title, scope, ...agentModel }),
    );
    return json({ agent: publicAgent(row) }, 201);
  }

  const agentMatch = /^v1\/local\/agents\/([^/]+)$/u.exec(path);
  if (agentMatch) {
    const agentId = agentMatch[1];
    if (!agentId) return failure(404, "not_found", "The agent was not found.");
    const agent = yield* Effect.tryPromise(() => requireVisibleAgent(database, userId, decodeURIComponent(agentId)));
    if (!agent) return failure(404, "not_found", "The agent was not found.");
    if (request.method === "PATCH") {
      if (!canEditAgent(isAdmin, userId, { userId: agent.user_id, scope: agent.scope })) {
        return failure(403, "forbidden", "You cannot edit this agent.");
      }
      const body = yield* readJsonObject(request);
      const name = body.name === undefined ? agent.name : trimName(body.name);
      const avatar = body.avatar === undefined ? agent.avatar : storedFlameLook(body.avatar);
      const avatarUrl =
        body.avatarUrl === undefined
          ? agent.avatar_url
          : body.avatarUrl === null || body.avatarUrl === ""
            ? null
            : typeof body.avatarUrl === "string"
              ? body.avatarUrl.trim() || null
              : null;
      const instructions = body.instructions === undefined ? agent.instructions : trimInstructions(body.instructions);
      const title = body.title === undefined ? (agent.title ?? "") : trimTitle(body.title);
      if (!name) return failure(400, "invalid_name", "Enter a name for the agent.");
      if (avatar === null) return failure(400, "invalid_avatar", "Choose a valid avatar.");
      if (instructions === null) return failure(400, "invalid_instructions", "The instructions are too long.");
      if (title === null) return failure(400, "invalid_title", "The role is too long.");
      let scope = agent.scope;
      if (body.scope !== undefined) {
        scope = requestedScope(body.scope, isAdmin);
      }
      const agentModel = parseAgentModel(body);
      if (!agentModel) return failure(400, "invalid_model", "Choose a valid provider and model.");
      const provider = agentModel.provider === undefined ? agent.provider : agentModel.provider;
      // Changing provider without naming a model resets to that provider's default.
      const model =
        agentModel.model !== undefined ? agentModel.model : agentModel.provider !== undefined ? null : agent.model;
      const now = Date.now();
      yield* Effect.tryPromise(() =>
        queryRun(
          database,
          "UPDATE local_workspace_agents SET name = ?, avatar = ?, avatar_url = ?, instructions = ?, title = ?, scope = ?, provider = ?, model = ?, updated_at = ? WHERE id = ?",
          name,
          avatar,
          avatarUrl,
          instructions,
          title,
          scope,
          provider,
          model,
          now,
          agent.id,
        ),
      );
      return json({
        agent: publicAgent({
          ...agent,
          name,
          avatar,
          avatar_url: avatarUrl,
          instructions,
          title,
          scope,
          provider,
          model,
          updated_at: now,
        }),
      });
    }
    if (request.method === "DELETE") {
      if (!canEditAgent(isAdmin, userId, { userId: agent.user_id, scope: agent.scope })) {
        return failure(403, "forbidden", "You cannot delete this agent.");
      }
      yield* Effect.tryPromise(async () => {
        const conversations = await queryAll<{ id: string }>(
          database,
          "SELECT id FROM local_workspace_conversations WHERE agent_id = ?",
          agent.id,
        );
        for (const conversation of conversations) {
          await queryRun(database, "DELETE FROM local_workspace_messages WHERE conversation_id = ?", conversation.id);
        }
        await queryRun(database, "DELETE FROM local_workspace_conversations WHERE agent_id = ?", agent.id);
        await queryRun(database, "DELETE FROM local_workspace_group_members WHERE agent_id = ?", agent.id);
        await queryRun(database, "DELETE FROM local_workspace_mcp_agent_access WHERE agent_id = ?", agent.id);
        await queryRun(database, "DELETE FROM local_workspace_memories WHERE agent_id = ?", agent.id);
        await queryRun(database, "DELETE FROM local_workspace_agents WHERE id = ?", agent.id);
      });
      return json({ deleted: true });
    }
  }

  if (path === "v1/local/groups" && request.method === "GET") {
    const rows = yield* Effect.tryPromise(() =>
      queryAll<GroupRow>(
        database,
        "SELECT id, name, created_at, updated_at FROM local_workspace_groups WHERE user_id = ? OR scope = 'shared' ORDER BY updated_at DESC",
        userId,
      ),
    );
    const groups: PublicGroup[] = [];
    for (const row of rows) {
      groups.push(publicGroup(row, yield* Effect.tryPromise(() => groupMemberIds(database, row.id))));
    }
    return json({ groups });
  }

  if (path === "v1/local/groups" && request.method === "POST") {
    const body = yield* readJsonObject(request);
    const name = trimName(body.name);
    const agentIds = stringIdList(body.agentIds ?? body.agent_ids);
    if (!name) return failure(400, "invalid_name", "Enter a name for the group.");
    if (agentIds.length < 2) return failure(400, "invalid_members", "A group needs at least two agents.");
    for (const agentId of agentIds) {
      const agent = yield* Effect.tryPromise(() => requireVisibleAgent(database, userId, agentId));
      if (!agent) return failure(404, "not_found", "One of the agents was not found.");
    }
    const requestedId = isString(body.id) && body.id.trim() ? body.id.trim() : undefined;
    const created = yield* Effect.tryPromise(() => insertGroup(database, userId, name, agentIds, requestedId));
    return json({ group: publicGroup(created.row, created.agentIds) }, 201);
  }

  const groupMatch = /^v1\/local\/groups\/([^/]+)$/u.exec(path);
  if (groupMatch) {
    const groupId = groupMatch[1];
    if (!groupId) return failure(404, "not_found", "The group was not found.");
    const group = yield* Effect.tryPromise(() => requireOwnedGroup(database, userId, decodeURIComponent(groupId)));
    if (!group) return failure(404, "not_found", "The group was not found.");
    if (request.method === "GET") {
      const agentIds = yield* Effect.tryPromise(() => groupMemberIds(database, group.id));
      return json({ group: publicGroup(group, agentIds) });
    }
    if (!canEditGroup(isAdmin, userId, group)) {
      return failure(403, "forbidden", "Only an admin can change a shared group.");
    }
    if (request.method === "PATCH") {
      const body = yield* readJsonObject(request);
      const name = body.name === undefined ? group.name : trimName(body.name);
      if (!name) return failure(400, "invalid_name", "Enter a name for the group.");
      let agentIds = yield* Effect.tryPromise(() => groupMemberIds(database, group.id));
      if (body.agentIds !== undefined || body.agent_ids !== undefined) {
        agentIds = stringIdList(body.agentIds ?? body.agent_ids);
        if (agentIds.length < 2) return failure(400, "invalid_members", "A group needs at least two agents.");
        for (const agentId of agentIds) {
          const member = yield* Effect.tryPromise(() => requireVisibleAgent(database, userId, agentId));
          if (!member) return failure(404, "not_found", "One of the agents was not found.");
        }
      }
      const now = Date.now();
      yield* Effect.tryPromise(async () => {
        await queryRun(
          database,
          "UPDATE local_workspace_groups SET name = ?, updated_at = ? WHERE id = ?",
          name,
          now,
          group.id,
        );
        if (body.agentIds !== undefined || body.agent_ids !== undefined) {
          await queryRun(database, "DELETE FROM local_workspace_group_members WHERE group_id = ?", group.id);
          for (const agentId of agentIds) {
            await queryRun(
              database,
              "INSERT OR IGNORE INTO local_workspace_group_members (group_id, agent_id, added_at) VALUES (?, ?, ?)",
              group.id,
              agentId,
              now,
            );
          }
        }
      });
      return json({ group: publicGroup({ ...group, name, updated_at: now }, agentIds) });
    }
    if (request.method === "DELETE") {
      yield* Effect.tryPromise(async () => {
        // A shared group has chats for every user; deleting it removes them all.
        const everyone = group.scope === "shared";
        const conversations = await queryAll<{ id: string }>(
          database,
          everyone
            ? "SELECT id FROM local_workspace_conversations WHERE group_id = ?"
            : "SELECT id FROM local_workspace_conversations WHERE user_id = ? AND group_id = ?",
          ...(everyone ? [group.id] : [userId, group.id]),
        );
        for (const conversation of conversations) {
          await queryRun(database, "DELETE FROM local_workspace_messages WHERE conversation_id = ?", conversation.id);
        }
        await queryRun(
          database,
          everyone
            ? "DELETE FROM local_workspace_conversations WHERE group_id = ?"
            : "DELETE FROM local_workspace_conversations WHERE user_id = ? AND group_id = ?",
          ...(everyone ? [group.id] : [userId, group.id]),
        );
        await queryRun(database, "DELETE FROM local_workspace_group_members WHERE group_id = ?", group.id);
        await queryRun(database, "DELETE FROM local_workspace_groups WHERE id = ?", group.id);
      });
      return json({ deleted: true });
    }
  }

  if (path === "v1/local/conversations" && request.method === "GET") {
    const url = new URL(request.url);
    const agentId = url.searchParams.get("agentId");
    const groupId = url.searchParams.get("groupId");
    const rows = yield* Effect.tryPromise(() => {
      if (groupId) {
        return queryAll<ConversationRow>(
          database,
          `SELECT ${CONVERSATION_COLUMNS} FROM local_workspace_conversations WHERE user_id = ? AND group_id = ? ORDER BY updated_at DESC`,
          userId,
          groupId,
        );
      }
      if (agentId) {
        return queryAll<ConversationRow>(
          database,
          `SELECT ${CONVERSATION_COLUMNS} FROM local_workspace_conversations WHERE user_id = ? AND agent_id = ? AND group_id IS NULL ORDER BY updated_at DESC`,
          userId,
          agentId,
        );
      }
      return queryAll<ConversationRow>(
        database,
        `SELECT ${CONVERSATION_COLUMNS} FROM local_workspace_conversations WHERE user_id = ? ORDER BY updated_at DESC`,
        userId,
      );
    });
    return json({ conversations: rows.map(publicConversation) });
  }

  if (path === "v1/local/conversations" && request.method === "POST") {
    const body = yield* readJsonObject(request);
    if (isString(body.groupId) && body.groupId.trim()) {
      const requestedGroupId = body.groupId.trim();
      const group = yield* Effect.tryPromise(() => requireOwnedGroup(database, userId, requestedGroupId));
      if (!group) return failure(404, "not_found", "The group was not found.");
      const members = yield* Effect.tryPromise(() => loadGroupMembers(database, userId, group.id));
      if (members.length < 2) return failure(400, "invalid_members", "A group needs at least two agents.");
      const first = members[0];
      if (!first) return failure(400, "invalid_members", "A group needs at least two agents.");
      const row = yield* Effect.tryPromise(() =>
        insertConversation(database, userId, { agentId: first.id, groupId: group.id }),
      );
      return json({ conversation: publicConversation(row) }, 201);
    }
    const requestedAgentId = body.agentId;
    if (!isString(requestedAgentId)) return failure(400, "invalid_agent", "Choose an agent.");
    const agent = yield* Effect.tryPromise(() => requireVisibleAgent(database, userId, requestedAgentId));
    if (!agent) return failure(404, "not_found", "The agent was not found.");
    const row = yield* Effect.tryPromise(() => insertConversation(database, userId, { agentId: agent.id }));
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
    if (!settings || !isLocalProvider(settings.provider)) {
      return failure(400, "missing_key", "Add an API key in Settings before you chat.");
    }
    const opened = yield* Effect.result(
      Effect.tryPromise(() => decryptApiKey(secret, settings.key_ciphertext, settings.key_iv)),
    );
    if (Result.isFailure(opened)) {
      return failure(500, "key_unreadable", "The saved API key could not be read. Enter the key again in Settings.");
    }
    const apiKey = opened.success;
    const members = conversation.group_id
      ? yield* Effect.tryPromise(() => loadGroupMembers(database, userId, conversation.group_id ?? ""))
      : [];
    const single = conversation.group_id
      ? null
      : yield* Effect.tryPromise(() => requireVisibleAgent(database, userId, conversation.agent_id));
    if (!conversation.group_id && !single) return failure(404, "not_found", "The agent was not found.");
    const replyAgents = conversation.group_id
      ? agentsForReply(content, members, conversation.turn_agent_id)
          .map((id) => members.find((agent) => agent.id === id))
          .filter((agent): agent is AgentRow => Boolean(agent))
      : single
        ? [single]
        : [];
    if (replyAgents.length === 0) return failure(400, "invalid_members", "No agent in this room can reply.");
    const fileIds = stringIdList(body.fileIds ?? body.file_ids);
    const filesNote = yield* Effect.tryPromise(() => attachmentContext(database, bindings, userId, fileIds));
    const storedContent = fileIds.length > 0 ? `${content}\n\nAttached: ${fileIds.length} file(s).` : content;
    const modelMessage = filesNote ? `${content}\n\n${filesNote}` : content;
    const history = yield* Effect.tryPromise(() =>
      queryAll<MessageRow>(
        database,
        `SELECT ${MESSAGE_COLUMNS} FROM local_workspace_messages WHERE conversation_id = ? ORDER BY created_at ASC`,
        conversation.id,
      ),
    );
    const now = Date.now();
    const userMessage: MessageRow = {
      id: crypto.randomUUID(),
      role: "user",
      content: storedContent,
      agent_id: null,
      created_at: now,
    };
    yield* Effect.tryPromise(() => insertMessage(database, conversation.id, userMessage));
    const effects = emptyEffects("");
    const replies: MessageRow[] = [];
    const provider = settings.provider;
    if (!isLocalProvider(provider)) return failure(400, "missing_key", "Add an API key in Settings before you chat.");
    for (const agent of replyAgents) {
      // Each agent can run on its own provider/model; otherwise it follows the account default.
      const runtime = yield* Effect.tryPromise(() =>
        resolveAgentRuntime(database, secret, userId, agent, { provider, apiKey, model: settings.model }),
      );
      if (!runtime.ok) return failure(400, "missing_key", runtime.message);
      const mcp = yield* Effect.tryPromise(() => mcpToolsForAgent(database, userId, agent.id));
      const tools: ToolDefinition[] = [...WORKSPACE_TOOLS, ...mcp.tools];
      const ctx = createToolContext({
        database,
        bindings,
        userId,
        isAdmin,
        secret,
        conversationId: conversation.id,
        currentAgentId: agent.id,
        askDepth: 0,
        provider: runtime.provider,
        apiKey: runtime.apiKey,
        model: runtime.model,
        scheduleTask,
      });
      ctx.callMcpTool = mcp.call;
      const publicBase = publicBaseUrl(bindings, request);
      ctx.addMcpConnector = (input) =>
        addMcpConnectorForAgent({ database, userId, agentId: agent.id, publicBase, input });
      const instructions = yield* Effect.tryPromise(() => buildInstructions(database, userId, agent, modelMessage));
      const historyItems = history.concat(replies).map((row) => ({
        role: row.role,
        content: row.content,
        agentName: row.agent_id
          ? replyAgents.concat(members).find((item) => item.id === row.agent_id)?.name
          : undefined,
      }));
      const completion = yield* Effect.result(
        Effect.tryPromise({
          try: async () => {
            // Ollama/Qwen often narrates instead of calling tools — force image gen on draw requests.
            if (
              wantsImageGeneration(modelMessage, historyItems) &&
              tools.some((tool) => tool.name === "generate_image")
            ) {
              const drawn = await dispatchWorkspaceTool(
                { id: "auto-image", name: "generate_image", input: { prompt: modelMessage } },
                ctx,
              );
              Object.assign(effects, mergeEffects(effects, drawn));
              return drawn.text;
            }
            return runToolLoop({
              provider: runtime.provider,
              apiKey: runtime.apiKey,
              model: runtime.model,
              instructions,
              history: historyItems,
              userMessage: modelMessage,
              tools,
              dispatch: async (call) => {
                const result = await dispatchWorkspaceTool(call, ctx);
                Object.assign(effects, mergeEffects(effects, result));
                return result.text;
              },
              bindings: providerBindings(bindings),
            });
          },
          catch: (cause) => cause,
        }),
      );
      if (Result.isFailure(completion)) {
        const error = unwrapProviderFailure(completion.failure);
        const status = error instanceof ProviderError ? error.status : 502;
        const message =
          error instanceof Error && error.message ? error.message : "The provider could not complete this request.";
        return failure(status >= 400 && status < 600 ? status : 502, "provider_error", message);
      }
      const reply: MessageRow = {
        id: crypto.randomUUID(),
        role: "assistant",
        content: completion.success,
        agent_id: agent.id,
        created_at: Date.now(),
      };
      yield* Effect.tryPromise(() => insertMessage(database, conversation.id, reply));
      replies.push(reply);
    }
    const lastReply = replies[replies.length - 1];
    if (!lastReply) return failure(502, "provider_error", "The provider could not complete this request.");
    const title = conversation.title === "New chat" ? titleFrom(content) : conversation.title;
    const turnAgentId = lastReply.agent_id;
    yield* Effect.tryPromise(async () => {
      await queryRun(
        database,
        "UPDATE local_workspace_conversations SET title = ?, turn_agent_id = ?, updated_at = ? WHERE id = ? AND user_id = ?",
        title,
        turnAgentId,
        lastReply.created_at,
        conversation.id,
        userId,
      );
      if (!conversation.group_id) {
        await queryRun(
          database,
          "UPDATE local_workspace_agents SET updated_at = ? WHERE id = ?",
          lastReply.created_at,
          conversation.agent_id,
        );
      }
    });
    launchPending();
    return json({
      message: publicMessage(userMessage),
      reply: publicMessage(lastReply),
      replies: replies.map(publicMessage),
      conversation: publicConversation({
        ...conversation,
        title,
        turn_agent_id: turnAgentId,
        updated_at: lastReply.created_at,
      }),
      agents: effects.agents,
      groups: effects.groups,
      tasks: effects.tasks,
      files: effects.files,
      schedules: effects.schedules,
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
          `SELECT ${MESSAGE_COLUMNS} FROM local_workspace_messages WHERE conversation_id = ? ORDER BY created_at ASC`,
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

  if (path === "v1/local/tasks" && request.method === "GET") {
    const rows = yield* Effect.tryPromise(() =>
      queryAll<TaskRow>(
        database,
        "SELECT * FROM local_workspace_tasks WHERE user_id = ? ORDER BY updated_at DESC",
        userId,
      ),
    );
    return json({ tasks: rows.map(publicTask) });
  }

  if (path === "v1/local/tasks" && request.method === "POST") {
    const body = yield* readJsonObject(request);
    const prompt = isString(body.prompt) ? body.prompt.trim() : "";
    if (!prompt || prompt.length > MESSAGE_MAX) return failure(400, "invalid_prompt", "Enter a prompt for the task.");
    const agentId = isString(body.agentId) ? body.agentId : null;
    if (!agentId) return failure(400, "invalid_agent", "Choose an agent.");
    const agent = yield* Effect.tryPromise(() => requireVisibleAgent(database, userId, agentId));
    if (!agent) return failure(404, "not_found", "The agent was not found.");
    const conversationId = isString(body.conversationId) ? body.conversationId : undefined;
    const row = yield* Effect.tryPromise(() =>
      insertTask(database, userId, {
        title: trimName(body.title) ?? titleFrom(prompt),
        prompt,
        agentId,
        conversationId,
      }),
    );
    launchTask(bindings, userId, secret, row.id);
    return json({ task: publicTask(row) }, 201);
  }

  const cancelMatch = /^v1\/local\/tasks\/([^/]+)\/cancel$/u.exec(path);
  if (cancelMatch && request.method === "POST") {
    const taskId = cancelMatch[1];
    if (!taskId) return failure(404, "not_found", "The task was not found.");
    const row = yield* Effect.tryPromise(() => loadTask(database, decodeURIComponent(taskId), userId));
    if (!row) return failure(404, "not_found", "The task was not found.");
    if (row.status === "completed" || row.status === "failed" || row.status === "cancelled") {
      return json({ task: publicTask(row) });
    }
    const now = Date.now();
    yield* Effect.tryPromise(() =>
      queryRun(
        database,
        "UPDATE local_workspace_tasks SET status = 'cancelled', updated_at = ? WHERE id = ? AND user_id = ?",
        now,
        row.id,
        userId,
      ),
    );
    return json({ task: publicTask({ ...row, status: "cancelled", updated_at: now }) });
  }

  if (path === "v1/local/mcp" && request.method === "GET") {
    const rows = yield* Effect.tryPromise(() =>
      queryAll<McpRow>(
        database,
        "SELECT id, name, url, transport, auth_header, auth_ciphertext, auth_iv, auth_present, tools_json, created_at, updated_at FROM local_workspace_mcp_servers WHERE user_id = ? ORDER BY updated_at DESC",
        userId,
      ),
    );
    const servers = [];
    for (const row of rows) {
      const access = yield* Effect.tryPromise(() =>
        queryAll<{ agent_id: string }>(
          database,
          "SELECT agent_id FROM local_workspace_mcp_agent_access WHERE server_id = ?",
          row.id,
        ),
      );
      servers.push(
        publicMcp(
          row,
          access.map((item) => item.agent_id),
        ),
      );
    }
    return json({ servers });
  }

  if (path === "v1/local/mcp" && request.method === "POST") {
    const body = yield* readJsonObject(request);
    const name = trimName(body.name);
    if (!name) return failure(400, "invalid_name", "Enter a name for the connector.");
    if (!isMcpTransport(body.transport)) return failure(400, "invalid_transport", "Choose Streamable HTTP or SSE.");
    const transport = body.transport;
    let url: string;
    try {
      url = assertRemoteHttpUrl(body.url);
    } catch (error) {
      return failure(400, "invalid_url", error instanceof Error ? error.message : "Enter a valid HTTP URL.");
    }
    const authHeader = isString(body.authHeader) && body.authHeader.trim() ? body.authHeader.trim() : "Authorization";
    const authToken =
      isString(body.authToken) && body.authToken.trim() ? normalizeAuthValue(body.authToken.trim()) : undefined;
    const listed = yield* Effect.result(
      Effect.tryPromise(() => listMcpTools({ url, transport, headerName: authHeader, authValue: authToken })),
    );
    if (Result.isFailure(listed)) {
      const message = listed.failure instanceof Error ? listed.failure.message : "The MCP server could not be reached.";
      return failure(502, "mcp_error", message);
    }
    const now = Date.now();
    const sealed = authToken ? yield* Effect.tryPromise(() => encryptMcpAuth(secret, authToken)) : null;
    const row: McpRow = {
      id: crypto.randomUUID(),
      name,
      url,
      transport: body.transport,
      auth_header: authToken ? authHeader : null,
      auth_ciphertext: sealed?.ciphertext ?? null,
      auth_iv: sealed?.iv ?? null,
      auth_present: sealed ? 1 : 0,
      tools_json: JSON.stringify(listed.success),
      created_at: now,
      updated_at: now,
    };
    yield* Effect.tryPromise(() =>
      queryRun(
        database,
        "INSERT INTO local_workspace_mcp_servers (id, user_id, name, url, transport, auth_header, auth_ciphertext, auth_iv, auth_present, tools_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        row.id,
        userId,
        row.name,
        row.url,
        row.transport,
        row.auth_header,
        row.auth_ciphertext,
        row.auth_iv,
        row.auth_present,
        row.tools_json,
        row.created_at,
        row.updated_at,
      ),
    );
    const agentIds = stringIdList(body.agentIds);
    for (const agentId of agentIds) {
      const agent = yield* Effect.tryPromise(() => requireVisibleAgent(database, userId, agentId));
      if (!agent) continue;
      yield* Effect.tryPromise(() =>
        queryRun(
          database,
          "INSERT OR IGNORE INTO local_workspace_mcp_agent_access (server_id, agent_id) VALUES (?, ?)",
          row.id,
          agent.id,
        ),
      );
    }
    return json({ server: publicMcp(row, agentIds) }, 201);
  }

  const mcpAccessMatch = /^v1\/local\/mcp\/([^/]+)\/agents$/u.exec(path);
  if (mcpAccessMatch && request.method === "PUT") {
    const serverId = mcpAccessMatch[1];
    if (!serverId) return failure(404, "not_found", "The connector was not found.");
    const row = yield* Effect.tryPromise(() =>
      queryFirst<McpRow>(
        database,
        "SELECT id, name, url, transport, auth_header, auth_ciphertext, auth_iv, auth_present, tools_json, created_at, updated_at FROM local_workspace_mcp_servers WHERE id = ? AND user_id = ?",
        decodeURIComponent(serverId),
        userId,
      ),
    );
    if (!row) return failure(404, "not_found", "The connector was not found.");
    const body = yield* readJsonObject(request);
    const agentIds = stringIdList(body.agentIds);
    yield* Effect.tryPromise(() =>
      queryRun(database, "DELETE FROM local_workspace_mcp_agent_access WHERE server_id = ?", row.id),
    );
    for (const agentId of agentIds) {
      const agent = yield* Effect.tryPromise(() => requireVisibleAgent(database, userId, agentId));
      if (!agent) continue;
      yield* Effect.tryPromise(() =>
        queryRun(
          database,
          "INSERT OR IGNORE INTO local_workspace_mcp_agent_access (server_id, agent_id) VALUES (?, ?)",
          row.id,
          agent.id,
        ),
      );
    }
    return json({ server: publicMcp(row, agentIds) });
  }

  const mcpMatch = /^v1\/local\/mcp\/([^/]+)$/u.exec(path);
  if (mcpMatch && (request.method === "PUT" || request.method === "PATCH")) {
    const serverId = mcpMatch[1];
    if (!serverId) return failure(404, "not_found", "The connector was not found.");
    const row = yield* Effect.tryPromise(() =>
      queryFirst<McpRow>(
        database,
        "SELECT id, name, url, transport, auth_header, auth_ciphertext, auth_iv, auth_present, tools_json, created_at, updated_at FROM local_workspace_mcp_servers WHERE id = ? AND user_id = ?",
        decodeURIComponent(serverId),
        userId,
      ),
    );
    if (!row) return failure(404, "not_found", "The connector was not found.");
    const body = yield* readJsonObject(request);
    const name = body.name === undefined ? row.name : trimName(body.name);
    if (!name) return failure(400, "invalid_name", "Enter a name for the connector.");
    const transport = body.transport === undefined ? row.transport : body.transport;
    if (!isMcpTransport(transport)) return failure(400, "invalid_transport", "Choose Streamable HTTP or SSE.");
    let url = row.url;
    if (body.url !== undefined) {
      try {
        url = assertRemoteHttpUrl(body.url);
      } catch (error) {
        return failure(400, "invalid_url", error instanceof Error ? error.message : "Enter a valid HTTP URL.");
      }
    }
    const authHeader =
      isString(body.authHeader) && body.authHeader.trim()
        ? body.authHeader.trim()
        : (row.auth_header ?? "Authorization");
    const authToken =
      isString(body.authToken) && body.authToken.trim() ? normalizeAuthValue(body.authToken.trim()) : undefined;
    const cipher = row.auth_ciphertext;
    const iv = row.auth_iv;
    const secretValue =
      authToken ?? (cipher && iv ? yield* Effect.tryPromise(() => decryptMcpAuth(secret, cipher, iv)) : undefined);
    const listed = yield* Effect.result(
      Effect.tryPromise(() => listMcpTools({ url, transport, headerName: authHeader, authValue: secretValue })),
    );
    if (Result.isFailure(listed)) {
      const message = listed.failure instanceof Error ? listed.failure.message : "The MCP server could not be reached.";
      return failure(502, "mcp_error", message);
    }
    const now = Date.now();
    const sealed = authToken ? yield* Effect.tryPromise(() => encryptMcpAuth(secret, authToken)) : null;
    const next: McpRow = {
      ...row,
      name,
      url,
      transport,
      auth_header: sealed ? authHeader : row.auth_header,
      auth_ciphertext: sealed?.ciphertext ?? row.auth_ciphertext,
      auth_iv: sealed?.iv ?? row.auth_iv,
      auth_present: sealed ? 1 : row.auth_present,
      tools_json: JSON.stringify(listed.success),
      updated_at: now,
    };
    yield* Effect.tryPromise(() =>
      queryRun(
        database,
        "UPDATE local_workspace_mcp_servers SET name = ?, url = ?, transport = ?, auth_header = ?, auth_ciphertext = ?, auth_iv = ?, auth_present = ?, tools_json = ?, updated_at = ? WHERE id = ? AND user_id = ?",
        next.name,
        next.url,
        next.transport,
        next.auth_header,
        next.auth_ciphertext,
        next.auth_iv,
        next.auth_present,
        next.tools_json,
        next.updated_at,
        next.id,
        userId,
      ),
    );
    const access = yield* Effect.tryPromise(() =>
      queryAll<{ agent_id: string }>(
        database,
        "SELECT agent_id FROM local_workspace_mcp_agent_access WHERE server_id = ?",
        next.id,
      ),
    );
    return json({
      server: publicMcp(
        next,
        access.map((item) => item.agent_id),
      ),
    });
  }
  if (mcpMatch && request.method === "DELETE") {
    const serverId = mcpMatch[1];
    if (!serverId) return failure(404, "not_found", "The connector was not found.");
    yield* Effect.tryPromise(async () => {
      await queryRun(
        database,
        "DELETE FROM local_workspace_mcp_agent_access WHERE server_id = ?",
        decodeURIComponent(serverId),
      );
      await queryRun(
        database,
        "DELETE FROM local_workspace_mcp_servers WHERE id = ? AND user_id = ?",
        decodeURIComponent(serverId),
        userId,
      );
    });
    return json({ deleted: true });
  }

  if (path === "v1/local/library" && request.method === "GET") {
    const rows = yield* Effect.tryPromise(() =>
      queryAll<FileRow>(
        database,
        "SELECT * FROM local_workspace_files WHERE user_id = ? OR scope = 'shared' ORDER BY updated_at DESC",
        userId,
      ),
    );
    return json({ files: rows.map(publicFile) });
  }

  if (path === "v1/local/library" && request.method === "POST") {
    const contentType = request.headers.get("content-type") ?? "";
    let name: string | null = null;
    let folder = "";
    let scope: AgentScope = "personal";
    let mime = "text/plain";
    let bytes: Uint8Array | null = null;
    if (contentType.includes("multipart/form-data")) {
      const form = yield* Effect.tryPromise(() => request.formData());
      const file = form.get("file");
      if (file instanceof File) {
        name = sanitizeFileName(file.name);
        mime = file.type || "application/octet-stream";
        bytes = new Uint8Array(yield* Effect.tryPromise(() => file.arrayBuffer()));
      }
      const named = form.get("name");
      if (isString(named) && named.trim()) name = sanitizeFileName(named);
      folder = sanitizeFolder(form.get("folder"));
      const scopeValue = form.get("scope");
      if (scopeValue === "shared") {
        scope = "shared";
      }
    } else {
      const body = yield* readJsonObject(request);
      name = sanitizeFileName(body.name);
      folder = sanitizeFolder(body.folder);
      if (body.scope === "shared") {
        if (!isAdmin) return failure(403, "forbidden", "Only an admin can upload a shared file.");
        scope = "shared";
      }
      if (isString(body.mime) && body.mime.trim()) mime = body.mime.trim();
      if (!isString(body.content)) return failure(400, "invalid_file", "Choose a file to upload.");
      bytes = textToBytes(body.content);
    }
    if (!name || !bytes) return failure(400, "invalid_file", "Choose a file to upload.");
    const used = yield* Effect.tryPromise(() => usedLibraryBytes(database, userId, scope));
    if (quotaExceeded(used, bytes.byteLength))
      return failure(400, "library_full", "The Library size limit was reached.");
    const id = crypto.randomUUID();
    const storageKey = libraryStorageKey(scope, userId, id);
    yield* Effect.tryPromise(() => writeLibraryBytes(libraryStore(bindings), storageKey, bytes));
    const now = Date.now();
    const row: FileRow = {
      id,
      user_id: userId,
      scope,
      folder,
      name,
      mime,
      size: bytes.byteLength,
      storage_key: storageKey,
      created_at: now,
      updated_at: now,
    };
    yield* Effect.tryPromise(() =>
      queryRun(
        database,
        "INSERT INTO local_workspace_files (id, user_id, scope, folder, name, mime, size, storage_key, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        row.id,
        row.user_id,
        row.scope,
        row.folder,
        row.name,
        row.mime,
        row.size,
        row.storage_key,
        row.created_at,
        row.updated_at,
      ),
    );
    return json({ file: publicFile(row) }, 201);
  }

  const libraryContentMatch = /^v1\/local\/library\/([^/]+)\/content$/u.exec(path);
  if (libraryContentMatch && request.method === "GET") {
    const fileId = libraryContentMatch[1];
    if (!fileId) return failure(404, "not_found", "The file was not found.");
    const row = yield* Effect.tryPromise(() => visibleFile(database, userId, decodeURIComponent(fileId)));
    if (!row) return failure(404, "not_found", "The file was not found.");
    const bytes = yield* Effect.tryPromise({
      try: () => readLibraryBytes(libraryStore(bindings), row.storage_key),
      catch: (error) => {
        console.error("library-content-read", row.storage_key, error);
        return error;
      },
    });
    const copy = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(copy).set(bytes);
    return new Response(copy, {
      headers: {
        "content-type": row.mime || "application/octet-stream",
        "content-disposition": `attachment; filename="${row.name.replaceAll('"', "")}"`,
      },
    });
  }

  const libraryMatch = /^v1\/local\/library\/([^/]+)$/u.exec(path);
  if (libraryMatch && request.method === "DELETE") {
    const fileId = libraryMatch[1];
    if (!fileId) return failure(404, "not_found", "The file was not found.");
    const row = yield* Effect.tryPromise(() => visibleFile(database, userId, decodeURIComponent(fileId)));
    if (!row) return failure(404, "not_found", "The file was not found.");
    if (row.user_id !== userId && !(row.scope === "shared" && isAdmin))
      return failure(403, "forbidden", "You cannot delete this file.");
    yield* Effect.tryPromise(async () => {
      await deleteLibraryBytes(libraryStore(bindings), row.storage_key);
      await queryRun(database, "DELETE FROM local_workspace_files WHERE id = ?", row.id);
    });
    return json({ deleted: true });
  }

  if (path === "v1/local/schedules" && request.method === "GET") {
    const rows = yield* Effect.tryPromise(() =>
      queryAll<ScheduleRow>(
        database,
        "SELECT * FROM local_workspace_schedules WHERE user_id = ? ORDER BY next_run_at ASC",
        userId,
      ),
    );
    return json({ schedules: rows.map(publicSchedule) });
  }

  if (path === "v1/local/schedules" && request.method === "POST") {
    const body = yield* readJsonObject(request);
    const prompt = isString(body.prompt) ? body.prompt.trim() : "";
    if (!prompt) return failure(400, "invalid_prompt", "Enter a prompt for the schedule.");
    const hour = body.hour;
    const minute = body.minute === undefined ? 0 : body.minute;
    if (!isValidHour(hour) || !isValidMinute(minute)) return failure(400, "invalid_time", "Enter a valid time.");
    const timezone =
      isString(body.timezone) && isValidTimeZone(body.timezone) ? body.timezone : DEFAULT_SCHEDULE_TIMEZONE;
    const agentId = isString(body.agentId) ? body.agentId : undefined;
    const groupId = isString(body.groupId) ? body.groupId : undefined;
    if (agentId) {
      const agent = yield* Effect.tryPromise(() => requireVisibleAgent(database, userId, agentId));
      if (!agent) return failure(404, "not_found", "The agent was not found.");
    }
    if (groupId) {
      const group = yield* Effect.tryPromise(() => requireOwnedGroup(database, userId, groupId));
      if (!group) return failure(404, "not_found", "The group was not found.");
    }
    if (!agentId && !groupId) return failure(400, "invalid_target", "Choose an agent or a group.");
    const now = Date.now();
    const row: ScheduleRow = {
      id: crypto.randomUUID(),
      user_id: userId,
      name: trimName(body.name) ?? titleFrom(prompt),
      prompt,
      agent_id: agentId ?? null,
      group_id: groupId ?? null,
      hour,
      minute,
      timezone,
      paused: 0,
      last_run_at: null,
      next_run_at: nextDailyRun(now, hour, minute, timezone),
      created_at: now,
      updated_at: now,
    };
    yield* Effect.tryPromise(() =>
      queryRun(
        database,
        "INSERT INTO local_workspace_schedules (id, user_id, name, prompt, agent_id, group_id, hour, minute, timezone, paused, last_run_at, next_run_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        row.id,
        row.user_id,
        row.name,
        row.prompt,
        row.agent_id,
        row.group_id,
        row.hour,
        row.minute,
        row.timezone,
        row.paused,
        row.last_run_at,
        row.next_run_at,
        row.created_at,
        row.updated_at,
      ),
    );
    return json({ schedule: publicSchedule(row) }, 201);
  }

  const scheduleMatch = /^v1\/local\/schedules\/([^/]+)$/u.exec(path);
  if (scheduleMatch) {
    const scheduleId = scheduleMatch[1];
    if (!scheduleId) return failure(404, "not_found", "The schedule was not found.");
    const row = yield* Effect.tryPromise(() =>
      queryFirst<ScheduleRow>(
        database,
        "SELECT * FROM local_workspace_schedules WHERE id = ? AND user_id = ?",
        decodeURIComponent(scheduleId),
        userId,
      ),
    );
    if (!row) return failure(404, "not_found", "The schedule was not found.");
    if (request.method === "PATCH") {
      const body = yield* readJsonObject(request);
      const paused =
        body.paused === true || body.paused === 1 ? 1 : body.paused === false || body.paused === 0 ? 0 : row.paused;
      const now = Date.now();
      yield* Effect.tryPromise(() =>
        queryRun(
          database,
          "UPDATE local_workspace_schedules SET paused = ?, updated_at = ? WHERE id = ? AND user_id = ?",
          paused,
          now,
          row.id,
          userId,
        ),
      );
      return json({ schedule: publicSchedule({ ...row, paused, updated_at: now }) });
    }
    if (request.method === "DELETE") {
      yield* Effect.tryPromise(() =>
        queryRun(database, "DELETE FROM local_workspace_schedules WHERE id = ? AND user_id = ?", row.id, userId),
      );
      return json({ deleted: true });
    }
  }

  if (path === "v1/local/settings/search" && request.method === "PUT") {
    const body = yield* readJsonObject(request);
    if (!isSearchProvider(body.provider)) {
      return failure(400, "invalid_provider", "Choose Brave, Tavily or SearXNG.");
    }
    const provider: SearchProvider = body.provider;
    const apiKey = trimKey(body.apiKey);
    const existing = yield* Effect.tryPromise(() => loadSearchSettings(database, userId));
    let endpoint: string | null = existing?.endpoint ?? null;
    if (provider === "searxng") {
      const raw = isString(body.endpoint) ? body.endpoint.trim() : "";
      if (!raw && !endpoint) return failure(400, "invalid_endpoint", "Enter a SearXNG URL.");
      if (raw) {
        const url = yield* Effect.tryPromise(() => assertPublicHttpUrl(raw));
        endpoint = url.toString();
      }
    } else {
      endpoint = null;
      if (!apiKey && !existing?.key_ciphertext) return failure(400, "invalid_key", "Enter a search API key.");
    }
    const now = Date.now();
    let ciphertext = existing?.key_ciphertext ?? null;
    let iv = existing?.key_iv ?? null;
    let suffix = existing?.key_last4 ?? null;
    if (apiKey) {
      const sealed = yield* Effect.tryPromise(() => encryptSearchKey(secret, apiKey));
      ciphertext = sealed.ciphertext;
      iv = sealed.iv;
      suffix = last4(apiKey);
    }
    yield* Effect.tryPromise(() =>
      queryRun(
        database,
        `INSERT INTO local_workspace_search_settings (user_id, provider, key_ciphertext, key_iv, key_last4, endpoint, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id) DO UPDATE SET
             provider = excluded.provider,
             key_ciphertext = excluded.key_ciphertext,
             key_iv = excluded.key_iv,
             key_last4 = excluded.key_last4,
             endpoint = excluded.endpoint,
             updated_at = excluded.updated_at`,
        userId,
        provider,
        ciphertext,
        iv,
        suffix,
        endpoint,
        now,
      ),
    );
    return json(
      publicSearchSettings({ provider, key_ciphertext: ciphertext, key_iv: iv, key_last4: suffix, endpoint }),
    );
  }

  if (path === "v1/local/memories" && request.method === "POST") {
    const body = yield* readJsonObject(request);
    const requestedAgentId = isString(body.agentId) ? body.agentId.trim() : "";
    if (!requestedAgentId) return failure(400, "invalid_agent", "Choose an agent.");
    const agent = yield* Effect.tryPromise(() => requireVisibleAgent(database, userId, requestedAgentId));
    if (!agent) return failure(404, "not_found", "The agent was not found.");
    if (!canEditAgent(isAdmin, userId, { userId: agent.user_id, scope: agent.scope })) {
      return failure(403, "forbidden", "You cannot add a memory to this agent.");
    }
    const content = trimMemory(body.content ?? body.text);
    if (!content) return failure(400, "invalid_memory", "Enter a memory.");
    const now = Date.now();
    const row: MemoryRow = {
      id: crypto.randomUUID(),
      user_id: userId,
      agent_id: agent.id,
      content,
      created_at: now,
    };
    yield* Effect.tryPromise(() =>
      queryRun(
        database,
        "INSERT INTO local_workspace_memories (id, user_id, agent_id, content, created_at) VALUES (?, ?, ?, ?, ?)",
        row.id,
        row.user_id,
        row.agent_id,
        row.content,
        row.created_at,
      ),
    );
    return json({ memory: publicMemory(row, agent.name) }, 201);
  }

  if (path === "v1/local/memories" && request.method === "DELETE") {
    const url = new URL(request.url);
    const agentFilter = url.searchParams.get("agentId");
    if (!agentFilter) return failure(400, "invalid_agent", "Choose an agent.");
    const agent = yield* Effect.tryPromise(() => requireVisibleAgent(database, userId, agentFilter));
    if (!agent) return failure(404, "not_found", "The agent was not found.");
    if (!canEditAgent(isAdmin, userId, { userId: agent.user_id, scope: agent.scope })) {
      return failure(403, "forbidden", "You cannot clear this agent's memories.");
    }
    yield* Effect.tryPromise(() =>
      queryRun(database, "DELETE FROM local_workspace_memories WHERE agent_id = ?", agent.id),
    );
    return json({ deleted: true });
  }

  if (path === "v1/local/memories" && request.method === "GET") {
    const url = new URL(request.url);
    const agentFilter = url.searchParams.get("agentId");
    const visible = yield* Effect.tryPromise(() => listVisibleAgents(database, userId));
    const allowed = new Map(visible.map((agent) => [agent.id, agent.name]));
    const rows = yield* Effect.tryPromise(() =>
      queryAll<MemoryRow>(
        database,
        "SELECT id, user_id, agent_id, content, created_at FROM local_workspace_memories ORDER BY created_at DESC",
      ),
    );
    const memories = rows
      .filter((row) => allowed.has(row.agent_id) && (!agentFilter || row.agent_id === agentFilter))
      .map((row) => publicMemory(row, allowed.get(row.agent_id) ?? null));
    return json({ memories });
  }

  const memoryMatch = /^v1\/local\/memories\/([^/]+)$/u.exec(path);
  if (memoryMatch && (request.method === "PATCH" || request.method === "DELETE")) {
    if (request.method === "PATCH") {
      const memoryId = memoryMatch[1];
      if (!memoryId) return failure(404, "not_found", "The memory was not found.");
      const row = yield* Effect.tryPromise(() =>
        queryFirst<MemoryRow>(
          database,
          "SELECT id, user_id, agent_id, content, created_at FROM local_workspace_memories WHERE id = ?",
          decodeURIComponent(memoryId),
        ),
      );
      if (!row) return failure(404, "not_found", "The memory was not found.");
      const agent = yield* Effect.tryPromise(() => requireVisibleAgent(database, userId, row.agent_id));
      if (!agent || !canEditAgent(isAdmin, userId, { userId: agent.user_id, scope: agent.scope })) {
        return failure(403, "forbidden", "You cannot edit this memory.");
      }
      const body = yield* readJsonObject(request);
      const content = trimMemory(body.content ?? body.text);
      if (!content) return failure(400, "invalid_memory", "Enter a memory.");
      yield* Effect.tryPromise(() =>
        queryRun(database, "UPDATE local_workspace_memories SET content = ? WHERE id = ?", content, row.id),
      );
      return json({ memory: publicMemory({ ...row, content }, agent.name) });
    }
    const memoryId = memoryMatch[1];
    if (!memoryId) return failure(404, "not_found", "The memory was not found.");
    const row = yield* Effect.tryPromise(() =>
      queryFirst<MemoryRow>(
        database,
        "SELECT id, user_id, agent_id, content, created_at FROM local_workspace_memories WHERE id = ?",
        decodeURIComponent(memoryId),
      ),
    );
    if (!row) return failure(404, "not_found", "The memory was not found.");
    const agent = yield* Effect.tryPromise(() => requireVisibleAgent(database, userId, row.agent_id));
    if (!agent || !canEditAgent(isAdmin, userId, { userId: agent.user_id, scope: agent.scope })) {
      return failure(403, "forbidden", "You cannot delete this memory.");
    }
    yield* Effect.tryPromise(() => queryRun(database, "DELETE FROM local_workspace_memories WHERE id = ?", row.id));
    return json({ deleted: true });
  }

  if (path.startsWith("v1/local/workflows")) {
    const body = request.method === "GET" ? {} : yield* readJsonObject(request);
    const response = yield* Effect.tryPromise(() =>
      handleLocalWorkflows({
        db: {
          first: (sql, ...values) => queryFirst(database, sql, ...values),
          all: (sql, ...values) => queryAll(database, sql, ...values),
          run: (sql, ...values) => queryRun(database, sql, ...values),
        },
        userId,
        isAdmin,
        path,
        method: request.method,
        body,
        saveReport: async (report) => {
          // Workflow "file" outputs are PDFs saved to the workflow owner's shared Library.
          const ctx = createToolContext({
            database,
            bindings,
            userId,
            isAdmin,
            secret,
            askDepth: 0,
            scheduleTask: () => undefined,
          });
          if (!ctx.renderReport) throw new Error("PDF generation is not available on this server.");
          return ctx.renderReport(report);
        },
        runAgent: async (agentId, prompt, model) => {
          const agent = await requireVisibleAgent(database, userId, agentId);
          if (!agent) throw new Error("The agent was not found.");
          const settings = await loadSettings(database, userId);
          if (!settings || !isLocalProvider(settings.provider)) {
            throw new Error("Add an API key in Settings before you run a workflow.");
          }
          const instructions = await buildInstructions(database, userId, agent, prompt);
          // OCR models always run through Ollama; other steps use the saved provider.
          const wantsOcr = Boolean(model && /ocr/i.test(model));
          const defaultKey = await decryptApiKey(secret, settings.key_ciphertext, settings.key_iv);
          // The agent's own provider/model applies unless the step asks for OCR.
          const agentRuntime = await resolveAgentRuntime(database, secret, userId, agent, {
            provider: settings.provider,
            apiKey: defaultKey,
            model: settings.model,
          });
          if (!agentRuntime.ok) throw new Error(agentRuntime.message);
          const provider = wantsOcr ? "ollama" : agentRuntime.provider;
          const keyed =
            provider === agentRuntime.provider
              ? settings
              : ((await loadProviderKey(database, userId, provider)) ?? settings);
          const apiKey =
            provider === "ollama"
              ? keyed
                ? await decryptApiKey(secret, keyed.key_ciphertext, keyed.key_iv).catch(() => "ollama-local")
                : "ollama-local"
              : agentRuntime.apiKey;
          // Workflow steps get the MCP tools bound to this agent plus the web, image, speech and PDF tools.
          // Chat-only tools (agents, groups, schedules, browser) stay out of workflow runs.
          const mcp = await mcpToolsForAgent(database, userId, agentId);
          const workspaceTools = WORKSPACE_TOOLS.filter((tool) => WORKFLOW_TOOL_NAMES.has(tool.name));
          const stepCtx = createToolContext({
            database,
            bindings,
            userId,
            isAdmin,
            secret,
            askDepth: 0,
            provider,
            apiKey,
            model: agentRuntime.model,
            scheduleTask: () => undefined,
          });
          return runToolLoop({
            provider,
            apiKey,
            model: model || agentRuntime.model,
            instructions,
            history: [],
            userMessage: prompt,
            tools: [...workspaceTools, ...mcp.tools],
            dispatch: async (call) => {
              if (call.name.startsWith("mcp_")) return mcp.call(call.name, call.input);
              if (WORKFLOW_TOOL_NAMES.has(call.name)) return (await dispatchWorkspaceTool(call, stepCtx)).text;
              return "This tool is not available in workflow runs.";
            },
            bindings: providerBindings(bindings),
          });
        },
      }),
    );
    return response ?? failure(404, "not_found", "This path was not found.");
  }

  return failure(404, "not_found", "This path was not found.");
});
