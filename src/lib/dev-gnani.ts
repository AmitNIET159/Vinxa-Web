import WebSocket from "ws";

const GNANI_STREAM_URL = "wss://api.vachana.ai/stt/v3/stream";
const GNANI_MODEL = "prisma-v3.0";
const GNANI_LANGUAGE_CODE = "indic-auto";
const GNANI_FORMAT = "codemix";
const MAX_PENDING_AUDIO_CHUNKS = 30;
const SESSION_IDLE_TIMEOUT_MS = 5 * 60 * 1000;

export type GnaniSseEmitter = (
  eventName: string,
  payload: Record<string, unknown>
) => void;

interface GnaniSession {
  id: string;
  ws: WebSocket;
  isOpen: boolean;
  closed: boolean;
  pendingAudio: Buffer[];
  emit: GnaniSseEmitter;
  idleTimer: ReturnType<typeof setTimeout>;
}

declare global {
  var _vinxaDevGnaniSessions: Map<string, GnaniSession> | undefined;
}

function getSessionMap(): Map<string, GnaniSession> {
  if (!globalThis._vinxaDevGnaniSessions) {
    globalThis._vinxaDevGnaniSessions = new Map<string, GnaniSession>();
  }
  return globalThis._vinxaDevGnaniSessions;
}

function resetIdleTimer(session: GnaniSession): void {
  clearTimeout(session.idleTimer);
  session.idleTimer = setTimeout(() => {
    closeGnaniSession(session.id);
  }, SESSION_IDLE_TIMEOUT_MS);
}

export function closeGnaniSession(sessionId: string): void {
  const sessions = getSessionMap();
  const session = sessions.get(sessionId);
  if (!session) return;

  sessions.delete(sessionId);
  session.closed = true;
  session.isOpen = false;
  session.pendingAudio = [];
  clearTimeout(session.idleTimer);

  if (
    session.ws.readyState === WebSocket.OPEN ||
    session.ws.readyState === WebSocket.CONNECTING
  ) {
    try {
      session.ws.close(1000, "Session closed");
    } catch {
      // Ignore close errors during cleanup.
    }
  }
}

export function startGnaniSession(
  sessionId: string,
  emit: GnaniSseEmitter
): { ok: true } | { ok: false; status: number; error: string } {
  if (process.env.NODE_ENV !== "development") {
    return {
      ok: false,
      status: 404,
      error: "Gnani test endpoint is only enabled in development.",
    };
  }

  const apiKey = process.env.GNANI_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      status: 503,
      error:
        "GNANI_API_KEY is not configured on the server. Add it to .env.local for development comparison testing.",
    };
  }

  closeGnaniSession(sessionId);

  const startedAtMs = Date.now();
  const ws = new WebSocket(GNANI_STREAM_URL, {
    headers: {
      "X-API-Key-ID": apiKey,
      model: GNANI_MODEL,
      language_code: GNANI_LANGUAGE_CODE,
      format: GNANI_FORMAT,
      "x-sample-rate": "16000",
      "x-partials": "true",
      partials: "true",
      partials_enabled: "true",
    },
  });

  const session: GnaniSession = {
    id: sessionId,
    ws,
    isOpen: false,
    closed: false,
    pendingAudio: [],
    emit,
    idleTimer: setTimeout(() => {
      closeGnaniSession(sessionId);
    }, SESSION_IDLE_TIMEOUT_MS),
  };

  getSessionMap().set(sessionId, session);

  ws.on("unexpected-response", (_req, res) => {
    if (session.closed) return;
    session.emit("provider_error", {
      message: `Gnani rejected WebSocket handshake (HTTP ${res.statusCode ?? 502}). Check GNANI_API_KEY and model configuration.`,
    });
    closeGnaniSession(sessionId);
  });

  ws.on("open", () => {
    if (session.closed) return;
    session.isOpen = true;
    resetIdleTimer(session);

    for (const chunk of session.pendingAudio) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(chunk);
      }
    }
    session.pendingAudio = [];
  });

  ws.on("message", (rawData, isBinary) => {
    if (session.closed || isBinary) return;
    resetIdleTimer(session);

    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(rawData.toString("utf8")) as Record<string, unknown>;
    } catch {
      return;
    }

    const msgType = typeof msg.type === "string" ? msg.type : "";

    if (msgType === "connected") {
      const config =
        msg.config && typeof msg.config === "object"
          ? (msg.config as Record<string, unknown>)
          : {};
      session.emit("connected", {
        connectLatencyMs: Math.max(0, Date.now() - startedAtMs),
        languageCode:
          typeof config.language_code === "string"
            ? config.language_code
            : GNANI_LANGUAGE_CODE,
        format:
          typeof config.format === "string" ? config.format : GNANI_FORMAT,
        partialsEnabled: Boolean(config.partials_enabled),
      });
      return;
    }

    if (msgType === "speech_start") {
      session.emit("speech_start", {
        tMs: typeof msg.t_ms === "number" ? Math.round(msg.t_ms) : null,
      });
      return;
    }

    if (
      msgType === "transcript" ||
      msgType === "final_transcript" ||
      msgType === "partial_transcript"
    ) {
      const textCandidate =
        typeof msg.text === "string"
          ? msg.text
          : typeof msg.transcript === "string"
            ? msg.transcript
            : "";
      const text = textCandidate.trim();
      if (!text) return;

      const isFinal =
        msgType === "partial_transcript" ? false : msg.is_final !== false;

      const segmentId =
        typeof msg.segment_id === "string" && msg.segment_id.trim()
          ? msg.segment_id.trim()
          : typeof msg.utterance_id === "string" && msg.utterance_id.trim()
            ? msg.utterance_id.trim()
            : `gnani-${Date.now()}`;

      const detectedLanguage =
        typeof msg.detected_language_code === "string"
          ? msg.detected_language_code
          : typeof msg.language_code === "string"
            ? msg.language_code
            : null;

      session.emit("transcript", {
        segmentId,
        text,
        isFinal,
        latencyMs:
          typeof msg.latency === "number" && Number.isFinite(msg.latency)
            ? Math.round(msg.latency)
            : null,
        detectedLanguage,
      });
      return;
    }

    if (msgType === "error" || typeof msg.error === "string") {
      const errText =
        typeof msg.message === "string" && msg.message.trim()
          ? msg.message.trim()
          : typeof msg.error === "string" && msg.error.trim()
            ? msg.error.trim()
            : "Gnani reported a streaming error.";
      session.emit("provider_error", { message: errText });
    }
  });

  ws.on("error", () => {
    if (session.closed) return;
    session.emit("provider_error", {
      message: "WebSocket connection error while streaming to Gnani.",
    });
  });

  ws.on("close", (code) => {
    if (session.closed) return;
    const unexpected = code !== 1000 && code !== 1005;
    if (unexpected) {
      session.emit("provider_error", {
        message: `Gnani stream closed unexpectedly (code ${code}).`,
      });
    }
    session.emit("closed", { code });
    closeGnaniSession(sessionId);
  });

  return { ok: true };
}

export function sendGnaniAudioChunk(
  sessionId: string,
  pcmChunk: Buffer
): { ok: true } | { ok: false; status: number; error: string } {
  const session = getSessionMap().get(sessionId);
  if (!session || session.closed) {
    return {
      ok: false,
      status: 404,
      error: "Gnani streaming session not found or already closed.",
    };
  }

  resetIdleTimer(session);

  if (!session.isOpen) {
    if (session.pendingAudio.length >= MAX_PENDING_AUDIO_CHUNKS) {
      session.pendingAudio.shift();
    }
    session.pendingAudio.push(pcmChunk);
    return { ok: true };
  }

  if (session.ws.readyState === WebSocket.OPEN) {
    session.ws.send(pcmChunk);
    return { ok: true };
  }

  return {
    ok: false,
    status: 409,
    error: "Gnani streaming socket is not open.",
  };
}
