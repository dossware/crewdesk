import { isDynamicRecord, isString } from "@openbot/contracts/runtime-values";

export interface VertexImageResult {
  mimeType: string;
  bytes: Uint8Array;
  model: string;
}

export interface VertexImageBindings {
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

/**
 * Ask the local vertex-live bridge to generate an image (Gemini on Vertex ADC).
 * Keeps GCE metadata auth outside workerd.
 */
export async function generateVertexImage(prompt: string, bindings: VertexImageBindings): Promise<VertexImageResult> {
  const secret = bindings.workspaceKeySecret?.trim();
  if (!secret) throw new Error("Vertex image generation is not configured on this server.");
  const port = Number(bindings.vertexLivePort?.trim() || "3101");
  if (!Number.isFinite(port) || port <= 0) throw new Error("Vertex image bridge port is invalid.");
  const fetchImpl = bindings.fetchImpl ?? fetch;
  const response = await fetchImpl(`http://127.0.0.1:${port}/v1/local/live/image`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-workspace-secret": secret,
    },
    body: JSON.stringify({ prompt }),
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
        : raw.trim() || `Vertex image failed (${response.status}).`;
    throw new Error(message);
  }
  if (!isDynamicRecord(body) || !isString(body.data) || !body.data) {
    throw new Error("Vertex image returned an empty response.");
  }
  const mimeType = isString(body.mimeType) && body.mimeType.startsWith("image/") ? body.mimeType : "image/png";
  const model = isString(body.model) ? body.model : "gemini-3-pro-image";
  return { mimeType, bytes: base64ToBytes(body.data), model };
}
