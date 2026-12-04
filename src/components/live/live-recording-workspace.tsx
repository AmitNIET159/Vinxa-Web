"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  Bookmark,
  CheckCircle2,
  HelpCircle,
  Info,
  ListChecks,
  Loader2,
  Mic,
  MicOff,
  MonitorSpeaker,
  Plus,
  Radio,
  RotateCcw,
  ShieldCheck,
  Square,
} from "lucide-react";
import { AudioWaveform } from "@/components/live/audio-waveform";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAudioCapture } from "@/hooks/use-audio-capture";
import {
  formatDurationClock,
  formatShortTimestamp,
  formatSourceModeLabel,
} from "@/lib/format";
import {
  MOCK_INTERIM_SNIPPETS,
  MOCK_TRANSCRIPT_SCRIPT,
} from "@/lib/mock-transcript";
import { cn } from "@/lib/utils";
import type {
  AudioSourceMode,
  MeetingHighlight,
  MockMeeting,
  SignalKind,
} from "@/types/meeting";

interface TimelineEntry {
  id: string;
  speaker: "Speaker 1" | "Speaker 2";
  text: string;
  timestampSec: number;
  isHighlighted: boolean;
  signal?: {
    type: SignalKind;
    summary: string;
  };
}

interface LiveRecordingWorkspaceProps {
  meeting: MockMeeting;
}

const SIGNAL_STYLES: Record<
  SignalKind,
  { label: string; borderClass: string; badgeClass: string }
> = {
  decision: {
    label: "Decision",
    borderClass: "border-l-aqua",
    badgeClass: "bg-aqua/15 text-ink border-aqua/40",
  },
  action_item: {
    label: "Action Item",
    borderClass: "border-l-lime",
    badgeClass: "bg-lime text-ink border-ink/15",
  },
  question: {
    label: "Question",
    borderClass: "border-l-ink",
    badgeClass: "bg-ivory text-ink border-border",
  },
};

export function LiveRecordingWorkspace({
  meeting,
}: LiveRecordingWorkspaceProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const customTitle = searchParams.get("title")?.trim();
  const querySource = searchParams.get("source");
  const activeSourceMode: AudioSourceMode =
    querySource === "mic_only" || querySource === "tab_and_mic"
      ? querySource
      : meeting.sourceMode;
  const activeTitle =
    customTitle && customTitle.length > 0 ? customTitle : meeting.title;

  const {
    status: captureStatus,
    error: captureError,
    elapsedSec,
    isMicMuted,
    analyser,
    mimeType,
    startCapture,
    stopCapture,
    toggleMicMute,
    clearError,
  } = useAudioCapture({ sourceMode: activeSourceMode });

  const isRecording = captureStatus === "recording";
  const isRequesting = captureStatus === "requesting";

  const [entries, setEntries] = useState<TimelineEntry[]>(() =>
    MOCK_TRANSCRIPT_SCRIPT.slice(0, 2).map((line, index) => ({
      id: `${line.id}-init`,
      speaker: line.speaker,
      text: line.text,
      timestampSec: index === 0 ? 2 : 6,
      isHighlighted: false,
      signal: line.signal,
    }))
  );
  const [highlights, setHighlights] = useState<MeetingHighlight[]>([]);
  const [interimIndex, setInterimIndex] = useState(0);
  const [isAutoScroll, setIsAutoScroll] = useState(true);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [pulseLineId, setPulseLineId] = useState<string | null>(null);
  const [isEnding, setIsEnding] = useState(false);

  const scriptCursorRef = useRef(2);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const appendNextMockLine = useCallback((currentSec: number) => {
    const cursor = scriptCursorRef.current;
    const template =
      MOCK_TRANSCRIPT_SCRIPT[cursor % MOCK_TRANSCRIPT_SCRIPT.length];
    const cycle = Math.floor(cursor / MOCK_TRANSCRIPT_SCRIPT.length);

    scriptCursorRef.current = cursor + 1;

    const newEntry: TimelineEntry = {
      id: `${template.id}-${cursor}`,
      speaker: template.speaker,
      text:
        cycle === 0
          ? template.text
          : `${template.text} (Follow-up ${cycle + 1})`,
      timestampSec: Math.max(currentSec, 8),
      isHighlighted: false,
      signal: template.signal,
    };

    setEntries((prev) => [...prev, newEntry]);
    setInterimIndex((prev) => (prev + 1) % MOCK_INTERIM_SNIPPETS.length);
  }, []);

  useEffect(() => {
    if (!isRecording) return;

    const streamInterval = setInterval(() => {
      appendNextMockLine(elapsedSec);
    }, 4000);

    return () => clearInterval(streamInterval);
  }, [isRecording, elapsedSec, appendNextMockLine]);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || !isAutoScroll) return;

    el.scrollTo({
      top: el.scrollHeight,
      behavior: "smooth",
    });
  }, [entries.length, isAutoScroll]);

  const handleTimelineScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom =
      el.scrollHeight - el.scrollTop - el.clientHeight;
    setIsAutoScroll(distanceFromBottom < 80);
  };

  const scrollToLine = (lineId: string) => {
    const target = rowRefs.current[lineId];
    if (!target) return;
    setIsAutoScroll(false);
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    setPulseLineId(lineId);
    setTimeout(() => {
      setPulseLineId((curr) => (curr === lineId ? null : curr));
    }, 900);
  };

  const handleHighlightMoment = useCallback(
    (specificLineId?: string) => {
      const targetEntry = specificLineId
        ? entries.find((item) => item.id === specificLineId)
        : entries[entries.length - 1];

      if (!targetEntry) return;

      const highlightRecord: MeetingHighlight = {
        id: `hl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestampSec: elapsedSec,
        speaker: targetEntry.speaker,
        text: targetEntry.text,
      };

      setEntries((prev) =>
        prev.map((item) =>
          item.id === targetEntry.id ? { ...item, isHighlighted: true } : item
        )
      );
      setPulseLineId(targetEntry.id);
      setHighlights((prev) => [highlightRecord, ...prev]);
      setSaveNotice(`Bookmarked @ ${formatShortTimestamp(elapsedSec)}`);

      setTimeout(() => {
        setPulseLineId((curr) => (curr === targetEntry.id ? null : curr));
        setSaveNotice((curr) =>
          curr?.startsWith("Bookmarked") ? null : curr
        );
      }, 1800);
    },
    [elapsedSec, entries]
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "h") return;
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      event.preventDefault();
      handleHighlightMoment();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleHighlightMoment]);

  const handleEndAndSummarize = async () => {
    if (isEnding) return;
    setIsEnding(true);
    await stopCapture();
    router.push(`/meetings/${meeting.id}`);
  };

  const mockSignals = useMemo(() => {
    return entries
      .filter((entry) => Boolean(entry.signal))
      .map((entry) => ({
        lineId: entry.id,
        timestampSec: entry.timestampSec,
        speaker: entry.speaker,
        kind: entry.signal!.type,
        summary: entry.signal!.summary,
      }))
      .reverse();
  }, [entries]);

  const interimSnippet = MOCK_INTERIM_SNIPPETS[interimIndex];

  return (
    <div className="flex min-h-screen flex-col bg-ivory text-ink">
      {/* Broadcast Top Control Bar */}
      <header className="sticky top-0 z-30 border-b border-border bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-3.5">
          {/* Left: Return, REC Badge (only when recording), Elapsed Timer, Consent Pill */}
          <div className="flex flex-wrap items-center gap-3.5">
            <Link
              href="/"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-ivory px-3 text-xs font-medium text-ink transition-colors hover:bg-secondary"
            >
              <ArrowLeft className="size-3.5" />
              <span>Dashboard</span>
            </Link>

            <div className="flex items-center gap-2.5">
              {isRecording ? (
                <div className="inline-flex items-center gap-2 rounded-full bg-coral px-3 py-1 text-xs font-semibold tracking-wider text-white uppercase">
                  <span className="animate-rec-dot h-2 w-2 rounded-full bg-white" />
                  <span>REC</span>
                </div>
              ) : (
                <div className="inline-flex items-center gap-2 rounded-full border border-border bg-ivory px-3 py-1 text-xs font-semibold tracking-wider text-ink-muted uppercase">
                  <span className="h-2 w-2 rounded-full bg-ink-muted" />
                  <span>
                    {isRequesting
                      ? "CONNECTING"
                      : captureStatus === "stopped"
                        ? "STOPPED"
                        : "STANDBY"}
                  </span>
                </div>
              )}

              <div
                aria-live="off"
                className="rounded-xl border border-border bg-ivory px-3 py-1 font-mono text-base font-semibold tracking-tight text-ink tabular-nums"
              >
                {formatDurationClock(elapsedSec)}
              </div>
            </div>

            <div className="hidden flex-col border-l border-border pl-3.5 xl:flex">
              <span className="max-w-[260px] truncate text-sm font-semibold text-ink">
                {activeTitle}
              </span>
              <span className="inline-flex items-center gap-1.5 text-[11px] text-ink-muted">
                <ShieldCheck className="size-3 text-aqua" />
                <span>
                  Consent Verified · {formatSourceModeLabel(activeSourceMode)}
                </span>
              </span>
            </div>
          </div>

          {/* Center: Real Web Audio Analyser Waveform */}
          <AudioWaveform
            analyser={analyser}
            status={captureStatus}
            isMicMuted={isMicMuted}
            className="order-3 w-full justify-between lg:order-2 lg:w-auto"
          />

          {/* Right: Start Capture / Mute / Stop / Highlight / End & Summarize */}
          <div className="order-2 flex flex-wrap items-center gap-2.5 lg:order-3">
            {!isRecording ? (
              <Button
                type="button"
                disabled={isRequesting || isEnding}
                onClick={() => void startCapture()}
                className="h-10 rounded-xl border border-aqua/50 bg-aqua px-4 text-xs font-semibold text-ink hover:bg-aqua/90 disabled:opacity-55"
              >
                {isRequesting ? (
                  <>
                    <Loader2 className="size-3.5 animate-spin" />
                    <span>Starting Capture...</span>
                  </>
                ) : (
                  <>
                    <Radio className="size-3.5" />
                    <span>Start Audio Capture</span>
                  </>
                )}
              </Button>
            ) : (
              <>
                <Button
                  type="button"
                  variant="outline"
                  onClick={toggleMicMute}
                  aria-pressed={isMicMuted}
                  className={cn(
                    "h-10 rounded-xl border px-3.5 text-xs font-semibold",
                    isMicMuted
                      ? "border-ink bg-ink text-ivory hover:bg-ink/90"
                      : "border-border bg-white text-ink hover:bg-ivory"
                  )}
                >
                  {isMicMuted ? (
                    <>
                      <MicOff className="size-3.5" />
                      <span>Mic Muted</span>
                    </>
                  ) : (
                    <>
                      <Mic className="size-3.5" />
                      <span>Mute Mic</span>
                    </>
                  )}
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  disabled={isEnding}
                  onClick={() => void stopCapture()}
                  className="h-10 rounded-xl border-border bg-white px-3.5 text-xs font-semibold text-ink hover:bg-ivory"
                >
                  <Square className="size-3" />
                  <span>Stop</span>
                </Button>
              </>
            )}

            <Button
              type="button"
              onClick={() => handleHighlightMoment()}
              className="h-10 rounded-xl border border-ink/20 bg-lime px-4 text-xs font-semibold text-ink hover:bg-lime/85"
            >
              <Bookmark className="size-3.5" />
              <span>Highlight Moment</span>
              <kbd className="hidden rounded border border-ink/20 bg-white/70 px-1.5 py-0.5 font-mono text-[10px] font-medium text-ink sm:inline-block">
                H
              </kbd>
            </Button>

            <Button
              type="button"
              disabled={isEnding}
              onClick={() => void handleEndAndSummarize()}
              className="h-10 rounded-xl bg-ink px-4 text-xs font-semibold text-ivory hover:bg-ink/90 disabled:opacity-55"
            >
              {isEnding ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  <span>Ending...</span>
                </>
              ) : (
                <>
                  <Square className="size-3 fill-current" />
                  <span>End & Summarize</span>
                </>
              )}
            </Button>
          </div>
        </div>
      </header>

      {/* Pre-capture Prompt / Error Alert Strip */}
      <div className="mx-auto w-full max-w-7xl space-y-3 px-5 pt-5">
        {captureError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-4 rounded-[16px] border border-ink/25 bg-white px-5 py-4 shadow-[0_1px_3px_rgba(16,42,44,0.06)]"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-ink" />
              <div className="space-y-0.5">
                <div className="text-sm font-semibold text-ink">
                  {captureError.title}
                </div>
                <p className="text-xs leading-relaxed text-ink-muted">
                  {captureError.message}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={clearError}
                className="h-9 rounded-xl border-border bg-white px-3 text-xs font-semibold text-ink hover:bg-ivory"
              >
                Dismiss
              </Button>
              <Button
                type="button"
                onClick={() => void startCapture()}
                className="h-9 rounded-xl bg-ink px-4 text-xs font-semibold text-ivory hover:bg-ink/90"
              >
                <RotateCcw className="size-3.5" />
                <span>Start Audio Capture</span>
              </Button>
            </div>
          </div>
        )}

        {!isRecording && !captureError && (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-[16px] border border-border bg-white px-5 py-4 shadow-[0_1px_2px_rgba(16,42,44,0.04)]">
            <div className="flex items-start gap-3">
              <Info className="mt-0.5 size-4 shrink-0 text-aqua" />
              <div className="space-y-0.5">
                <div className="text-sm font-semibold text-ink">
                  {captureStatus === "stopped"
                    ? "Audio capture stopped — ready to restart or summarize"
                    : "Ready to capture audio in this browser"}
                </div>
                <p className="text-xs leading-relaxed text-ink-muted">
                  {activeSourceMode === "tab_and_mic" ? (
                    <>
                      Click{" "}
                      <span className="font-semibold text-ink">
                        Start Audio Capture
                      </span>
                      , select your meeting browser tab, and enable{" "}
                      <span className="font-semibold text-ink">
                        &ldquo;Share tab audio&rdquo;
                      </span>{" "}
                      along with microphone permission. Audio stays in memory
                      only and is discarded when recording stops.
                    </>
                  ) : (
                    <>
                      Click{" "}
                      <span className="font-semibold text-ink">
                        Start Audio Capture
                      </span>{" "}
                      and allow microphone access to begin local Web Audio
                      monitoring. Audio stays in memory only.
                    </>
                  )}
                </p>
              </div>
            </div>

            <Button
              type="button"
              disabled={isRequesting || isEnding}
              onClick={() => void startCapture()}
              className="h-10 rounded-xl bg-ink px-4 text-xs font-semibold text-ivory hover:bg-ink/90"
            >
              {isRequesting ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  <span>Requesting Permissions...</span>
                </>
              ) : (
                <>
                  <Radio className="size-3.5 text-lime" />
                  <span>Start Audio Capture</span>
                </>
              )}
            </Button>
          </div>
        )}
      </div>

      {/* Session Context Strip */}
      <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-3 px-5 pt-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
            {activeTitle}
          </h1>
          <Badge className="rounded-full border border-border bg-white px-2.5 py-0.5 text-xs font-medium text-ink">
            {activeSourceMode === "tab_and_mic" ? (
              <MonitorSpeaker className="mr-1 size-3 text-aqua" />
            ) : (
              <Mic className="mr-1 size-3 text-ink" />
            )}
            {formatSourceModeLabel(activeSourceMode)}
          </Badge>
          {isRecording && mimeType ? (
            <Badge className="rounded-full border border-aqua/40 bg-aqua/15 px-2.5 py-0.5 font-mono text-[11px] font-medium text-ink">
              In-Memory · {mimeType.split(";")[0]}
            </Badge>
          ) : (
            <Badge className="rounded-full border border-border bg-white px-2.5 py-0.5 text-xs font-medium text-ink-muted">
              Mock Transcript UI
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-2">
          {saveNotice && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-ink/15 bg-lime px-3 py-1 text-xs font-semibold text-ink">
              <Bookmark className="size-3" />
              {saveNotice}
            </span>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={() => appendNextMockLine(elapsedSec)}
            className="h-8 rounded-lg border-border bg-white px-3 text-xs font-medium text-ink hover:bg-secondary"
          >
            <Plus className="size-3.5" />
            <span>Add Mock Turn</span>
          </Button>
        </div>
      </div>

      {/* Main Split Workspace */}
      <main className="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 gap-6 px-5 py-5 lg:grid-cols-12">
        {/* Left/Center Column (~65%): Vertical Moving Conversation Timeline */}
        <section className="flex flex-col lg:col-span-8">
          <Card className="relative flex h-[calc(100vh-280px)] min-h-[460px] flex-col overflow-hidden rounded-[16px] border border-border bg-white py-0 shadow-[0_1px_3px_rgba(16,42,44,0.05)]">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border bg-white px-6 py-4">
              <div className="flex items-center gap-2.5">
                <CardTitle className="text-base font-semibold text-ink">
                  Live Conversation Timeline
                </CardTitle>
                <span className="rounded-full border border-border bg-ivory px-2.5 py-0.5 font-mono text-[11px] text-ink-muted">
                  {entries.length} turns
                </span>
              </div>

              <div className="flex items-center gap-3 text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                  <span className="h-2 w-2 rounded-full bg-ink" />
                  Speaker 1
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                  <span className="h-2 w-2 rounded-full bg-aqua" />
                  Speaker 2
                </span>
              </div>
            </CardHeader>

            <div
              ref={scrollContainerRef}
              onScroll={handleTimelineScroll}
              className="relative flex-1 overflow-y-auto px-6 py-6"
            >
              <div className="relative pl-6 before:absolute before:top-2 before:bottom-2 before:left-[9px] before:w-px before:bg-border">
                <div className="space-y-5">
                  {entries.map((entry) => {
                    const isSpeakerTwo = entry.speaker === "Speaker 2";
                    const isPulsing = pulseLineId === entry.id;

                    return (
                      <div
                        key={entry.id}
                        ref={(el) => {
                          rowRefs.current[entry.id] = el;
                        }}
                        className={cn(
                          "animate-transcript-in group relative rounded-[14px] border bg-white p-4 transition-colors",
                          entry.isHighlighted
                            ? "border-ink/30 bg-lime/20"
                            : "border-border hover:border-ink/25",
                          isPulsing && "animate-highlight-ring"
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            "absolute top-5 -left-[22px] h-3 w-3 rounded-full border-2 border-white",
                            entry.isHighlighted
                              ? "bg-lime ring-2 ring-ink/30"
                              : isSpeakerTwo
                                ? "bg-aqua"
                                : "bg-ink"
                          )}
                        />

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <span
                              className={cn(
                                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold text-ink",
                                isSpeakerTwo
                                  ? "border-aqua/45 bg-aqua/12"
                                  : "border-ink/15 bg-ivory"
                              )}
                            >
                              <span
                                className={cn(
                                  "h-1.5 w-1.5 rounded-full",
                                  isSpeakerTwo ? "bg-aqua" : "bg-ink"
                                )}
                              />
                              {entry.speaker}
                            </span>

                            <span className="font-mono text-xs font-medium text-ink-muted tabular-nums">
                              {formatShortTimestamp(entry.timestampSec)}
                            </span>

                            {entry.isHighlighted && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-ink/20 bg-lime px-2 py-0.5 text-[11px] font-semibold text-ink">
                                <Bookmark className="size-3" />
                                Highlighted
                              </span>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => handleHighlightMoment(entry.id)}
                            title="Bookmark this moment"
                            className="inline-flex items-center gap-1 rounded-lg border border-transparent px-2 py-1 text-[11px] font-medium text-ink-muted opacity-0 transition-opacity group-hover:opacity-100 hover:border-border hover:bg-ivory hover:text-ink focus-visible:opacity-100"
                          >
                            <Bookmark className="size-3" />
                            <span>Bookmark</span>
                          </button>
                        </div>

                        <p className="mt-2.5 text-[15px] leading-relaxed text-ink">
                          {entry.text}
                        </p>
                      </div>
                    );
                  })}

                  {isRecording && (
                    <div className="relative rounded-[14px] border border-dashed border-aqua/60 bg-ivory/70 p-4">
                      <span
                        aria-hidden="true"
                        className="animate-rec-dot absolute top-5 -left-[22px] h-3 w-3 rounded-full border-2 border-white bg-aqua"
                      />
                      <div className="flex items-center gap-2.5">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-white px-2.5 py-0.5 text-xs font-medium text-ink-muted">
                          {interimSnippet.speaker}
                        </span>
                        <span className="font-mono text-[11px] text-ink-muted uppercase">
                          Capturing audio (mock transcript)...
                        </span>
                      </div>
                      <p className="mt-2 text-sm text-ink-muted">
                        {interimSnippet.text}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {!isAutoScroll && (
              <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center">
                <Button
                  type="button"
                  onClick={() => setIsAutoScroll(true)}
                  className="pointer-events-auto h-9 rounded-full border border-ink/15 bg-ink px-4 text-xs font-semibold text-ivory shadow-md hover:bg-ink/90"
                >
                  <ArrowDown className="size-3.5" />
                  <span>Jump to live</span>
                </Button>
              </div>
            )}
          </Card>
        </section>

        {/* Right Column (~35%): Bookmarked Highlights + Signals */}
        <aside className="flex flex-col gap-5 lg:col-span-4">
          <Card className="rounded-[16px] border border-border bg-white py-0 shadow-[0_1px_3px_rgba(16,42,44,0.05)]">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border px-5 py-4">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-lime text-ink">
                  <Bookmark className="size-3.5" />
                </span>
                <CardTitle className="text-sm font-semibold text-ink">
                  Highlighted Moments
                </CardTitle>
              </div>
              <span className="font-mono text-xs font-semibold text-ink-muted">
                {highlights.length}
              </span>
            </CardHeader>

            <CardContent className="max-h-[240px] space-y-2.5 overflow-y-auto p-4">
              {highlights.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-ivory px-4 py-5 text-center">
                  <p className="text-xs leading-relaxed text-ink-muted">
                    Click{" "}
                    <span className="font-semibold text-ink">
                      Highlight Moment
                    </span>{" "}
                    or press <kbd className="font-mono font-semibold">H</kbd>{" "}
                    to bookmark a key takeaway on the timeline.
                  </p>
                </div>
              ) : (
                highlights.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-ink/15 bg-lime/25 px-3.5 py-2.5"
                  >
                    <div className="flex items-center justify-between text-[11px] font-medium text-ink-muted">
                      <span className="font-semibold text-ink">
                        {item.speaker}
                      </span>
                      <span className="font-mono">
                        @ {formatShortTimestamp(item.timestampSec)}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-ink">
                      {item.text}
                    </p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card className="flex-1 rounded-[16px] border border-border bg-white py-0 shadow-[0_1px_3px_rgba(16,42,44,0.05)]">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border px-5 py-4">
              <div>
                <CardTitle className="text-sm font-semibold text-ink">
                  Live Signals
                </CardTitle>
                <p className="mt-0.5 text-[11px] text-ink-muted">
                  Decisions, action items, and questions from mock transcript
                </p>
              </div>
              <span className="rounded-full border border-border bg-ivory px-2 py-0.5 font-mono text-[11px] text-ink-muted">
                {mockSignals.length}
              </span>
            </CardHeader>

            <CardContent className="max-h-[340px] space-y-3 overflow-y-auto p-4">
              {mockSignals.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-ivory px-4 py-5 text-center text-xs text-ink-muted">
                  Signals will appear as decisions, action items, or questions
                  emerge in the stream.
                </div>
              ) : (
                mockSignals.map((signal) => {
                  const style = SIGNAL_STYLES[signal.kind];
                  return (
                    <button
                      key={`${signal.lineId}-${signal.kind}`}
                      type="button"
                      onClick={() => scrollToLine(signal.lineId)}
                      className={cn(
                        "w-full rounded-xl border border-border border-l-4 bg-white p-3 text-left transition-colors hover:bg-ivory",
                        style.borderClass
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                            style.badgeClass
                          )}
                        >
                          {signal.kind === "decision" && (
                            <CheckCircle2 className="size-3" />
                          )}
                          {signal.kind === "action_item" && (
                            <ListChecks className="size-3" />
                          )}
                          {signal.kind === "question" && (
                            <HelpCircle className="size-3" />
                          )}
                          {style.label}
                        </span>
                        <span className="font-mono text-[11px] text-ink-muted">
                          @ {formatShortTimestamp(signal.timestampSec)}
                        </span>
                      </div>
                      <p className="mt-2 text-xs leading-relaxed font-medium text-ink">
                        {signal.summary}
                      </p>
                    </button>
                  );
                })
              )}
            </CardContent>
          </Card>
        </aside>
      </main>
    </div>
  );
}
