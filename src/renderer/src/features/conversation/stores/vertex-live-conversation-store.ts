import { createStore, onCleanup } from "solid-js";
import type { VoicePhase, VoiceTalkMode } from "@openbot/ui/features/conversation/VoicePill";

type LiveStep = VoicePhase;

function quietLevels(): number[] {
  return Array.from({ length: 24 }, () => 0.08);
}

function bytesToBase64(bytes: Uint8Array): string {
  let s = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) s += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(s);
}

function floatTo16BitPCM(float32: Float32Array): Int16Array {
  const out = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i += 1) {
    const s = Math.max(-1, Math.min(1, float32[i] ?? 0));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

function downsampleTo16k(input: Float32Array, inputRate: number): Float32Array {
  if (!inputRate || inputRate === 16000) return input;
  const ratio = inputRate / 16000;
  const outLen = Math.max(1, Math.floor(input.length / ratio));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i += 1) out[i] = input[Math.min(input.length - 1, Math.floor(i * ratio))] ?? 0;
  return out;
}

export function createVertexLiveConversation(deps: {
  agentId: string;
  agentName?: string;
  system?: string;
  requestTicket: () => Promise<{ ticket: string; wsPath: string; agentName: string; system: string }>;
}) {
  const [state, setState] = createStore({
    step: "starting" as LiveStep,
    muted: false,
    talking: false,
    error: null as string | null,
    levels: quietLevels(),
  });

  let disposed = false;
  let ws: WebSocket | null = null;
  let mediaStream: MediaStream | null = null;
  let audioCtx: AudioContext | null = null;
  let processor: ScriptProcessorNode | null = null;
  let playCtx: AudioContext | null = null;
  let nextPlayTime = 0;
  let muted = false;
  let pushToTalk = false;
  let talking = false;
  let meterTimer: ReturnType<typeof setInterval> | undefined;

  function setStep(next: LiveStep): void {
    setState("step", next);
  }

  function fail(message: string | null): void {
    release();
    setStep("listening");
    muted = true;
    setState({ muted: true, error: message, levels: quietLevels() });
  }

  function release(): void {
    if (meterTimer) clearInterval(meterTimer);
    meterTimer = undefined;
    try {
      processor?.disconnect();
    } catch {
      /* */
    }
    processor = null;
    try {
      mediaStream?.getTracks().forEach((t) => t.stop());
    } catch {
      /* */
    }
    mediaStream = null;
    try {
      void audioCtx?.close();
    } catch {
      /* */
    }
    audioCtx = null;
    try {
      ws?.close();
    } catch {
      /* */
    }
    ws = null;
  }

  function playPCM24k(b64: string): void {
    try {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      const samples = new Int16Array(bytes.buffer);
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!playCtx) {
        playCtx = new AC({ sampleRate: 24000 });
        nextPlayTime = playCtx.currentTime;
      }
      const f32 = new Float32Array(samples.length);
      for (let i = 0; i < samples.length; i += 1) f32[i] = (samples[i] ?? 0) / 32768;
      const buf = playCtx.createBuffer(1, f32.length, 24000);
      buf.copyToChannel(f32, 0);
      const src = playCtx.createBufferSource();
      src.buffer = buf;
      src.connect(playCtx.destination);
      const startAt = Math.max(playCtx.currentTime, nextPlayTime);
      src.start(startAt);
      nextPlayTime = startAt + buf.duration;
      setStep("speaking");
    } catch {
      /* ignore */
    }
  }

  async function startMic(socket: WebSocket): Promise<void> {
    mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
    });
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audioCtx = new AC();
    const source = audioCtx.createMediaStreamSource(mediaStream);
    const inputRate = audioCtx.sampleRate || 48000;
    processor = audioCtx.createScriptProcessor(4096, 1, 1);
    processor.onaudioprocess = (e) => {
      if (disposed || muted || (pushToTalk && !talking) || socket.readyState !== WebSocket.OPEN) return;
      const input = e.inputBuffer.getChannelData(0);
      const pcm = floatTo16BitPCM(downsampleTo16k(input, inputRate));
      socket.send(JSON.stringify({ type: "audio", data: bytesToBase64(new Uint8Array(pcm.buffer)) }));
      let sum = 0;
      for (let i = 0; i < input.length; i += 32) sum += Math.abs(input[i] ?? 0);
      const level = Math.min(1, (sum / (input.length / 32)) * 4);
      setState(
        "levels",
        Array.from({ length: 24 }, (_, i) => Math.max(0.08, level * (0.4 + (i % 5) * 0.12))),
      );
      if (level > 0.05) setStep("listening");
    };
    source.connect(processor);
    const silent = audioCtx.createGain();
    silent.gain.value = 0;
    processor.connect(silent);
    silent.connect(audioCtx.destination);
    await audioCtx.resume();
  }

  async function start(): Promise<void> {
    try {
      const ticket = await deps.requestTicket();
      const proto = window.location.protocol === "https:" ? "wss" : "ws";
      const qs = new URLSearchParams({ ticket: ticket.ticket });
      const socket = new WebSocket(`${proto}://${window.location.host}${ticket.wsPath}?${qs}`);
      ws = socket;
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("เชื่อมสายหมดเวลา")), 45000);
        socket.onerror = () => {
          clearTimeout(timer);
          reject(new Error("เชื่อมสาย Vertex ไม่ได้"));
        };
        socket.onopen = () => {
          socket.send(
            JSON.stringify({
              type: "start",
              agent: ticket.agentName || deps.agentName || "Agent",
              system: ticket.system || deps.system || "",
            }),
          );
        };
        socket.onmessage = async (ev) => {
          let msg: { type?: string; message?: string; data?: string; text?: string; role?: string };
          try {
            msg = JSON.parse(String(ev.data));
          } catch {
            return;
          }
          if (msg.type === "ready") {
            try {
              await startMic(socket);
              clearTimeout(timer);
              setStep("listening");
              resolve();
            } catch (err) {
              clearTimeout(timer);
              reject(err instanceof Error ? err : new Error(String(err)));
            }
            return;
          }
          if (msg.type === "error") {
            clearTimeout(timer);
            reject(new Error(msg.message || "live error"));
            return;
          }
          if (msg.type === "audio" && msg.data) playPCM24k(msg.data);
          if (msg.type === "transcript" && msg.text) {
            setStep(msg.role === "assistant" ? "speaking" : "listening");
          }
        };
        socket.onclose = () => {
          if (!disposed && state.step !== "starting") fail("สายหลุด");
        };
      });
    } catch (err) {
      fail(err instanceof Error ? err.message : String(err));
    }
  }

  function toggleMute(): void {
    muted = !muted;
    setState("muted", muted);
    if (mediaStream) for (const track of mediaStream.getAudioTracks()) track.enabled = !muted;
  }

  function setTalkMode(mode: VoiceTalkMode): void {
    pushToTalk = mode === "push";
  }

  void start();
  onCleanup(() => {
    disposed = true;
    try {
      ws?.send(JSON.stringify({ type: "end" }));
    } catch {
      /* */
    }
    release();
  });

  return {
    phase: (): VoicePhase => state.step,
    muted: () => state.muted,
    talking: () => state.talking,
    error: () => state.error,
    downloadProgress: () => null,
    levels: () => state.levels,
    toggleMute,
    setTalkMode,
    startTalking: () => {
      talking = true;
      setState("talking", true);
    },
    stopTalking: () => {
      talking = false;
      setState("talking", false);
    },
    cancelTalking: () => {
      talking = false;
      setState("talking", false);
    },
    interrupt: () => undefined,
    dispose: () => {
      disposed = true;
      try {
        ws?.send(JSON.stringify({ type: "end" }));
      } catch {
        /* */
      }
      release();
    },
  };
}
