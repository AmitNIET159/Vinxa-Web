"use client";

import { useEffect, useRef } from "react";
import type { CaptureStatus } from "@/hooks/use-audio-capture";
import { cn } from "@/lib/utils";

interface AudioWaveformProps {
  analyser: AnalyserNode | null;
  status: CaptureStatus;
  isMicMuted: boolean;
  className?: string;
}

const BAR_COUNT = 24;
const IDLE_HEIGHT_PCT = 18;

export function AudioWaveform({
  analyser,
  status,
  isMicMuted,
  className,
}: AudioWaveformProps) {
  const barRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const isRecording = status === "recording";

  useEffect(() => {
    const bars = barRefs.current;

    if (!isRecording || !analyser) {
      for (const bar of bars) {
        if (bar) {
          bar.style.height = `${IDLE_HEIGHT_PCT}%`;
        }
      }
      return;
    }

    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);
    let rafId = 0;

    const renderFrame = () => {
      analyser.getByteFrequencyData(dataArray);

      // Focus on speech frequency range (lower ~75% of bins) across 24 bars.
      const usableBins = Math.max(BAR_COUNT, Math.floor(bufferLength * 0.75));
      const step = Math.max(1, Math.floor(usableBins / BAR_COUNT));

      for (let i = 0; i < BAR_COUNT; i++) {
        const bar = bars[i];
        if (!bar) continue;

        let sum = 0;
        const startBin = (i * step) % bufferLength;
        for (let offset = 0; offset < step; offset++) {
          sum += dataArray[(startBin + offset) % bufferLength] ?? 0;
        }

        const average = sum / step / 255;
        const boosted = Math.min(1, Math.pow(average, 0.72) * 1.25);
        const heightPct = Math.max(14, Math.round(14 + boosted * 86));
        bar.style.height = `${heightPct}%`;
      }

      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      for (const bar of bars) {
        if (bar) {
          bar.style.height = `${IDLE_HEIGHT_PCT}%`;
        }
      }
    };
  }, [analyser, isRecording]);

  const statusLabel =
    status === "recording"
      ? isMicMuted
        ? "Mic Muted"
        : "Live Input"
      : status === "requesting"
        ? "Awaiting Permission"
        : status === "stopped"
          ? "Capture Ended"
          : "Standby";

  const subLabel =
    status === "recording"
      ? "Web Audio Analyser"
      : "Press Start Audio Capture";

  return (
    <div
      className={cn(
        "flex items-center gap-3 rounded-xl border border-border bg-ivory px-3.5 py-2",
        className
      )}
      aria-label={
        isRecording
          ? "Live browser audio waveform"
          : "Standby audio waveform monitor"
      }
    >
      <div className="flex h-6 items-center gap-[3px]">
        {Array.from({ length: BAR_COUNT }).map((_, index) => {
          const isAquaAccent = isRecording && index % 4 === 1;
          return (
            <span
              key={index}
              ref={(el) => {
                barRefs.current[index] = el;
              }}
              style={{ height: `${IDLE_HEIGHT_PCT}%` }}
              className={cn(
                "w-[3px] rounded-full transition-[background-color] duration-150",
                isAquaAccent
                  ? "bg-aqua"
                  : isRecording
                    ? "bg-ink/80"
                    : "bg-ink/25"
              )}
            />
          );
        })}
      </div>
      <div className="hidden flex-col border-l border-border pl-3 sm:flex">
        <span className="font-mono text-[10px] font-semibold tracking-wider text-ink uppercase">
          {statusLabel}
        </span>
        <span className="text-[11px] text-ink-muted">{subLabel}</span>
      </div>
    </div>
  );
}
