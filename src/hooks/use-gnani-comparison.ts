"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CaptureStatus } from "@/hooks/use-audio-capture";

export type GnaniComparisonStatus = "idle" | "connecting" | "live" | "error";

export interface GnaniSegment {
  id: string;
  text: string;
  latencyMs: number | null;
  detectedLanguage: string | null;
}

interface UseGnaniComparisonOptions {
  enabled: boolean;
  captureStatus: CaptureStatus;
}

interface UseGnaniComparisonResult {
  status: GnaniComparisonStatus;
  error: string | null;
  connectLatencyMs: number | null;
  lastLatencyMs: number | null;
  detectedLanguage: string | null;
  finalSegments: GnaniSegment[];
  partialText: string;
  pushPcmChunk: (chunk: ArrayBuffer) => void;
  stopSession: () => void;
}

const MAX_CHUNK_QUEUE = 24;

/**
 * Development-only parallel STT comparison hook that streams raw 16 kHz mono PCM
 * chunks from the AudioWorklet to the server-side Gnani relay without exposing keys.
 */
export function useGnaniComparison({
  enabled,
  captureStatus,
}: UseGnaniComparisonOptions): UseGnaniComparisonResult {
  const isActive =
    process.env.NODE_ENV === "development" &&
    enabled &&
    captureStatus === "recording";

  const [status, setStatus] = useState<GnaniComparisonStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [connectLatencyMs, setConnectLatencyMs] = useState<number | null>(null);
  const [lastLatencyMs, setLastLatencyMs] = useState<number | null>(null);
  const [detectedLanguage, setDetectedLanguage] = useState<string | null>(null);
  const [finalSegments, setFinalSegments] = useState<GnaniSegment[]>([]);
  const [partialText, setPartialText] = useState("");

  const sessionIdRef = useRef<string | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);
  const queueRef = useRef<ArrayBuffer[]>([]);
  const drainingRef = useRef(false);
  const stoppedRef = useRef(true);

  const stopSession = useCallback(() => {
    stoppedRef.current = true;
    queueRef.current = [];
    drainingRef.current = false;

    const es = eventSourceRef.current;
    eventSourceRef.current = null;
    if (es) {
      es.close();
    }

    const activeId = sessionIdRef.current;
    sessionIdRef.current = null;
    if (activeId) {
      void fetch(`/api/dev/gnani/stream?sessionId=${encodeURIComponent(activeId)}`, {
        method: "DELETE",
        keepalive: true,
      }).catch(() => {
        // Ignore teardown failures.
      });
    }

    setPartialText("");
    setStatus("idle");
  }, []);

  const drainQueue = useCallback(async () => {
    if (drainingRef.current) return;
    drainingRef.current = true;

    try {
      while (!stoppedRef.current && queueRef.current.length > 0) {
        const sessionId = sessionIdRef.current;
        if (!sessionId) break;

        const nextChunk = queueRef.current.shift();
        if (!nextChunk || nextChunk.byteLength === 0) continue;

        try {
          const res = await fetch(
            `/api/dev/gnani/audio?sessionId=${encodeURIComponent(sessionId)}`,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/octet-stream",
              },
              body: nextChunk,
            }
          );

          if (!res.ok && res.status === 404) {
            break;
          }
        } catch {
          // Non-fatal chunk network glitch; SSE reports stream errors cleanly.
        }
      }
    } finally {
      drainingRef.current = false;
    }
  }, []);

  const pushPcmChunk = useCallback(
    (chunk: ArrayBuffer) => {
      if (
        process.env.NODE_ENV !== "development" ||
        stoppedRef.current ||
        !sessionIdRef.current ||
        chunk.byteLength === 0
      ) {
        return;
      }

      if (queueRef.current.length >= MAX_CHUNK_QUEUE) {
        queueRef.current.shift();
      }
      queueRef.current.push(chunk.slice(0));
      void drainQueue();
    },
    [drainQueue]
  );

  useEffect(() => {
    if (!isActive) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      stopSession();
      return;
    }

    const sessionId = `gnani_${crypto.randomUUID().replace(/-/g, "")}`;
    sessionIdRef.current = sessionId;
    stoppedRef.current = false;
    queueRef.current = [];
    setError(null);
    setConnectLatencyMs(null);
    setLastLatencyMs(null);
    setDetectedLanguage(null);
    setPartialText("");
    setStatus("connecting");

    const es = new EventSource(
      `/api/dev/gnani/stream?sessionId=${encodeURIComponent(sessionId)}`
    );
    eventSourceRef.current = es;

    es.addEventListener("connected", (event: MessageEvent<string>) => {
      try {
        const data = JSON.parse(event.data) as {
          connectLatencyMs?: number;
          languageCode?: string;
        };
        setStatus("live");
        setError(null);
        if (typeof data.connectLatencyMs === "number") {
          setConnectLatencyMs(data.connectLatencyMs);
        }
        if (typeof data.languageCode === "string") {
          setDetectedLanguage(data.languageCode);
        }
      } catch {
        setStatus("live");
      }
    });

    es.addEventListener("transcript", (event: MessageEvent<string>) => {
      try {
        const data = JSON.parse(event.data) as {
          segmentId?: string;
          text?: string;
          isFinal?: boolean;
          latencyMs?: number | null;
          detectedLanguage?: string | null;
        };

        const cleanText = data.text?.trim();
        if (!cleanText) return;

        if (typeof data.latencyMs === "number") {
          setLastLatencyMs(data.latencyMs);
        }
        if (typeof data.detectedLanguage === "string" && data.detectedLanguage) {
          setDetectedLanguage(data.detectedLanguage);
        }

        if (data.isFinal === false) {
          setPartialText(cleanText);
          return;
        }

        setPartialText("");
        const segmentId = data.segmentId || `gnani-${Date.now()}`;
        setFinalSegments((prev) => {
          const idx = prev.findIndex((s) => s.id === segmentId);
          const nextItem: GnaniSegment = {
            id: segmentId,
            text: cleanText,
            latencyMs: typeof data.latencyMs === "number" ? data.latencyMs : null,
            detectedLanguage: data.detectedLanguage ?? null,
          };
          if (idx >= 0) {
            const copy = [...prev];
            copy[idx] = nextItem;
            return copy;
          }
          return [...prev, nextItem];
        });
      } catch {
        // Ignore malformed SSE payload.
      }
    });

    es.addEventListener("provider_error", (event: MessageEvent<string>) => {
      try {
        const data = JSON.parse(event.data) as { message?: string };
        setError(data.message ?? "Gnani streaming connection error.");
      } catch {
        setError("Gnani streaming connection error.");
      }
      setStatus("error");
    });

    es.addEventListener("closed", () => {
      if (!stoppedRef.current) {
        setStatus((curr) => (curr === "error" ? "error" : "idle"));
      }
    });

    es.onerror = () => {
      if (stoppedRef.current) return;
      if (es.readyState === EventSource.CLOSED) {
        setStatus("error");
        setError((prev) => prev ?? "Gnani comparison stream disconnected (check GNANI_API_KEY).");
      }
    };

    const handlePageHide = () => {
      stopSession();
    };
    window.addEventListener("pagehide", handlePageHide);

    return () => {
      window.removeEventListener("pagehide", handlePageHide);
      stopSession();
    };
  }, [isActive, stopSession]);

  return {
    status,
    error,
    connectLatencyMs,
    lastLatencyMs,
    detectedLanguage,
    finalSegments,
    partialText,
    pushPcmChunk,
    stopSession,
  };
}
