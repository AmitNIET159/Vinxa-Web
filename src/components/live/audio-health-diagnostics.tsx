"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, Mic, MonitorSpeaker } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { AudioSourceMode } from "@/types/meeting";

interface AudioHealthDiagnosticsProps {
  sourceMode: AudioSourceMode;
  isRecording: boolean;
  isMicMuted: boolean;
  micAnalyser: AnalyserNode | null;
  tabAnalyser: AnalyserNode | null;
}

const SIGNAL_RMS_THRESHOLD = 0.008;
const INITIAL_FLAT_GRACE_MS = 1600;

function computeRmsNormalized(analyser: AnalyserNode, buffer: Uint8Array<ArrayBuffer>): number {
  analyser.getByteTimeDomainData(buffer);
  let sumSq = 0;
  for (let i = 0; i < buffer.length; i++) {
    const normalized = (buffer[i] - 128) / 128;
    sumSq += normalized * normalized;
  }
  const rms = Math.sqrt(sumSq / buffer.length);
  return Math.min(1, rms * 3.5);
}

export function AudioHealthDiagnostics({
  sourceMode,
  isRecording,
  isMicMuted,
  micAnalyser,
  tabAnalyser,
}: AudioHealthDiagnosticsProps) {
  const [micLevel, setMicLevel] = useState(0);
  const [tabLevel, setTabLevel] = useState(0);
  const [tabSignalDetected, setTabSignalDetected] = useState(false);
  const [tabSignalChecked, setTabSignalChecked] = useState(false);

  useEffect(() => {
    if (!isRecording || (!micAnalyser && !tabAnalyser)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMicLevel(0);
      setTabLevel(0);
      setTabSignalDetected(false);
      setTabSignalChecked(false);
      return;
    }

    const startedAt = Date.now();
    let consecutiveTabHits = 0;
    let rafId = 0;

    const micBuf = micAnalyser
      ? new Uint8Array(new ArrayBuffer(micAnalyser.fftSize))
      : null;
    const tabBuf = tabAnalyser
      ? new Uint8Array(new ArrayBuffer(tabAnalyser.fftSize))
      : null;

    let lastUiUpdate = 0;

    const tick = () => {
      const now = performance.now();
      if (now - lastUiUpdate >= 80) {
        lastUiUpdate = now;

        if (micAnalyser && micBuf) {
          const nextMic = isMicMuted ? 0 : computeRmsNormalized(micAnalyser, micBuf);
          setMicLevel(Math.round(nextMic * 100));
        }

        if (tabAnalyser && tabBuf) {
          const rawRms = computeRmsNormalized(tabAnalyser, tabBuf);
          setTabLevel(Math.round(rawRms * 100));

          if (rawRms / 3.5 >= SIGNAL_RMS_THRESHOLD) {
            consecutiveTabHits += 1;
            if (consecutiveTabHits >= 2) {
              setTabSignalDetected(true);
            }
          } else {
            consecutiveTabHits = 0;
          }

        }

        if (
          sourceMode === "tab_and_mic" &&
          Date.now() - startedAt >= INITIAL_FLAT_GRACE_MS
        ) {
          setTabSignalChecked(true);
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isMicMuted, isRecording, micAnalyser, sourceMode, tabAnalyser]);

  return (
    <Card className="rounded-[16px] border border-border bg-white py-0 shadow-[0_1px_3px_rgba(16,42,44,0.05)]">
      <CardHeader className="border-b border-border px-5 py-3.5">
        <CardTitle className="text-sm font-semibold text-ink">
          Audio Input Health
        </CardTitle>
      </CardHeader>

      <CardContent className="space-y-3.5 p-4 text-xs">
        {/* Microphone Meter */}
        <div className="space-y-1.5 rounded-xl border border-border bg-ivory/70 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
              <Mic className="size-3.5 text-ink" />
              Microphone
            </span>
            <span className="font-mono text-[11px] text-ink-muted tabular-nums">
              {!isRecording
                ? "Idle"
                : isMicMuted
                  ? "Muted"
                  : `${micLevel}%`}
            </span>
          </div>
          <div
            role="meter"
            aria-label="Microphone audio level"
            aria-valuenow={isRecording && !isMicMuted ? micLevel : 0}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-2 w-full overflow-hidden rounded-full bg-white ring-1 ring-border"
          >
            <div
              className={cn(
                "h-full rounded-full transition-all duration-100",
                isMicMuted ? "bg-ink-muted/30" : "bg-ink"
              )}
              style={{
                width: `${isRecording && !isMicMuted ? Math.max(micLevel > 0 ? 4 : 0, micLevel) : 0}%`,
              }}
            />
          </div>
        </div>

        {/* Shared Tab Audio Meter */}
        {sourceMode === "tab_and_mic" ? (
          <div className="space-y-2 rounded-xl border border-border bg-ivory/70 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                <MonitorSpeaker className="size-3.5 text-aqua" />
                Shared Tab Audio
              </span>
              <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                {!isRecording ? "Idle" : `${tabLevel}%`}
              </span>
            </div>
            <div
              role="meter"
              aria-label="Shared tab audio level"
              aria-valuenow={isRecording ? tabLevel : 0}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-2 w-full overflow-hidden rounded-full bg-white ring-1 ring-border"
            >
              <div
                className="h-full rounded-full bg-aqua transition-all duration-100"
                style={{
                  width: `${isRecording ? Math.max(tabLevel > 0 ? 4 : 0, tabLevel) : 0}%`,
                }}
              />
            </div>

            {isRecording && tabSignalDetected ? (
              <div className="flex items-center gap-1.5 font-medium text-ink">
                <CheckCircle2 className="size-3.5 shrink-0 text-aqua" />
                <span>Tab audio detected</span>
              </div>
            ) : isRecording && tabSignalChecked ? (
              <div
                role="status"
                className="flex items-start gap-1.5 rounded-lg border border-ink/20 bg-white px-2.5 py-2 font-medium text-ink"
              >
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-ink" />
                <span>
                  No tab audio detected — select a browser tab and enable Share
                  tab audio
                </span>
              </div>
            ) : (
              <p className="text-[11px] text-ink-muted">
                {isRecording
                  ? "Checking shared browser tab audio signal…"
                  : "Waiting to start shared browser tab capture."}
              </p>
            )}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-border bg-ivory/50 px-3 py-2.5 text-[11px] text-ink-muted">
            Microphone Only mode — shared browser tab audio is not enabled for
            this session.
          </div>
        )}

        <div className="flex items-start gap-2 rounded-xl border border-border bg-white px-3 py-2.5 text-[11px] leading-relaxed text-ink-muted">
          <Info className="mt-0.5 size-3.5 shrink-0 text-aqua" />
          <span>
            For reliable speaker labels, let each person speak for a full
            sentence and avoid talking over each other.
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
