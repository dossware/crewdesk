import { isDynamicRecord, isString } from "@openbot/contracts/runtime-values";

export interface VertexMediaResult {
  mimeType: string;
  bytes: Uint8Array;
  model: string;
}

export interface VertexMediaBindings {
  workspaceKeySecret?: string;
  vertexLivePort?: string;
  fetchImpl?: (input: string | URL, init?: RequestInit) => Promise<Response>;
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

/** POST one media request to the local vertex-live bridge; the bridge holds the Google credentials. */
async function callMediaBridge(
  path: "/v1/local/live/speech" | "/v1/local/live/video",
  payload: Record<string, unknown>,
  bindings: VertexMediaBindings,
  fallbackMessage: string,
): Promise<VertexMediaResult> {
  const secret = bindings.workspaceKeySecret?.trim();
  if (!secret) throw new Error("Vertex media generation is not configured on this server.");
  const port = Number(bindings.vertexLivePort?.trim() || "3101");
  if (!Number.isFinite(port) || port <= 0) throw new Error("Vertex media bridge port is invalid.");
  const fetchImpl = bindings.fetchImpl ?? fetch;
  const response = await fetchImpl(`http://127.0.0.1:${port}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-workspace-secret": secret,
    },
    body: JSON.stringify(payload),
  });
  const raw = await response.text();
  let body: unknown = null;
  try {
    body = raw ? JSON.parse(raw) : null;
  } catch {
    body = null;
  }
  if (!response.ok) {
    const message =
      isDynamicRecord(body) && isString(body.error)
        ? body.error
        : raw.trim() || `${fallbackMessage} (${response.status}).`;
    throw new Error(message);
  }
  if (!isDynamicRecord(body) || !isString(body.data) || !body.data) {
    throw new Error(`${fallbackMessage} returned an empty response.`);
  }
  const mimeType = isString(body.mimeType) && body.mimeType ? body.mimeType : "application/octet-stream";
  const model = isString(body.model) ? body.model : "";
  return { mimeType, bytes: base64ToBytes(body.data), model };
}

/** Text to speech with Gemini TTS (WAV output). */
export function generateVertexSpeech(
  input: { text: string; voice?: string },
  bindings: VertexMediaBindings,
): Promise<VertexMediaResult> {
  return callMediaBridge("/v1/local/live/speech", { text: input.text, voice: input.voice }, bindings, "Vertex speech");
}

/** Video with Veo on Vertex (MP4 with generated audio). Takes one to three minutes. */
export function generateVertexVideo(
  input: { prompt: string; durationSeconds?: number; aspectRatio?: "16:9" | "9:16" },
  bindings: VertexMediaBindings,
): Promise<VertexMediaResult> {
  return callMediaBridge(
    "/v1/local/live/video",
    { prompt: input.prompt, durationSeconds: input.durationSeconds, aspectRatio: input.aspectRatio },
    bindings,
    "Vertex video",
  );
}
