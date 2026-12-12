#!/usr/bin/env node
import crypto from "node:crypto";
import fs from "node:fs";
/**
 * Self-host Vertex Gemini Live bridge for crewdesk-web.
 * Browser WS  <->  this process  <->  Vertex BidiGenerateContent
 * Auth: HMAC ticket from auth-api (WORKSPACE_KEY_SECRET).
 * Google auth: VERTEX_CREDENTIAL_FILE (service account JSON) or GCE metadata ADC.
 */
import http from "node:http";
import path from "node:path";
import { WebSocket, WebSocketServer } from "ws";

const PORT = Number(process.env.VERTEX_LIVE_PORT || 3101);
const PROJECT = (process.env.VERTEX_PROJECT || "").trim();
const LOCATION = (process.env.VERTEX_LIVE_LOCATION || process.env.VERTEX_LOCATION || "us-central1").trim();
const MODEL = (process.env.VERTEX_LIVE_MODEL || "gemini-live-2.5-flash-native-audio").trim();
const IMAGE_MODEL = (process.env.VERTEX_IMAGE_MODEL || "gemini-3-pro-image").trim();
const IMAGE_LOCATION = (
  process.env.VERTEX_IMAGE_LOCATION ||
  process.env.VERTEX_LOCATION ||
  LOCATION ||
  "us-central1"
).trim();
// Gemini 3.x text models are served on the "global" Vertex endpoint (not regional).
const LIBRARY_ROOT = path.resolve((process.env.LIBRARY_ROOT || "/data/library").trim());
const TEXT_LOCATION = (process.env.VERTEX_TEXT_LOCATION || "global").trim();
const SECRET = (process.env.WORKSPACE_KEY_SECRET || "").trim();
const CREDENTIAL_FILE = (process.env.VERTEX_CREDENTIAL_FILE || process.env.GOOGLE_APPLICATION_CREDENTIALS || "").trim();

function b64url(buf) {
  return Buffer.from(buf).toString("base64url");
}

function verifyTicket(ticket) {
  if (!SECRET || !ticket) return null;
  const parts = String(ticket).split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;
  const expect = crypto.createHmac("sha256", SECRET).update(payloadB64).digest("base64url");
  if (sig !== expect) return null;
  try {
    const payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    if (!payload || typeof payload.exp !== "number" || Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

let cachedSa = null;
function loadServiceAccount() {
  if (!CREDENTIAL_FILE) return null;
  if (cachedSa) return cachedSa;
  const raw = fs.readFileSync(CREDENTIAL_FILE, "utf8");
  const json = JSON.parse(raw);
  if (!json?.client_email || !json?.private_key)
    throw new Error("VERTEX_CREDENTIAL_FILE is missing client_email/private_key");
  cachedSa = json;
  return cachedSa;
}

async function serviceAccountToken() {
  const sa = loadServiceAccount();
  if (!sa) throw new Error("no service account file");
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claim = b64url(
    Buffer.from(
      JSON.stringify({
        iss: sa.client_email,
        scope: "https://www.googleapis.com/auth/cloud-platform",
        aud: "https://oauth2.googleapis.com/token",
        iat: now,
        exp: now + 3600,
      }),
    ),
  );
  const unsigned = `${header}.${claim}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(unsigned);
  signer.end();
  const assertion = `${unsigned}.${b64url(signer.sign(sa.private_key))}`;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  const body = await res.json();
  if (!res.ok || !body.access_token) {
    throw new Error(`service account token ${res.status}: ${body.error || JSON.stringify(body).slice(0, 200)}`);
  }
  return body.access_token;
}

async function metadataToken() {
  const res = await fetch("http://169.254.169.254/computeMetadata/v1/instance/service-accounts/default/token", {
    headers: { "Metadata-Flavor": "Google" },
  });
  if (!res.ok) throw new Error(`metadata token ${res.status}`);
  const body = await res.json();
  if (!body.access_token) throw new Error("metadata token missing");
  return body.access_token;
}

async function accessToken() {
  if (CREDENTIAL_FILE) return serviceAccountToken();
  return metadataToken();
}

async function projectFromMetadata() {
  if (PROJECT) return PROJECT;
  if (CREDENTIAL_FILE) {
    const sa = loadServiceAccount();
    if (sa?.project_id) return String(sa.project_id);
  }
  const res = await fetch("http://169.254.169.254/computeMetadata/v1/project/project-id", {
    headers: { "Metadata-Flavor": "Google" },
  });
  if (!res.ok) throw new Error(`metadata project ${res.status}`);
  return (await res.text()).trim();
}

function vertexHost(location) {
  return location === "global" ? "aiplatform.googleapis.com" : `${location}-aiplatform.googleapis.com`;
}

function extractTranscript(sc, key) {
  const block = sc?.[key];
  if (!block || typeof block !== "object") return "";
  const text = block.text;
  return typeof text === "string" ? text : "";
}

function extractAudioB64(sc) {
  const out = [];
  const modelTurn = sc?.modelTurn;
  const parts = modelTurn?.parts;
  if (!Array.isArray(parts)) return out;
  for (const part of parts) {
    const inline = part?.inlineData;
    if (inline && typeof inline.data === "string" && String(inline.mimeType || "").includes("audio")) {
      out.push(inline.data);
    }
  }
  return out;
}

async function openVertexSession(system) {
  const project = await projectFromMetadata();
  const token = await accessToken();
  const host = vertexHost(LOCATION);
  const paths = [
    "/ws/google.cloud.aiplatform.v1.LlmBidiService/BidiGenerateContent",
    "/ws/google.cloud.aiplatform.v1beta1.LlmBidiService/BidiGenerateContent",
  ];
  let vertex = null;
  let lastErr = null;
  for (const path of paths) {
    try {
      vertex = new WebSocket(`wss://${host}${path}`, {
        headers: { Authorization: `Bearer ${token}` },
        handshakeTimeout: 20000,
      });
      await new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error("vertex dial timeout")), 20000);
        vertex.once("open", () => {
          clearTimeout(t);
          resolve();
        });
        vertex.once("error", (err) => {
          clearTimeout(t);
          reject(err);
        });
      });
      break;
    } catch (err) {
      lastErr = err;
      try {
        vertex?.terminate();
      } catch {
        /* */
      }
      vertex = null;
    }
  }
  if (!vertex) throw lastErr || new Error("vertex dial failed");

  const modelPath = `projects/${project}/locations/${LOCATION}/publishers/google/models/${MODEL}`;
  const setup = {
    setup: {
      model: modelPath,
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName: "Aoede" } },
        },
      },
      inputAudioTranscription: {},
      outputAudioTranscription: {},
    },
  };
  if (system && String(system).trim()) {
    setup.setup.systemInstruction = { parts: [{ text: String(system).trim() }] };
  }
  vertex.send(JSON.stringify(setup));

  const first = await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("vertex setup timeout")), 20000);
    vertex.once("message", (raw) => {
      clearTimeout(t);
      resolve(String(raw));
    });
    vertex.once("error", (err) => {
      clearTimeout(t);
      reject(err);
    });
  });
  const parsed = JSON.parse(first);
  if (parsed.error) {
    try {
      vertex.close();
    } catch {
      /* */
    }
    throw new Error(`vertex setup: ${JSON.stringify(parsed.error)}`);
  }
  return { vertex, project };
}

function readJsonBody(req, limit = 64_000) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error("Request body too large."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch (error) {
        reject(error);
      }
    });
    req.on("error", reject);
  });
}

function libraryFile(key) {
  if (typeof key !== "string" || !key || key.length > 400 || key.startsWith("/") || key.includes("\\")) {
    throw new Error("Invalid library path.");
  }
  if (key.split("/").some((part) => !part || part === "." || part === "..")) {
    throw new Error("Invalid library path.");
  }
  const full = path.resolve(LIBRARY_ROOT, key);
  if (!full.startsWith(LIBRARY_ROOT + path.sep)) throw new Error("Invalid library path.");
  return full;
}

function json(res, status, body) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

async function generateImage(prompt) {
  const project = await projectFromMetadata();
  const token = await accessToken();
  const host = vertexHost(IMAGE_LOCATION);
  const url = `https://${host}/v1/projects/${project}/locations/${IMAGE_LOCATION}/publishers/google/models/${IMAGE_MODEL}:generateContent`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: `Generate an image: ${prompt}` }] }],
      generationConfig: { responseModalities: ["TEXT", "IMAGE"] },
    }),
  });
  const text = await response.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (!response.ok) {
    const message = body?.error?.message || text.slice(0, 400) || `Vertex image HTTP ${response.status}`;
    throw new Error(message);
  }
  const parts = body?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) throw new Error("Vertex image returned no candidates.");
  for (const part of parts) {
    const inline = part?.inlineData;
    if (inline && typeof inline.data === "string" && String(inline.mimeType || "").startsWith("image/")) {
      return { mimeType: inline.mimeType || "image/png", data: inline.data, model: IMAGE_MODEL };
    }
  }
  throw new Error("Vertex image returned no image bytes.");
}

/**
 * Gemini text/tool turns on Vertex (no API key). Body is the Gemini generateContent request;
 * the response is returned as-is so auth-api can parse candidates/functionCall like the public API.
 */
async function generateText(model, requestBody) {
  const project = await projectFromMetadata();
  const token = await accessToken();
  const location = TEXT_LOCATION;
  const url = `https://${vertexHost(location)}/v1/projects/${project}/locations/${location}/publishers/google/models/${model}:generateContent`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(requestBody),
  });
  const text = await response.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (!response.ok) {
    const message = body?.error?.message || text.slice(0, 400) || `Vertex text HTTP ${response.status}`;
    throw new Error(message);
  }
  if (!body || typeof body !== "object") throw new Error("Vertex text returned an empty response.");
  return body;
}

// Claude (Anthropic) on Vertex AI — no Anthropic API key needed, billed through the GCP project.
// auth-api sends a standard Anthropic Messages body; we add anthropic_version and call rawPredict.
// Vertex model ids look like "claude-sonnet-4-5@20250929"; friendly aliases map via VERTEX_CLAUDE_MODELS (JSON).
const CLAUDE_LOCATION = (process.env.VERTEX_CLAUDE_LOCATION || "global").trim();
let claudeAliases = {};
try {
  claudeAliases = JSON.parse(process.env.VERTEX_CLAUDE_MODELS || "{}");
} catch {
  claudeAliases = {};
}
async function generateClaude(model, requestBody) {
  const project = await projectFromMetadata();
  const token = await accessToken();
  const vertexModel = claudeAliases[model] || model;
  const url = `https://${vertexHost(CLAUDE_LOCATION)}/v1/projects/${project}/locations/${CLAUDE_LOCATION}/publishers/anthropic/models/${vertexModel}:rawPredict`;
  const { model: _ignored, ...rest } = requestBody;
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ ...rest, anthropic_version: "vertex-2023-10-16" }),
  });
  const text = await response.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (!response.ok) {
    const message = body?.error?.message || text.slice(0, 400) || `Vertex Claude HTTP ${response.status}`;
    throw new Error(message);
  }
  if (!body || typeof body !== "object") throw new Error("Vertex Claude returned an empty response.");
  return body;
}

// Speech (Gemini TTS) and video (Veo) on Vertex. Defaults are the top-tier models on Vertex AI.
const TTS_MODEL = (process.env.VERTEX_TTS_MODEL || "gemini-2.5-pro-tts").trim();
const TTS_LOCATION = (process.env.VERTEX_TTS_LOCATION || "us-central1").trim();
const VIDEO_MODEL = (process.env.VERTEX_VIDEO_MODEL || "veo-3.1-generate-001").trim();
const VIDEO_LOCATION = (process.env.VERTEX_VIDEO_LOCATION || "us-central1").trim();
const VIDEO_TIMEOUT_MS = 8 * 60_000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** POST one Vertex publisher-model method (generateContent, predictLongRunning, fetchPredictOperation). */
async function vertexModelPost(location, model, method, requestBody) {
  const project = await projectFromMetadata();
  const token = await accessToken();
  const url = `https://${vertexHost(location)}/v1/projects/${project}/locations/${location}/publishers/google/models/${model}:${method}`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(requestBody),
  });
  const text = await response.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (!response.ok) {
    throw new Error(body?.error?.message || text.slice(0, 400) || `Vertex ${method} HTTP ${response.status}`);
  }
  return body;
}

/** Gemini TTS returns raw 16-bit PCM; wrap it in a WAV header so every browser can play it. */
function pcmToWav(pcm, sampleRate, channels = 1, bitsPerSample = 16) {
  const header = Buffer.alloc(44);
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

async function generateSpeech(text, voice) {
  const body = await vertexModelPost(TTS_LOCATION, TTS_MODEL, "generateContent", {
    contents: [{ role: "user", parts: [{ text }] }],
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
    },
  });
  const inline = body?.candidates?.[0]?.content?.parts?.find((part) => part?.inlineData?.data)?.inlineData;
  if (!inline) throw new Error("Vertex speech returned no audio.");
  const mimeType = String(inline.mimeType || "");
  if (/wav|mpeg|mp3|ogg/i.test(mimeType)) {
    return { mimeType: mimeType.includes("wav") ? "audio/wav" : mimeType, data: inline.data, model: TTS_MODEL };
  }
  const rate = Number(/rate=(\d+)/i.exec(mimeType)?.[1] || 24000);
  const wav = pcmToWav(Buffer.from(inline.data, "base64"), rate);
  return { mimeType: "audio/wav", data: wav.toString("base64"), model: TTS_MODEL };
}

/** Veo is a long-running operation: start it, then poll until the clip is ready (1-3 minutes). */
async function generateVideo({ prompt, durationSeconds, aspectRatio }) {
  const started = await vertexModelPost(VIDEO_LOCATION, VIDEO_MODEL, "predictLongRunning", {
    instances: [{ prompt }],
    parameters: {
      aspectRatio,
      durationSeconds,
      sampleCount: 1,
      generateAudio: true,
      personGeneration: "allow_adult",
    },
  });
  const operationName = started?.name;
  if (!operationName) throw new Error("Vertex video did not start an operation.");
  const deadline = Date.now() + VIDEO_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await sleep(10_000);
    const operation = await vertexModelPost(VIDEO_LOCATION, VIDEO_MODEL, "fetchPredictOperation", { operationName });
    if (!operation?.done) continue;
    if (operation.error) throw new Error(operation.error.message || "Video generation failed.");
    const video = operation.response?.videos?.[0];
    if (video?.bytesBase64Encoded) {
      return { mimeType: video.mimeType || "video/mp4", data: video.bytesBase64Encoded, model: VIDEO_MODEL };
    }
    const reason = operation.response?.raiMediaFilteredReasons?.[0];
    throw new Error(reason ? `Video was blocked: ${reason}` : "Vertex video returned no clip.");
  }
  throw new Error("Video generation took too long. Try a shorter prompt.");
}

const server = http.createServer(async (req, res) => {
  if (req.url?.startsWith("/health") || req.url?.startsWith("/v1/local/live/health")) {
    let enabled = false;
    try {
      await projectFromMetadata();
      enabled = Boolean(SECRET);
    } catch {
      enabled = false;
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        ok: true,
        enabled,
        model: MODEL,
        imageModel: IMAGE_MODEL,
        location: LOCATION,
        imageLocation: IMAGE_LOCATION,
      }),
    );
    return;
  }
  if (req.method === "POST" && (req.url === "/v1/local/live/image" || req.url?.startsWith("/v1/local/live/image?"))) {
    const headerSecret = String(req.headers["x-workspace-secret"] || "");
    if (!SECRET || headerSecret !== SECRET) {
      json(res, 401, { error: "Unauthorized." });
      return;
    }
    try {
      const body = await readJsonBody(req);
      const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
      if (!prompt) {
        json(res, 400, { error: "Enter an image prompt." });
        return;
      }
      if (prompt.length > 4000) {
        json(res, 400, { error: "The image prompt is too long." });
        return;
      }
      const image = await generateImage(prompt);
      json(res, 200, image);
    } catch (error) {
      json(res, 502, { error: error?.message || "Vertex image generation failed." });
    }
    return;
  }
  if (req.method === "POST" && (req.url === "/v1/local/live/speech" || req.url?.startsWith("/v1/local/live/speech?"))) {
    const headerSecret = String(req.headers["x-workspace-secret"] || "");
    if (!SECRET || headerSecret !== SECRET) {
      json(res, 401, { error: "Unauthorized." });
      return;
    }
    try {
      const body = await readJsonBody(req);
      const text = typeof body?.text === "string" ? body.text.trim() : "";
      if (!text) {
        json(res, 400, { error: "Enter the text to speak." });
        return;
      }
      if (text.length > 4000) {
        json(res, 400, { error: "The speech text is too long." });
        return;
      }
      const voice = typeof body?.voice === "string" && /^[A-Za-z]{2,20}$/.test(body.voice) ? body.voice : "Kore";
      json(res, 200, await generateSpeech(text, voice));
    } catch (error) {
      json(res, 502, { error: error?.message || "Vertex speech generation failed." });
    }
    return;
  }
  if (req.method === "POST" && (req.url === "/v1/local/live/video" || req.url?.startsWith("/v1/local/live/video?"))) {
    const headerSecret = String(req.headers["x-workspace-secret"] || "");
    if (!SECRET || headerSecret !== SECRET) {
      json(res, 401, { error: "Unauthorized." });
      return;
    }
    try {
      const body = await readJsonBody(req);
      const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
      if (!prompt) {
        json(res, 400, { error: "Describe the video to generate." });
        return;
      }
      if (prompt.length > 2000) {
        json(res, 400, { error: "The video prompt is too long." });
        return;
      }
      const durationSeconds = [4, 6, 8].includes(Number(body?.durationSeconds)) ? Number(body.durationSeconds) : 8;
      const aspectRatio = body?.aspectRatio === "9:16" ? "9:16" : "16:9";
      json(res, 200, await generateVideo({ prompt, durationSeconds, aspectRatio }));
    } catch (error) {
      json(res, 502, { error: error?.message || "Vertex video generation failed." });
    }
    return;
  }
  if (
    req.method === "POST" &&
    (req.url === "/v1/local/live/generate" || req.url?.startsWith("/v1/local/live/generate?"))
  ) {
    const headerSecret = String(req.headers["x-workspace-secret"] || "");
    if (!SECRET || headerSecret !== SECRET) {
      json(res, 401, { error: "Unauthorized." });
      return;
    }
    try {
      const body = await readJsonBody(req, 1_000_000);
      const model = typeof body?.model === "string" ? body.model.trim() : "";
      if (!/^gemini-[a-z0-9.-]+$/i.test(model)) {
        json(res, 400, { error: "Choose a valid Gemini model." });
        return;
      }
      if (!body?.request || typeof body.request !== "object") {
        json(res, 400, { error: "Missing Gemini request body." });
        return;
      }
      const result = await generateText(model, body.request);
      json(res, 200, result);
    } catch (error) {
      json(res, 502, { error: error?.message || "Vertex text generation failed." });
    }
    return;
  }
  if (req.method === "POST" && (req.url === "/v1/local/live/claude" || req.url?.startsWith("/v1/local/live/claude?"))) {
    const headerSecret = String(req.headers["x-workspace-secret"] || "");
    if (!SECRET || headerSecret !== SECRET) {
      json(res, 401, { error: "Unauthorized." });
      return;
    }
    try {
      const body = await readJsonBody(req, 2_000_000);
      const model = typeof body?.model === "string" ? body.model.trim() : "";
      if (!/^claude-[a-z0-9.@-]+$/i.test(model)) {
        json(res, 400, { error: "Choose a valid Claude model." });
        return;
      }
      if (!body?.request || typeof body.request !== "object") {
        json(res, 400, { error: "Missing Claude request body." });
        return;
      }
      json(res, 200, await generateClaude(model, body.request));
    } catch (error) {
      json(res, 502, { error: error?.message || "Vertex Claude generation failed." });
    }
    return;
  }
  if (req.method === "POST" && req.url?.startsWith("/v1/local/library/")) {
    const headerSecret = String(req.headers["x-workspace-secret"] || "");
    if (!SECRET || headerSecret !== SECRET) {
      json(res, 401, { error: "Unauthorized." });
      return;
    }
    const op = req.url.split("?")[0].slice("/v1/local/library/".length);
    try {
      const body = await readJsonBody(req, 40_000_000);
      const full = libraryFile(body?.key);
      if (op === "write") {
        await fs.promises.mkdir(path.dirname(full), { recursive: true });
        await fs.promises.writeFile(full, Buffer.from(String(body.data || ""), "base64"));
        json(res, 200, { ok: true });
      } else if (op === "read") {
        try {
          const buf = await fs.promises.readFile(full);
          json(res, 200, { data: buf.toString("base64") });
        } catch (error) {
          if (error?.code === "ENOENT") json(res, 404, { error: "The file was not found." });
          else throw error;
        }
      } else if (op === "delete") {
        await fs.promises.unlink(full).catch((error) => {
          if (error?.code !== "ENOENT") throw error;
        });
        json(res, 200, { ok: true });
      } else {
        json(res, 404, { error: "Unknown library operation." });
      }
    } catch (error) {
      json(res, 502, { error: error?.message || "Library operation failed." });
    }
    return;
  }
  res.writeHead(404);
  res.end("not found");
});

const wss = new WebSocketServer({ server, path: "/v1/local/live" });

wss.on("connection", async (client, req) => {
  const url = new URL(req.url || "/", "http://localhost");
  const ticket = url.searchParams.get("ticket") || "";
  const claims = verifyTicket(ticket);
  if (!claims) {
    client.send(JSON.stringify({ type: "error", message: "Live ticket invalid or expired. Refresh and try again." }));
    client.close();
    return;
  }

  const startMsg = await new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), 15000);
    client.once("message", (raw) => {
      clearTimeout(timer);
      try {
        resolve(JSON.parse(String(raw)));
      } catch {
        resolve(null);
      }
    });
  });
  if (!startMsg || startMsg.type !== "start") {
    client.send(JSON.stringify({ type: "error", message: "Expected start message." }));
    client.close();
    return;
  }
  const agentName = String(startMsg.agent || "Agent");
  const system = String(startMsg.system || "");

  let vertex;
  try {
    const opened = await openVertexSession(
      system ||
        `You are ${agentName}, on a live phone call. Speak naturally. Prefer Thai if the user speaks Thai. Keep replies conversational.`,
    );
    vertex = opened.vertex;
  } catch (err) {
    client.send(JSON.stringify({ type: "error", message: `เปิดสาย Vertex ไม่ได้: ${err?.message || err}` }));
    client.close();
    return;
  }

  const sendClient = (obj) => {
    if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify(obj));
  };
  sendClient({ type: "ready", agent: agentName, model: MODEL });

  try {
    vertex.send(
      JSON.stringify({
        clientContent: {
          turns: [
            {
              role: "user",
              parts: [{ text: "สายเชื่อมแล้ว — ทักสั้น ๆ แล้วถามว่าต้องการให้ช่วยอะไร" }],
            },
          ],
          turnComplete: true,
        },
      }),
    );
  } catch {
    /* */
  }

  const closeBoth = () => {
    try {
      client.close();
    } catch {
      /* */
    }
    try {
      vertex.close();
    } catch {
      /* */
    }
  };

  vertex.on("message", (raw) => {
    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (msg.error) {
      sendClient({ type: "error", message: `AI: ${JSON.stringify(msg.error)}` });
      closeBoth();
      return;
    }
    const sc = msg.serverContent;
    if (!sc || typeof sc !== "object") return;
    const userT = extractTranscript(sc, "inputTranscription");
    if (userT) sendClient({ type: "transcript", role: "user", text: userT });
    const asstT = extractTranscript(sc, "outputTranscription");
    if (asstT) sendClient({ type: "transcript", role: "assistant", text: asstT });
    for (const data of extractAudioB64(sc)) {
      sendClient({ type: "audio", data, rate: 24000 });
    }
  });
  vertex.on("close", () => {
    sendClient({ type: "error", message: "สายฝั่ง AI หลุด" });
    try {
      client.close();
    } catch {
      /* */
    }
  });
  vertex.on("error", () => closeBoth());

  client.on("message", (raw) => {
    let inMsg;
    try {
      inMsg = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (inMsg.type === "end") {
      closeBoth();
      return;
    }
    if (inMsg.type === "text" && inMsg.text) {
      vertex.send(
        JSON.stringify({
          clientContent: {
            turns: [{ role: "user", parts: [{ text: String(inMsg.text) }] }],
            turnComplete: true,
          },
        }),
      );
      return;
    }
    if (inMsg.type === "audio" && inMsg.data) {
      vertex.send(
        JSON.stringify({
          realtimeInput: {
            audio: { mimeType: "audio/pcm;rate=16000", data: inMsg.data },
          },
        }),
      );
    }
  });
  client.on("close", () => {
    try {
      vertex.close();
    } catch {
      /* */
    }
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`[vertex-live] listening on :${PORT} model=${MODEL} location=${LOCATION}`);
});
