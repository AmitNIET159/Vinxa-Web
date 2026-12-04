"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CaptureStatus } from "@/hooks/use-audio-capture";
import { getLanguageOption, type MeetingLanguageMode } from "@/lib/languages";
import {
  normalizeDiarizedSpeakerLabel,
  resolveTurnSpeakerFromAssemblyAi,
  UNCERTAIN_SPEAKER_LABEL,
} from "@/lib/speakers";
import type { PersistedTranscriptItem } from "@/types/meeting";

export type TranscriptionConnectionState =
  | "idle"
  | "connecting"
  | "live"
  | "reconnecting"
  | "error";

export type TranscriptionErrorKind =
  | "missing_api_key"
  | "token_failed"
  | "unsupported_audioworklet"
  | "unsupported_language"
  | "websocket_error"
  | "network_offline"
  | "session_terminated";

export interface TranscriptionErrorState {
  kind: TranscriptionErrorKind;
  title: string;
  message: string;
}

interface UseLiveTranscriptionOptions {
  enabled: boolean;
  captureStatus: CaptureStatus;
  audioContext: AudioContext | null;
  audioSourceNode: AudioNode | null;
  initialTranscript?: PersistedTranscriptItem[];
  languageMode?: MeetingLanguageMode;
  onPcmChunk?: (chunk: ArrayBuffer) => void;
}

interface UseLiveTranscriptionResult {
  connectionState: TranscriptionConnectionState;
  error: TranscriptionErrorState | null;
  noTranscriptWarning: boolean;
  detectedLanguage: string | null;
  partialText: string;
  partialSpeaker: string | null;
  partialStartMs: number | null;
  finalTurns: PersistedTranscriptItem[];
  connectLatencyMs: number | null;
  lastTurnLatencyMs: number | null;
  reconnect: () => void;
  finalizeTranscription: () => Promise<PersistedTranscriptItem[]>;
}

interface AssemblyAiWord {
  text?: string;
  start?: number;
  end?: number;
  speaker?: string;
  speaker_label?: string;
}

interface AssemblyAiMessage {
  type?: string;
  id?: string;
  turn_order?: number;
  end_of_turn?: boolean;
  turn_is_formatted?: boolean;
  transcript?: string;
  speaker_label?: string;
  speaker_confidence?: number;
  language_code?: string;
  words?: AssemblyAiWord[];
  error?: string;
  error_code?: number;
}

const ASSEMBLYAI_WS_URL = "wss://streaming.assemblyai.com/v3/ws";
const SPEECH_MODEL = "assemblyai-stt-3-7-realtime";
const TARGET_SAMPLE_RATE = 16000;
const WORKLET_MODULE_PATH = "/worklets/pcm16-processor.js";
const WORKLET_NAME = "pcm16-downsample-processor";
const TERMINATE_WAIT_MS = 4000;
const NO_TRANSCRIPT_TIMEOUT_MS = 14000;
const MAX_AUTO_RECONNECTS = 2;

const loadedContexts = new WeakSet<AudioContext>();

function extractWordTiming(
  words: AssemblyAiWord[] | undefined,
  fallbackMs: number
): { startMs: number; endMs: number } {
  if (!Array.isArray(words) || words.length === 0) {
    const safe = Math.max(0, Math.round(fallbackMs));
    return { startMs: safe, endMs: safe };
  }

  let firstStart: number | null = null;
  let lastEnd: number | null = null;

  for (const word of words) {
    if (
      firstStart === null &&
      typeof word.start === "number" &&
      Number.isFinite(word.start) &&
      word.start >= 0
    ) {
      firstStart = Math.round(word.start);
    }
    if (
      typeof word.end === "number" &&
      Number.isFinite(word.end) &&
      word.end >= 0
    ) {
      lastEnd = Math.round(word.end);
    }
  }

  const startMs = firstStart ?? Math.max(0, Math.round(fallbackMs));
  const endMs = Math.max(startMs, lastEnd ?? startMs);
  return { startMs, endMs };
}

/**
 * Streams 16 kHz mono PCM16 audio via AudioWorklet to AssemblyAI Streaming v3
 * using ephemeral tokens minted by POST /api/stt/token.
 */
export function useLiveTranscription({
  enabled,
  captureStatus,
  audioContext,
  audioSourceNode,
  initialTranscript = [],
  languageMode = "auto",
  onPcmChunk,
}: UseLiveTranscriptionOptions): UseLiveTranscriptionResult {
  const [connectionState, setConnectionState] =
    useState<TranscriptionConnectionState>("idle");
  const [error, setError] = useState<TranscriptionErrorState | null>(null);
  const [noTranscriptWarning, setNoTranscriptWarning] = useState(false);
  const [detectedLanguage, setDetectedLanguage] = useState<string | null>(null);
  const [partialText, setPartialText] = useState("");
  const [partialSpeaker, setPartialSpeaker] = useState<string | null>(null);
  const [partialStartMs, setPartialStartMs] = useState<number | null>(null);
  const [finalTurns, setFinalTurns] =
    useState<PersistedTranscriptItem[]>(initialTranscript);
  const [connectLatencyMs, setConnectLatencyMs] = useState<number | null>(null);
  const [lastTurnLatencyMs, setLastTurnLatencyMs] = useState<number | null>(
    null
  );
  const [connectGeneration, setConnectGeneration] = useState(0);

  const finalTurnsRef = useRef<PersistedTranscriptItem[]>(initialTranscript);
  const wsRef = useRef<WebSocket | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const silentGainRef = useRef<GainNode | null>(null);
  const isSendingAudioRef = useRef(false);
  const isFinalizingRef = useRef(false);
  const sessionSeqRef = useRef(0);
  const sessionStartTimeRef = useRef<number>(0);
  const wsInitTimeRef = useRef<number>(0);
  const firstAudioChunkAtRef = useRef<number | null>(null);
  const onPcmChunkRef = useRef(onPcmChunk);
  const reconnectAttemptsRef = useRef(0);

  useEffect(() => {
    onPcmChunkRef.current = onPcmChunk;
  }, [onPcmChunk]);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noTranscriptTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const hasReceivedAnyTranscriptRef = useRef(initialTranscript.length > 0);
  const terminationWaiterRef = useRef<(() => void) | null>(null);

  const clearTimers = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (noTranscriptTimerRef.current) {
      clearTimeout(noTranscriptTimerRef.current);
      noTranscriptTimerRef.current = null;
    }
  }, []);

  const teardownAudioNodes = useCallback(() => {
    isSendingAudioRef.current = false;

    const worklet = workletNodeRef.current;
    workletNodeRef.current = null;
    if (worklet) {
      try {
        worklet.port.postMessage({ type: "stop" });
      } catch {
        // Ignore closed port errors.
      }
      worklet.port.onmessage = null;
      try {
        worklet.disconnect();
      } catch {
        // Ignore disconnect errors.
      }
    }

    const silentGain = silentGainRef.current;
    silentGainRef.current = null;
    if (silentGain) {
      try {
        silentGain.disconnect();
      } catch {
        // Ignore disconnect errors.
      }
    }
  }, []);

  const closeSocket = useCallback((code = 1000, reason = "Client closed") => {
    const ws = wsRef.current;
    wsRef.current = null;
    if (!ws) return;

    ws.onopen = null;
    ws.onmessage = null;
    ws.onerror = null;
    ws.onclose = null;

    if (
      ws.readyState === WebSocket.OPEN ||
      ws.readyState === WebSocket.CONNECTING
    ) {
      try {
        ws.close(code, reason);
      } catch {
        // Ignore close errors.
      }
    }
  }, []);

  const cleanupAll = useCallback(() => {
    clearTimers();
    teardownAudioNodes();
    closeSocket();
  }, [clearTimers, closeSocket, teardownAudioNodes]);

  const reconnect = useCallback(() => {
    reconnectAttemptsRef.current = 0;
    setError(null);
    setConnectGeneration((prev) => prev + 1);
  }, []);

  const finalizeTranscription = useCallback(async (): Promise<
    PersistedTranscriptItem[]
  > => {
    isFinalizingRef.current = true;
    clearTimers();

    // Step (a): Stop streaming new audio frames and flush trailing samples.
    const worklet = workletNodeRef.current;
    if (worklet) {
      try {
        worklet.port.postMessage({ type: "flush" });
      } catch {
        // Ignore port failures during teardown.
      }
    }
    teardownAudioNodes();

    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      // Step (b) & (c): Send Terminate and wait up to 4s for final Turn & Termination.
      await new Promise<void>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          terminationWaiterRef.current = null;
          clearTimeout(timeoutId);
          resolve();
        };

        const timeoutId = setTimeout(finish, TERMINATE_WAIT_MS);
        terminationWaiterRef.current = finish;

        try {
          ws.send(JSON.stringify({ type: "Terminate" }));
        } catch {
          finish();
        }
      });
    }

    closeSocket();
    setPartialText("");
    setPartialSpeaker(null);
    setPartialStartMs(null);
    setConnectionState("idle");
    isFinalizingRef.current = false;

    return finalTurnsRef.current;
  }, [clearTimers, closeSocket, teardownAudioNodes]);

  // Monitor browser offline/online transitions while transcription is enabled.
  useEffect(() => {
    if (!enabled) return;

    const handleOffline = () => {
      if (captureStatus === "recording" && !isFinalizingRef.current) {
        setConnectionState("reconnecting");
        setError({
          kind: "network_offline",
          title: "Network connection interrupted",
          message:
            "Waiting for internet connectivity to resume live transcription.",
        });
      }
    };

    const handleOnline = () => {
      if (captureStatus === "recording" && !isFinalizingRef.current) {
        setError(null);
        setConnectGeneration((prev) => prev + 1);
      }
    };

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, [captureStatus, enabled]);

  // Establish token + AudioWorklet + AssemblyAI WebSocket once audio capture is active.
  useEffect(() => {
    if (!enabled) {
      cleanupAll();
      return;
    }

    if (
      captureStatus !== "recording" ||
      !audioContext ||
      !audioSourceNode
    ) {
      cleanupAll();
      if (captureStatus !== "recording") {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setPartialText("");
        setPartialSpeaker(null);
        setPartialStartMs(null);
        setNoTranscriptWarning(false);
        setConnectionState("idle");
      }
      return;
    }

    let cancelled = false;
    let receivedTerminalProtocolError = false;
    isFinalizingRef.current = false;

    const startSession = async () => {
      setError(null);
      setConnectionState(
        reconnectAttemptsRef.current > 0 ? "reconnecting" : "connecting"
      );

      // Fail honestly and explicitly when a chosen language is not supported by AssemblyAI v3 streaming.
      const languageOption = getLanguageOption(languageMode);
      if (!languageOption.assemblyAiSupported) {
        setConnectionState("error");
        setError({
          kind: "unsupported_language",
          title: `${languageOption.label} is not supported for live transcription`,
          message:
            languageOption.unsupportedReason ??
            "Select Auto-detect, Hindi + English (Hinglish), English, or Hindi to start live transcription.",
        });
        return;
      }

      // Verify AudioWorklet support before fetching a temporary token.
      if (
        typeof AudioWorkletNode === "undefined" ||
        !audioContext.audioWorklet
      ) {
        setConnectionState("error");
        setError({
          kind: "unsupported_audioworklet",
          title: "AudioWorklet is not supported",
          message:
            "This browser does not support AudioWorklet audio streaming. Use a current desktop Chrome or Edge browser.",
        });
        return;
      }

      // 1. Mint temporary AssemblyAI streaming token from our server route.
      let tempToken: string;
      try {
        const tokenRes = await fetch("/api/stt/token", {
          method: "POST",
          cache: "no-store",
        });
        const tokenData = (await tokenRes.json().catch(() => ({}))) as {
          token?: string;
          error?: string;
        };

        if (!tokenRes.ok || !tokenData.token) {
          if (cancelled) return;
          setConnectionState("error");
          setError({
            kind:
              tokenRes.status === 503 ? "missing_api_key" : "token_failed",
            title:
              tokenRes.status === 503
                ? "AssemblyAI API key missing"
                : "Could not start live transcription",
            message:
              tokenData.error ??
              "Failed to mint temporary AssemblyAI streaming token.",
          });
          return;
        }
        tempToken = tokenData.token;
      } catch {
        if (cancelled) return;
        setConnectionState("error");
        setError({
          kind: "token_failed",
          title: "Token request failed",
          message:
            "Network error while requesting a temporary streaming token.",
        });
        return;
      }

      if (cancelled) return;

      // 2. Load AudioWorklet module if not already registered on this AudioContext.
      try {
        if (!loadedContexts.has(audioContext)) {
          await audioContext.audioWorklet.addModule(WORKLET_MODULE_PATH);
          loadedContexts.add(audioContext);
        }
      } catch {
        if (cancelled) return;
        setConnectionState("error");
        setError({
          kind: "unsupported_audioworklet",
          title: "AudioWorklet initialization failed",
          message:
            "Could not initialize the browser AudioWorklet PCM converter.",
        });
        return;
      }

      if (cancelled) return;

      // 3. Open AssemblyAI Streaming v3 WebSocket with speaker diarization and official language config.
      const wsParams = new URLSearchParams({
        token: tempToken,
        speech_model: SPEECH_MODEL,
        sample_rate: String(TARGET_SAMPLE_RATE),
        format_turns: "true",
        speaker_labels: "true",
        max_speakers: "4",
        language_detection: "true",
      });
      for (const code of languageOption.assemblyAiLanguageCodes) {
        wsParams.append("language_codes", code);
      }

      const wsUrl = `${ASSEMBLYAI_WS_URL}?${wsParams.toString()}`;
      let ws: WebSocket;
      try {
        ws = new WebSocket(wsUrl);
        ws.binaryType = "arraybuffer";
      } catch {
        if (cancelled) return;
        setConnectionState("error");
        setError({
          kind: "websocket_error",
          title: "WebSocket connection failed",
          message:
            "Unable to open a WebSocket connection to AssemblyAI streaming.",
        });
        return;
      }

      wsRef.current = ws;
      sessionSeqRef.current += 1;
      const currentSessionSeq = sessionSeqRef.current;
      wsInitTimeRef.current = Date.now();
      sessionStartTimeRef.current = Date.now();
      firstAudioChunkAtRef.current = null;

      const scheduleNoTranscriptCheck = () => {
        if (noTranscriptTimerRef.current) {
          clearTimeout(noTranscriptTimerRef.current);
        }
        noTranscriptTimerRef.current = setTimeout(() => {
          if (!cancelled && !hasReceivedAnyTranscriptRef.current) {
            setNoTranscriptWarning(true);
          }
        }, NO_TRANSCRIPT_TIMEOUT_MS);
      };

      ws.onopen = () => {
        if (cancelled) {
          closeSocket();
          return;
        }

        // Attach AudioWorkletNode once socket handshake succeeds.
        try {
          const workletNode = new AudioWorkletNode(audioContext, WORKLET_NAME, {
            numberOfInputs: 1,
            numberOfOutputs: 1,
            channelCount: 1,
          });
          const silentGain = audioContext.createGain();
          silentGain.gain.value = 0;

          workletNode.port.onmessage = (event: MessageEvent<ArrayBuffer>) => {
            if (
              cancelled ||
              !isSendingAudioRef.current ||
              ws.readyState !== WebSocket.OPEN
            ) {
              return;
            }
            if (event.data instanceof ArrayBuffer && event.data.byteLength > 0) {
              if (firstAudioChunkAtRef.current === null) {
                firstAudioChunkAtRef.current = Date.now();
              }
              try {
                ws.send(event.data);
              } catch {
                // Handled by socket onerror/onclose.
              }
              if (onPcmChunkRef.current) {
                try {
                  onPcmChunkRef.current(event.data);
                } catch {
                  // Comparison tap failures must never affect AssemblyAI streaming.
                }
              }
            }
          };

          audioSourceNode.connect(workletNode);
          workletNode.connect(silentGain);
          silentGain.connect(audioContext.destination);

          workletNodeRef.current = workletNode;
          silentGainRef.current = silentGain;
          isSendingAudioRef.current = true;
          scheduleNoTranscriptCheck();
        } catch {
          setConnectionState("error");
          setError({
            kind: "unsupported_audioworklet",
            title: "AudioWorklet node failed",
            message:
              "Could not connect the AudioWorklet node to the live audio graph.",
          });
          closeSocket();
        }
      };

      ws.onmessage = (event: MessageEvent<string>) => {
        if (typeof event.data !== "string") return;

        let msg: AssemblyAiMessage;
        try {
          msg = JSON.parse(event.data) as AssemblyAiMessage;
        } catch {
          return;
        }

        if (msg.type === "Begin") {
          reconnectAttemptsRef.current = 0;
          setError(null);
          setConnectLatencyMs(Math.max(0, Date.now() - wsInitTimeRef.current));
          setConnectionState("live");
          return;
        }

        if (msg.type === "Turn") {
          const rawTranscript =
            typeof msg.transcript === "string" ? msg.transcript.trim() : "";

          if (rawTranscript.length > 0) {
            hasReceivedAnyTranscriptRef.current = true;
            setNoTranscriptWarning(false);
          }

          const elapsedMs = Date.now() - sessionStartTimeRef.current;
          const { startMs, endMs } = extractWordTiming(msg.words, elapsedMs);

          if (
            typeof msg.language_code === "string" &&
            msg.language_code.trim().length > 0
          ) {
            setDetectedLanguage(msg.language_code.trim().toLowerCase());
          }

          if (!msg.end_of_turn) {
            setPartialText(rawTranscript);
            setPartialStartMs(rawTranscript.length > 0 ? startMs : null);
            const normalizedPartialSpeaker = normalizeDiarizedSpeakerLabel(
              msg.speaker_label
            );
            setPartialSpeaker(
              rawTranscript.length > 0 &&
                normalizedPartialSpeaker !== UNCERTAIN_SPEAKER_LABEL
                ? normalizedPartialSpeaker
                : null
            );
            return;
          }

          setPartialText("");
          setPartialSpeaker(null);
          setPartialStartMs(null);

          if (!rawTranscript) {
            return;
          }

          const { speaker, speakerUncertain, speakerConfidence } =
            resolveTurnSpeakerFromAssemblyAi(
              msg.speaker_label,
              msg.words,
              msg.speaker_confidence
            );

          if (firstAudioChunkAtRef.current !== null) {
            setLastTurnLatencyMs(
              Math.max(0, Date.now() - (firstAudioChunkAtRef.current + endMs))
            );
          }

          const turnKey =
            typeof msg.turn_order === "number"
              ? `turn-${currentSessionSeq}-${msg.turn_order}`
              : `turn-${currentSessionSeq}-${Date.now()}`;

          const nextTurn: PersistedTranscriptItem = {
            id: turnKey,
            speaker,
            ...(speakerUncertain ? { speakerUncertain: true } : {}),
            ...(speakerConfidence !== undefined ? { speakerConfidence } : {}),
            text: rawTranscript,
            startMs,
            endMs,
          };

          setFinalTurns((prev) => {
            const existingIdx = prev.findIndex((item) => item.id === turnKey);
            let nextList: PersistedTranscriptItem[];
            if (existingIdx >= 0) {
              nextList = [...prev];
              nextList[existingIdx] = nextTurn;
            } else {
              nextList = [...prev, nextTurn];
            }
            finalTurnsRef.current = nextList;
            return nextList;
          });
          return;
        }

        if (msg.type === "Termination") {
          if (isFinalizingRef.current) {
            terminationWaiterRef.current?.();
            return;
          }

          teardownAudioNodes();
          closeSocket();
          setConnectionState("error");
          setError({
            kind: "session_terminated",
            title: "Transcription session terminated",
            message:
              "AssemblyAI ended the streaming session. Click Reconnect to open a fresh session.",
          });
          return;
        }

        if (msg.type === "Error" || typeof msg.error === "string") {
          const messageText =
            typeof msg.error === "string" && msg.error.trim().length > 0
              ? msg.error
              : "AssemblyAI reported a streaming error.";
          const isLanguageError =
            msg.error_code === 3006 &&
            messageText.toLowerCase().includes("language_codes");
          receivedTerminalProtocolError = true;
          setConnectionState("error");
          setError({
            kind: isLanguageError
              ? "unsupported_language"
              : "websocket_error",
            title: isLanguageError
              ? "Unsupported transcription language configuration"
              : "AssemblyAI streaming error",
            message: messageText,
          });
        }
      };

      ws.onerror = () => {
        if (cancelled || isFinalizingRef.current) return;
        // Let onclose drive reconnect or final error transition cleanly.
      };

      ws.onclose = (closeEvent) => {
        if (cancelled) return;

        if (isFinalizingRef.current) {
          terminationWaiterRef.current?.();
          return;
        }

        teardownAudioNodes();
        wsRef.current = null;

        if (receivedTerminalProtocolError) {
          return;
        }

        const cleanNormalClose = closeEvent.code === 1000;
        if (cleanNormalClose) {
          setConnectionState("idle");
          return;
        }

        if (
          reconnectAttemptsRef.current < MAX_AUTO_RECONNECTS &&
          typeof navigator !== "undefined" &&
          navigator.onLine !== false
        ) {
          reconnectAttemptsRef.current += 1;
          setConnectionState("reconnecting");
          reconnectTimerRef.current = setTimeout(() => {
            if (!cancelled) {
              setConnectGeneration((prev) => prev + 1);
            }
          }, 1200);
          return;
        }

        setConnectionState("error");
        setError({
          kind: "websocket_error",
          title: "Live transcription disconnected",
          message:
            closeEvent.reason ||
            "The AssemblyAI WebSocket connection closed unexpectedly. Click Reconnect to resume.",
        });
      };
    };

    void startSession();

    return () => {
      cancelled = true;
      cleanupAll();
    };
  }, [
    audioContext,
    audioSourceNode,
    captureStatus,
    cleanupAll,
    closeSocket,
    connectGeneration,
    enabled,
    languageMode,
    teardownAudioNodes,
  ]);

  return {
    connectionState,
    error,
    noTranscriptWarning,
    detectedLanguage,
    partialText,
    partialSpeaker,
    partialStartMs,
    finalTurns,
    connectLatencyMs,
    lastTurnLatencyMs,
    reconnect,
    finalizeTranscription,
  };
}
