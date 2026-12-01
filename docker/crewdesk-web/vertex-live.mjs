#!/usr/bin/env node
/**
 * Self-host Vertex Gemini Live bridge for crewdesk-web.
 * Browser WS  <->  this process  <->  Vertex BidiGenerateContent
 * Auth: HMAC ticket from auth-api (WORKSPACE_KEY_SECRET).
 */
import http from "node:http";
import crypto from "node:crypto";
import { WebSocketServer, WebSocket } from "ws";

const PORT = Number(process.env.VERTEX_LIVE_PORT || 3101);
const PROJECT = (process.env.VERTEX_PROJECT || "").trim();
const LOCATION = (process.env.VERTEX_LIVE_LOCATION || process.env.VERTEX_LOCATION || "us-central1").trim();
const MODEL = (process.env.VERTEX_LIVE_MODEL || "gemini-live-2.5-flash-native-audio").trim();
const SECRET = (process.env.WORKSPACE_KEY_SECRET || "").trim();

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

async function metadataToken() {
  const res = await fetch("http://169.254.169.254/computeMetadata/v1/instance/service-accounts/default/token", {
    headers: { "Metadata-Flavor": "Google" },
  });
  if (!res.ok) throw new Error(`metadata token ${res.status}`);
  const body = await res.json();
  if (!body.access_token) throw new Error("metadata token missing");
  return body.access_token;
}

async function projectFromMetadata() {
  if (PROJECT) return PROJECT;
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
  const token = await metadataToken();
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
    res.end(JSON.stringify({ ok: true, enabled, model: MODEL, location: LOCATION }));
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
