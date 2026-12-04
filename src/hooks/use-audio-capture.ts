"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AudioSourceMode } from "@/types/meeting";

export type CaptureStatus =
  | "idle"
  | "requesting"
  | "recording"
  | "stopped"
  | "error";

export type CaptureErrorKind =
  | "browser_unsupported"
  | "microphone_denied"
  | "tab_capture_cancelled"
  | "tab_audio_missing"
  | "audio_context_failed"
  | "capture_failed";

export interface CaptureErrorState {
  kind: CaptureErrorKind;
  title: string;
  message: string;
}

interface UseAudioCaptureOptions {
  sourceMode: AudioSourceMode;
}

interface UseAudioCaptureResult {
  status: CaptureStatus;
  error: CaptureErrorState | null;
  elapsedSec: number;
  isMicMuted: boolean;
  analyser: AnalyserNode | null;
  micAnalyser: AnalyserNode | null;
  tabAnalyser: AnalyserNode | null;
  audioContext: AudioContext | null;
  audioSourceNode: AudioNode | null;
  mimeType: string | null;
  startCapture: () => Promise<void>;
  stopCapture: () => Promise<void>;
  toggleMicMute: () => void;
  clearError: () => void;
}

function stopStreamTracks(stream: MediaStream | null): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      // Ignore already-stopped track errors.
    }
  }
}

function getAudioConstraints(): MediaTrackConstraints | boolean {
  if (typeof navigator === "undefined" || !navigator.mediaDevices) {
    return true;
  }

  const supported = navigator.mediaDevices.getSupportedConstraints?.() ?? {};
  const constraints: MediaTrackConstraints = {};

  if (supported.echoCancellation) constraints.echoCancellation = true;
  if (supported.noiseSuppression) constraints.noiseSuppression = true;
  if (supported.autoGainControl) constraints.autoGainControl = true;

  return Object.keys(constraints).length > 0 ? constraints : true;
}

function pickSupportedRecorderMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;

  const candidates = ["audio/webm;codecs=opus", "audio/webm"];
  for (const candidate of candidates) {
    if (MediaRecorder.isTypeSupported(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

function classifyMediaError(
  err: unknown,
  stage: "display" | "mic"
): CaptureErrorState {
  const name = err instanceof Error ? err.name : "";

  if (stage === "display") {
    if (
      name === "NotAllowedError" ||
      name === "AbortError" ||
      name === "PermissionDeniedError"
    ) {
      return {
        kind: "tab_capture_cancelled",
        title: "Tab capture was cancelled",
        message:
          "No browser tab was selected. Click Start Audio Capture and choose the meeting tab with Share tab audio enabled.",
      };
    }

    return {
      kind: "capture_failed",
      title: "Unable to capture browser tab",
      message:
        err instanceof Error && err.message
          ? err.message
          : "An unexpected error occurred while accessing tab capture.",
    };
  }

  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return {
      kind: "microphone_denied",
      title: "Microphone permission denied",
      message:
        "Allow microphone access for this site in your browser address bar settings, then click Start Audio Capture again.",
    };
  }

  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return {
      kind: "microphone_denied",
      title: "No microphone found",
      message:
        "Connect or enable an audio input device in your system settings and try again.",
    };
  }

  if (name === "NotReadableError" || name === "TrackStartError") {
    return {
      kind: "capture_failed",
      title: "Microphone is busy",
      message:
        "Another application may have exclusive control of your microphone. Close conflicting audio tools and retry.",
    };
  }

  return {
    kind: "capture_failed",
    title: "Microphone capture failed",
    message:
      err instanceof Error && err.message
        ? err.message
        : "Unable to initialize microphone audio.",
  };
}

/**
 * Manages browser audio capture (mic-only or mixed tab + mic via Web Audio API)
 * and in-memory MediaRecorder capture without uploading or persisting raw audio.
 */
export function useAudioCapture({
  sourceMode,
}: UseAudioCaptureOptions): UseAudioCaptureResult {
  const [status, setStatus] = useState<CaptureStatus>("idle");
  const [error, setError] = useState<CaptureErrorState | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const [micAnalyser, setMicAnalyser] = useState<AnalyserNode | null>(null);
  const [tabAnalyser, setTabAnalyser] = useState<AnalyserNode | null>(null);
  const [audioContextState, setAudioContextState] = useState<AudioContext | null>(null);
  const [audioSourceNode, setAudioSourceNode] = useState<AudioNode | null>(null);
  const [mimeType, setMimeType] = useState<string | null>(null);

  const micStreamRef = useRef<MediaStream | null>(null);
  const displayStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const micGainRef = useRef<GainNode | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const isCleaningUpRef = useRef(false);

  const releaseAllResources = useCallback(async () => {
    if (isCleaningUpRef.current) return;
    isCleaningUpRef.current = true;

    try {
      const recorder = mediaRecorderRef.current;
      mediaRecorderRef.current = null;

      if (recorder && recorder.state !== "inactive") {
        await new Promise<void>((resolve) => {
          const timeout = setTimeout(resolve, 400);
          const finish = () => {
            clearTimeout(timeout);
            resolve();
          };
          recorder.addEventListener("stop", finish, { once: true });
          try {
            recorder.stop();
          } catch {
            finish();
          }
        });
      }

      // Discard all recorded in-memory audio chunks when capture ends.
      chunksRef.current = [];

      stopStreamTracks(micStreamRef.current);
      micStreamRef.current = null;

      stopStreamTracks(displayStreamRef.current);
      displayStreamRef.current = null;

      micGainRef.current = null;

      const ctx = audioContextRef.current;
      audioContextRef.current = null;
      setAnalyser(null);
      setMicAnalyser(null);
      setTabAnalyser(null);
      setAudioSourceNode(null);
      setAudioContextState(null);

      if (ctx && ctx.state !== "closed") {
        try {
          await ctx.close();
        } catch {
          // Ignore close errors if context is already closing/closed.
        }
      }
    } finally {
      isCleaningUpRef.current = false;
    }
  }, []);

  const stopCapture = useCallback(async () => {
    await releaseAllResources();
    setStatus((prev) => (prev === "recording" || prev === "requesting" ? "stopped" : prev));
  }, [releaseAllResources]);

  // Increment elapsed timer only while actively recording.
  useEffect(() => {
    if (status !== "recording") return;

    const timer = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);

    return () => clearInterval(timer);
  }, [status]);

  // Clean up tracks, MediaRecorder, and AudioContext on unmount or Activity hide.
  useEffect(() => {
    return () => {
      void releaseAllResources();
    };
  }, [releaseAllResources]);

  const toggleMicMute = useCallback(() => {
    setIsMicMuted((prev) => {
      const nextMuted = !prev;
      const micStream = micStreamRef.current;
      if (micStream) {
        for (const track of micStream.getAudioTracks()) {
          track.enabled = !nextMuted;
        }
      }
      if (micGainRef.current && audioContextRef.current) {
        micGainRef.current.gain.setValueAtTime(
          nextMuted ? 0 : 1,
          audioContextRef.current.currentTime
        );
      }
      return nextMuted;
    });
  }, []);

  const clearError = useCallback(() => {
    setError(null);
    setStatus("idle");
  }, []);

  const startCapture = useCallback(async () => {
    if (status === "requesting" || status === "recording") return;

    await releaseAllResources();
    setError(null);
    setStatus("requesting");
    setElapsedSec(0);
    setIsMicMuted(false);
    setMimeType(null);

    const hasMediaDevices =
      typeof navigator !== "undefined" &&
      Boolean(navigator.mediaDevices) &&
      typeof navigator.mediaDevices.getUserMedia === "function";

    const hasDisplaySupport =
      sourceMode === "mic_only" ||
      (hasMediaDevices &&
        typeof navigator.mediaDevices.getDisplayMedia === "function");

    const AudioCtxCtor =
      typeof window !== "undefined"
        ? window.AudioContext ||
          (
            window as unknown as {
              webkitAudioContext?: typeof AudioContext;
            }
          ).webkitAudioContext
        : undefined;

    if (
      !hasMediaDevices ||
      !hasDisplaySupport ||
      !AudioCtxCtor ||
      typeof MediaRecorder === "undefined"
    ) {
      setError({
        kind: "browser_unsupported",
        title: "Browser capture unsupported",
        message:
          "Use a desktop Chromium browser (Chrome or Edge) over HTTPS or localhost with MediaRecorder, Web Audio, and tab/mic capture support.",
      });
      setStatus("error");
      return;
    }

    let displayStream: MediaStream | null = null;
    let micStream: MediaStream | null = null;

    try {
      if (sourceMode === "tab_and_mic") {
        try {
          displayStream = await navigator.mediaDevices.getDisplayMedia({
            video: true,
            audio: true,
          });
        } catch (displayErr) {
          setError(classifyMediaError(displayErr, "display"));
          setStatus("error");
          return;
        }

        if (displayStream.getAudioTracks().length === 0) {
          stopStreamTracks(displayStream);
          setError({
            kind: "tab_audio_missing",
            title: "Tab audio was not shared",
            message:
              "Tab audio was not shared. Stop and start again, then enable Share tab audio.",
          });
          setStatus("error");
          return;
        }

        displayStreamRef.current = displayStream;
      }

      try {
        micStream = await navigator.mediaDevices.getUserMedia({
          audio: getAudioConstraints(),
        });
      } catch (micErr) {
        stopStreamTracks(displayStream);
        displayStreamRef.current = null;
        setError(classifyMediaError(micErr, "mic"));
        setStatus("error");
        return;
      }

      micStreamRef.current = micStream;

      // Build Web Audio mixer graph: mic (+ tab audio) -> mixBus -> destination + Analysers.
      let audioContext: AudioContext;
      let destination: MediaStreamAudioDestinationNode;
      let analyserNode: AnalyserNode;
      let micAnalyserNode: AnalyserNode;
      let tabAnalyserNode: AnalyserNode | null = null;
      let mixNode: GainNode;

      try {
        audioContext = new AudioCtxCtor();
        if (audioContext.state === "suspended") {
          await audioContext.resume();
        }
        destination = audioContext.createMediaStreamDestination();
        analyserNode = audioContext.createAnalyser();
        analyserNode.fftSize = 128;
        analyserNode.smoothingTimeConstant = 0.78;

        micAnalyserNode = audioContext.createAnalyser();
        micAnalyserNode.fftSize = 128;
        micAnalyserNode.smoothingTimeConstant = 0.72;

        mixNode = audioContext.createGain();
        mixNode.gain.value = 1;
        mixNode.connect(destination);
        mixNode.connect(analyserNode);

        const micSource = audioContext.createMediaStreamSource(micStream);
        const micGain = audioContext.createGain();
        micGain.gain.value = 1;
        micSource.connect(micGain);
        micGain.connect(mixNode);
        micGain.connect(micAnalyserNode);
        micGainRef.current = micGain;

        if (displayStream) {
          const tabAudioOnly = new MediaStream(displayStream.getAudioTracks());
          const tabSource = audioContext.createMediaStreamSource(tabAudioOnly);
          const tabGain = audioContext.createGain();
          tabGain.gain.value = 1;
          tabAnalyserNode = audioContext.createAnalyser();
          tabAnalyserNode.fftSize = 128;
          tabAnalyserNode.smoothingTimeConstant = 0.72;
          tabSource.connect(tabGain);
          tabGain.connect(mixNode);
          tabGain.connect(tabAnalyserNode);
        }

        audioContextRef.current = audioContext;
        setAnalyser(analyserNode);
        setMicAnalyser(micAnalyserNode);
        setTabAnalyser(tabAnalyserNode);
        setAudioSourceNode(mixNode);
        setAudioContextState(audioContext);
      } catch {
        stopStreamTracks(micStream);
        stopStreamTracks(displayStream);
        micStreamRef.current = null;
        displayStreamRef.current = null;
        setError({
          kind: "audio_context_failed",
          title: "Audio mixer initialization failed",
          message:
            "The browser could not initialize the Web Audio pipeline. Close conflicting audio tabs and try starting capture again.",
        });
        setStatus("error");
        return;
      }

      // Initialize MediaRecorder over the combined Web Audio destination stream.
      try {
        const chosenMime = pickSupportedRecorderMimeType();
        const recorder = chosenMime
          ? new MediaRecorder(destination.stream, { mimeType: chosenMime })
          : new MediaRecorder(destination.stream);

        chunksRef.current = [];
        recorder.ondataavailable = (event) => {
          if (event.data && event.data.size > 0) {
            chunksRef.current.push(event.data);
          }
        };
        recorder.onstop = () => {
          chunksRef.current = [];
        };

        recorder.start(1000);
        mediaRecorderRef.current = recorder;
        setMimeType(recorder.mimeType || chosenMime || "audio/webm");
      } catch (recErr) {
        await releaseAllResources();
        setError({
          kind: "capture_failed",
          title: "Recorder could not start",
          message:
            recErr instanceof Error && recErr.message
              ? recErr.message
              : "MediaRecorder failed to start on the mixed audio stream.",
        });
        setStatus("error");
        return;
      }

      // If the user stops sharing the browser tab from Chrome/Edge's native bar, clean up gracefully.
      if (displayStream) {
        for (const track of displayStream.getTracks()) {
          track.addEventListener(
            "ended",
            () => {
              if (mediaRecorderRef.current?.state === "recording") {
                void releaseAllResources().then(() => {
                  setStatus("error");
                  setError({
                    kind: "tab_audio_missing",
                    title: "Tab sharing ended",
                    message:
                      "Browser tab sharing stopped. Click Start Audio Capture to share the meeting tab again.",
                  });
                });
              }
            },
            { once: true }
          );
        }
      }

      setStatus("recording");
    } catch (unexpectedErr) {
      await releaseAllResources();
      setError({
        kind: "capture_failed",
        title: "Audio capture failed",
        message:
          unexpectedErr instanceof Error && unexpectedErr.message
            ? unexpectedErr.message
            : "An unexpected error prevented audio capture from starting.",
      });
      setStatus("error");
    }
  }, [releaseAllResources, sourceMode, status]);

  return {
    status,
    error,
    elapsedSec,
    isMicMuted,
    analyser,
    micAnalyser,
    tabAnalyser,
    audioContext: audioContextState,
    audioSourceNode,
    mimeType,
    startCapture,
    stopCapture,
    toggleMicMute,
    clearError,
  };
}
