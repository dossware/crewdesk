import { type DynamicRecord, isDynamicRecord, isString } from "@openbot/contracts/runtime-values";
import { recordFromUnknown, type ToolCall, type ToolDefinition } from "./local-workspace-tools";

export const LOCAL_PROVIDERS = ["anthropic", "openai", "gemini", "ollama"] as const;
export type LocalProvider = (typeof LOCAL_PROVIDERS)[number];

export function isLocalProvider(value: unknown): value is LocalProvider {
  return typeof value === "string" && LOCAL_PROVIDERS.some((item) => item === value);
}

export const PROVIDER_MODELS: Record<LocalProvider, string> = {
  anthropic: "claude-sonnet-5-5",
  openai: "gpt-4.1-mini",
  gemini: "gemini-3-flash-preview",
  ollama: "qwen3.8:latest",
};

const KNOWN_MODELS: Record<LocalProvider, readonly string[]> = {
  anthropic: ["claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5", "claude-sonnet-4-5"],
  openai: ["gpt-4.1", "gpt-4.1-mini"],
  gemini: ["gemini-3-flash-preview", "gemini-3.1-pro-preview", "gemini-2.0-flash"],
  ollama: ["qwen3.8:latest", "scb10x/typhoon-ocr1.5-3b:latest", "glm-ocr:latest"],
};

export function isOllamaOcrModel(model: string): boolean {
  const id = model.trim().toLowerCase();
  return id.includes("ocr") || id.includes("typhoon-ocr") || id.includes("glm-ocr");
}

export const DEFAULT_OLLAMA_BASE_URL = "https://ollama.dossware.com";

export function resolveProviderModel(provider: LocalProvider, model?: string | null): string {
  const trimmed = typeof model === "string" ? model.trim() : "";
  // Retired Hermes tag → plain Qwen.
  if (provider === "ollama" && /hermes/i.test(trimmed)) return PROVIDER_MODELS.ollama;
  if (trimmed && KNOWN_MODELS[provider].includes(trimmed)) return trimmed;
  if (trimmed && provider === "anthropic" && trimmed.startsWith("claude-")) return trimmed;
  if (trimmed && provider === "openai" && (trimmed.startsWith("gpt-") || trimmed.startsWith("o"))) return trimmed;
  if (trimmed && provider === "gemini" && trimmed.startsWith("gemini-")) return trimmed;
  // Ollama model tags are free-form (name:tag).
  if (trimmed && provider === "ollama") return trimmed;
  return PROVIDER_MODELS[provider];
}

export const PROVIDER_TIMEOUT_MS = 60_000;
export const OLLAMA_TIMEOUT_MS = 180_000;
export const TOOL_ROUND_CAP = 8;
const HISTORY_LIMIT = 40;

export class ProviderError extends Error {
  readonly code = "provider_error";
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

export interface ChatHistoryItem {
  role: string;
  content: string;
  agentName?: string;
}

/** Sentinel stored as the Gemini/Claude "key" when the user has no API key and uses Vertex via the VM bridge. */
export const VERTEX_GEMINI_KEY = "vertex";

export interface ProviderBindings {
  endpoint(fallback: string): string;
  ollamaBaseUrl?: () => string;
  vertexBridge?: () => { port: string; secret: string } | null;
  fetchImpl?: (input: string | URL, init?: RequestInit) => Promise<Response>;
}

export async function runToolLoop(options: {
  provider: LocalProvider;
  apiKey: string;
  model?: string | null;
  instructions: string;
  history: ChatHistoryItem[];
  userMessage: string;
  tools: ToolDefinition[];
  dispatch: (call: ToolCall) => Promise<string>;
  bindings: ProviderBindings;
  timeoutMs?: number;
  maxRounds?: number;
}): Promise<string> {
  const controller = new AbortController();
  const defaultTimeout = options.provider === "ollama" ? OLLAMA_TIMEOUT_MS : PROVIDER_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? defaultTimeout);
  const events: ProviderEvent[] = [...historyTurns(options.history), { kind: "user", content: options.userMessage }];
  const model = resolveProviderModel(options.provider, options.model);
  try {
    const rounds = options.maxRounds ?? TOOL_ROUND_CAP;
    let lastText = "";
    for (let round = 0; round < rounds; round += 1) {
      const turn = await completeProviderTurn({
        provider: options.provider,
        apiKey: options.apiKey,
        model,
        instructions: options.instructions,
        events,
        tools: options.tools,
        bindings: options.bindings,
        signal: controller.signal,
      });
      lastText = turn.text;
      if (turn.toolCalls.length === 0) return turn.text.trim() || lastText;
      events.push({ kind: "assistant", content: turn.text, toolCalls: turn.toolCalls });
      for (const call of turn.toolCalls) {
        const result = await options.dispatch(call);
        events.push({ kind: "tool", id: call.id, name: call.name, content: result });
      }
    }
    return lastText.trim() || "The tool loop reached its step limit.";
  } finally {
    clearTimeout(timer);
  }
}

type ProviderEvent =
  | { kind: "user"; content: string }
  | { kind: "assistant"; content: string; toolCalls?: ToolCall[] }
  | { kind: "tool"; id: string; name: string; content: string };

interface CompletionTurn {
  text: string;
  toolCalls: ToolCall[];
}

async function completeProviderTurn(options: {
  provider: LocalProvider;
  apiKey: string;
  model: string;
  instructions: string;
  events: ProviderEvent[];
  tools: ToolDefinition[];
  bindings: ProviderBindings;
  signal: AbortSignal;
}): Promise<CompletionTurn> {
  if (options.provider === "anthropic") return completeAnthropic(options);
  if (options.provider === "openai") return completeOpenAi(options);
  if (options.provider === "ollama") return completeOllama(options);
  return completeGemini(options);
}

function ollamaChatCompletionsUrl(bindings: ProviderBindings): string {
  const base = (bindings.ollamaBaseUrl?.() ?? DEFAULT_OLLAMA_BASE_URL).replace(/\/+$/u, "");
  return `${base}/v1/chat/completions`;
}

async function completeOllama(options: {
  apiKey: string;
  model: string;
  instructions: string;
  events: ProviderEvent[];
  tools: ToolDefinition[];
  bindings: ProviderBindings;
  signal: AbortSignal;
}): Promise<CompletionTurn> {
  return completeOpenAi({
    ...options,
    apiKey: options.apiKey.trim() || "ollama-local",
    bindings: {
      ...options.bindings,
      endpoint: () => ollamaChatCompletionsUrl(options.bindings),
    },
  });
}

function historyTurns(history: ChatHistoryItem[]): ProviderEvent[] {
  const turns: ProviderEvent[] = [];
  for (const row of history) {
    if (row.role !== "user" && row.role !== "assistant") continue;
    if (!row.content.trim()) continue;
    const content = row.role === "assistant" && row.agentName ? `[${row.agentName}] ${row.content}` : row.content;
    turns.push({ kind: row.role, content });
  }
  return turns.slice(-HISTORY_LIMIT);
}

async function completeAnthropic(options: {
  apiKey: string;
  model: string;
  instructions: string;
  events: ProviderEvent[];
  tools: ToolDefinition[];
  bindings: ProviderBindings;
  signal: AbortSignal;
}): Promise<CompletionTurn> {
  const messages: DynamicRecord[] = [];
  for (const event of options.events) {
    if (event.kind === "user") {
      messages.push({ role: "user", content: event.content });
      continue;
    }
    if (event.kind === "assistant") {
      const content: DynamicRecord[] = [];
      if (event.content.trim()) content.push({ type: "text", text: event.content });
      for (const call of event.toolCalls ?? []) {
        content.push({ type: "tool_use", id: call.id, name: call.name, input: call.input });
      }
      messages.push({ role: "assistant", content });
      continue;
    }
    const last = messages[messages.length - 1];
    const result = { type: "tool_result", tool_use_id: event.id, content: event.content };
    if (last && last.role === "user" && Array.isArray(last.content)) last.content.push(result);
    else messages.push({ role: "user", content: [result] });
  }
  const body = {
    model: options.model,
    max_tokens: 8192,
    system: options.instructions,
    messages,
    ...(options.tools.length > 0
      ? {
          tools: options.tools.map((tool) => ({
            name: tool.name,
            description: tool.description,
            input_schema: tool.parameters,
          })),
        }
      : {}),
  };
  const response =
    options.apiKey === VERTEX_GEMINI_KEY
      ? await vertexBridgeFetch({
          path: "/v1/local/live/claude",
          model: options.model,
          body,
          bindings: options.bindings,
          signal: options.signal,
        })
      : await providerFetch({
          url: options.bindings.endpoint("https://api.anthropic.com/v1/messages"),
          headers: {
            "content-type": "application/json",
            "x-api-key": options.apiKey,
            "anthropic-version": "2023-06-01",
          },
          body,
          bindings: options.bindings,
          signal: options.signal,
        });
  const content = isDynamicRecord(response) && Array.isArray(response.content) ? response.content : [];
  let text = "";
  const toolCalls: ToolCall[] = [];
  for (const part of content) {
    if (!isDynamicRecord(part)) continue;
    if (part.type === "text" && isString(part.text) && part.text.trim()) text += part.text;
    if (part.type === "tool_use" && isString(part.id) && isString(part.name)) {
      toolCalls.push({ id: part.id, name: part.name, input: recordFromUnknown(part.input) });
    }
  }
  if (!text.trim() && toolCalls.length === 0) throw new ProviderError("The provider returned an empty reply.", 502);
  return { text: text.trim(), toolCalls };
}

async function completeOpenAi(options: {
  apiKey: string;
  model: string;
  instructions: string;
  events: ProviderEvent[];
  tools: ToolDefinition[];
  bindings: ProviderBindings;
  signal: AbortSignal;
}): Promise<CompletionTurn> {
  const messages: DynamicRecord[] = [{ role: "system", content: options.instructions }];
  for (const event of options.events) {
    if (event.kind === "user") {
      messages.push({ role: "user", content: event.content });
      continue;
    }
    if (event.kind === "assistant") {
      messages.push({
        role: "assistant",
        content: event.content || null,
        ...(event.toolCalls && event.toolCalls.length > 0
          ? {
              tool_calls: event.toolCalls.map((call) => ({
                id: call.id,
                type: "function",
                function: { name: call.name, arguments: JSON.stringify(call.input) },
              })),
            }
          : {}),
      });
      continue;
    }
    messages.push({ role: "tool", tool_call_id: event.id, content: event.content });
  }
  const body = {
    model: options.model,
    messages,
    // Ask for long replies — local Ollama and workflow OCR/content jobs need room.
    max_tokens: 8192,
    ...(options.tools.length > 0
      ? {
          tools: options.tools.map((tool) => ({
            type: "function",
            function: { name: tool.name, description: tool.description, parameters: tool.parameters },
          })),
        }
      : {}),
  };
  const response = await providerFetch({
    url: options.bindings.endpoint("https://api.openai.com/v1/chat/completions"),
    headers: { "content-type": "application/json", authorization: `Bearer ${options.apiKey}` },
    body,
    bindings: options.bindings,
    signal: options.signal,
  });
  const choices = isDynamicRecord(response) && Array.isArray(response.choices) ? response.choices : [];
  const first = choices[0];
  const message = isDynamicRecord(first) && isDynamicRecord(first.message) ? first.message : null;
  const text = message && isString(message.content) ? message.content.trim() : "";
  const toolCalls: ToolCall[] = [];
  const rawCalls = message && Array.isArray(message.tool_calls) ? message.tool_calls : [];
  for (const raw of rawCalls) {
    if (!isDynamicRecord(raw) || !isString(raw.id) || !isDynamicRecord(raw.function) || !isString(raw.function.name)) {
      continue;
    }
    toolCalls.push({ id: raw.id, name: raw.function.name, input: recordFromUnknown(raw.function.arguments) });
  }
  if (!text && toolCalls.length === 0) throw new ProviderError("The provider returned an empty reply.", 502);
  return { text, toolCalls };
}

async function completeGemini(options: {
  apiKey: string;
  model: string;
  instructions: string;
  events: ProviderEvent[];
  tools: ToolDefinition[];
  bindings: ProviderBindings;
  signal: AbortSignal;
}): Promise<CompletionTurn> {
  const contents: DynamicRecord[] = [];
  // Gemini needs every result for one model turn in a single user turn, with one part per call.
  let resultParts: DynamicRecord[] | null = null;
  for (const event of options.events) {
    if (event.kind === "user") {
      resultParts = null;
      contents.push({ role: "user", parts: [{ text: event.content }] });
      continue;
    }
    if (event.kind === "assistant") {
      resultParts = null;
      const parts: DynamicRecord[] = [];
      if (event.content.trim()) parts.push({ text: event.content });
      for (const call of event.toolCalls ?? []) {
        parts.push({
          functionCall: { name: call.name, args: call.input },
          ...(call.thoughtSignature ? { thoughtSignature: call.thoughtSignature } : {}),
        });
      }
      contents.push({ role: "model", parts });
      continue;
    }
    const part: DynamicRecord = { functionResponse: { name: event.name, response: { content: event.content } } };
    if (resultParts) {
      resultParts.push(part);
    } else {
      resultParts = [part];
      contents.push({ role: "user", parts: resultParts });
    }
  }
  const body = {
    system_instruction: { parts: [{ text: options.instructions }] },
    contents,
    ...(options.tools.length > 0
      ? {
          tools: [
            {
              functionDeclarations: options.tools.map((tool) => ({
                name: tool.name,
                description: tool.description,
                parameters: tool.parameters,
              })),
            },
          ],
        }
      : {}),
  };
  const fallback = `https://generativelanguage.googleapis.com/v1beta/models/${options.model}:generateContent`;
  const response =
    options.apiKey === VERTEX_GEMINI_KEY
      ? await vertexGeminiFetch({ model: options.model, body, bindings: options.bindings, signal: options.signal })
      : await providerFetch({
          url: options.bindings.endpoint(fallback),
          headers: { "content-type": "application/json", "x-goog-api-key": options.apiKey },
          body,
          bindings: options.bindings,
          signal: options.signal,
        });
  const candidates = isDynamicRecord(response) && Array.isArray(response.candidates) ? response.candidates : [];
  const first = candidates[0];
  const parts =
    isDynamicRecord(first) && isDynamicRecord(first.content) && Array.isArray(first.content.parts)
      ? first.content.parts
      : [];
  let text = "";
  const toolCalls: ToolCall[] = [];
  let callIndex = 0;
  for (const part of parts) {
    if (!isDynamicRecord(part)) continue;
    if (isString(part.text) && part.text.trim()) text += part.text;
    if (isDynamicRecord(part.functionCall) && isString(part.functionCall.name)) {
      callIndex += 1;
      toolCalls.push({
        id: `call_${callIndex}`,
        name: part.functionCall.name,
        input: recordFromUnknown(part.functionCall.args),
        ...(isString(part.thoughtSignature) ? { thoughtSignature: part.thoughtSignature } : {}),
      });
    }
  }
  if (!text.trim() && toolCalls.length === 0) throw new ProviderError("The provider returned an empty reply.", 502);
  return { text: text.trim(), toolCalls };
}

/** Gemini via Vertex: the VM bridge holds ADC, so no API key is needed. */
function vertexGeminiFetch(options: {
  model: string;
  body: DynamicRecord;
  bindings: ProviderBindings;
  signal: AbortSignal;
}): Promise<DynamicRecord | null> {
  return vertexBridgeFetch({ ...options, path: "/v1/local/live/generate" });
}

/** Claude/Gemini via Vertex: the VM bridge holds ADC, so no API key is needed. */
async function vertexBridgeFetch(options: {
  path: string;
  model: string;
  body: DynamicRecord;
  bindings: ProviderBindings;
  signal: AbortSignal;
}): Promise<DynamicRecord | null> {
  const bridge = options.bindings.vertexBridge?.();
  if (!bridge || !bridge.secret) {
    throw new ProviderError("Vertex AI is not configured on this server.", 503);
  }
  const port = Number(bridge.port || "3101");
  const fetchImpl = options.bindings.fetchImpl ?? fetch;
  const response = await fetchImpl(`http://127.0.0.1:${port}${options.path}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-workspace-secret": bridge.secret },
    body: JSON.stringify({ model: options.model, request: options.body }),
    signal: options.signal,
  }).catch((error: unknown) => {
    if (error instanceof Error && error.name === "AbortError") {
      throw new ProviderError("The provider timed out.", 504);
    }
    throw new ProviderError("Vertex AI could not be reached from this server.", 502);
  });
  const text = await response.text();
  if (!response.ok) providerFailure(response.status, text);
  try {
    const value = JSON.parse(text);
    return isDynamicRecord(value) ? value : null;
  } catch {
    throw new ProviderError("The provider returned an invalid response.", 502);
  }
}

async function providerFetch(options: {
  url: string;
  headers: HeadersInit;
  body: DynamicRecord;
  bindings: ProviderBindings;
  signal: AbortSignal;
}): Promise<DynamicRecord | null> {
  const fetchImpl = options.bindings.fetchImpl ?? fetch;
  const response = await fetchImpl(options.url, {
    method: "POST",
    headers: options.headers,
    body: JSON.stringify(options.body),
    signal: options.signal,
  }).catch((error: unknown) => {
    if (error instanceof Error && error.name === "AbortError") {
      throw new ProviderError("The provider timed out.", 504);
    }
    throw new ProviderError("The provider could not be reached.", 502);
  });
  const text = await response.text();
  if (!response.ok) providerFailure(response.status, text);
  try {
    const value = JSON.parse(text);
    return isDynamicRecord(value) ? value : null;
  } catch {
    throw new ProviderError("The provider returned an invalid response.", 502);
  }
}

function providerFailure(status: number, body = ""): never {
  const detail = providerErrorDetail(body);
  const message =
    status === 401 || status === 403
      ? (detail ?? "The API key was refused. Check the key and provider.")
      : status === 429
        ? (detail ?? "The provider rate-limited the request. Try again in a moment.")
        : (detail ?? "The provider could not complete this request.");
  throw new ProviderError(message, status >= 400 && status < 600 ? status : 502);
}

function providerErrorDetail(body: string): string | null {
  const trimmed = body.trim();
  if (!trimmed) return null;
  try {
    const value = JSON.parse(trimmed) as unknown;
    if (!isDynamicRecord(value)) return trimmed.slice(0, 240);
    const error = isDynamicRecord(value.error) ? value.error : value;
    if (isString(error.message) && error.message.trim()) return error.message.trim().slice(0, 240);
    if (isString(value.message) && value.message.trim()) return value.message.trim().slice(0, 240);
  } catch {
    // Keep a short raw body when the provider did not return JSON.
  }
  return trimmed.slice(0, 240);
}
