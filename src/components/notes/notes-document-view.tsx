"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Bookmark,
  CheckCircle2,
  Clock,
  ListChecks,
  Loader2,
  Mic,
  MonitorSpeaker,
  RotateCcw,
  Search,
  Trash2,
  User,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  formatDurationCompact,
  formatShortTimestamp,
  formatSourceModeLabel,
} from "@/lib/format";
import {
  formatDetectedLanguageLabel,
  formatLanguageModeLabel,
} from "@/lib/languages";
import {
  DIARIZED_SPEAKER_LABELS,
  getSpeakerBadgeTone,
  OVERLAPPING_SPEECH_NOTICE,
  resolveSpeakerDisplayName,
  SPEAKER_UNCERTAIN_DISPLAY,
  UNCERTAIN_SPEAKER_LABEL,
} from "@/lib/speakers";
import { cn } from "@/lib/utils";
import type { MockMeeting, SharedMeetingDTO } from "@/types/meeting";
import type { NotesGenerationState } from "@/components/notes/post-meeting-notes";
import { SpeakerMappingCard } from "@/components/notes/speaker-mapping-card";

type TranscriptFilter = string;

interface NotesDocumentViewProps {
  meeting: MockMeeting | SharedMeetingDTO;
  readOnly?: boolean;
  notesGeneration?: NotesGenerationState;
  onRetryFinalize?: () => void;
  onSaveSpeakerMappings?: (
    mappings: Record<string, string>
  ) => Promise<{ ok: boolean; error?: string }>;
  onUpdateTranscriptSpeaker?: (
    lineId: string,
    speaker: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onDeleteHighlight?: (
    highlightId: string
  ) => Promise<{ ok: boolean; error?: string }>;
}

export function NotesDocumentView({
  meeting,
  readOnly = false,
  notesGeneration,
  onRetryFinalize,
  onSaveSpeakerMappings,
  onUpdateTranscriptSpeaker,
  onDeleteHighlight,
}: NotesDocumentViewProps) {
  const [completedOverrides, setCompletedOverrides] = useState<
    Record<string, boolean>
  >({});
  const actionItems = useMemo(
    () =>
      meeting.actionItems.map((item) =>
        item.id in completedOverrides
          ? { ...item, completed: completedOverrides[item.id] }
          : item
      ),
    [meeting.actionItems, completedOverrides]
  );
  const [transcriptFilter, setTranscriptFilter] =
    useState<TranscriptFilter>("all");
  const [transcriptQuery, setTranscriptQuery] = useState("");
  const [focusedTranscriptId, setFocusedTranscriptId] = useState<string | null>(
    null
  );
  const [updatingLineId, setUpdatingLineId] = useState<string | null>(null);
  const [speakerEditError, setSpeakerEditError] = useState<string | null>(null);
  const [deletingHighlightId, setDeletingHighlightId] = useState<string | null>(
    null
  );
  const [highlightDeleteError, setHighlightDeleteError] = useState<
    string | null
  >(null);

  const lineRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const didAutoScrollRef = useRef(false);

  const jumpToTranscript = useCallback(
    (targetRef: {
      transcriptId?: string;
      timestampMs?: number;
      timestampSec: number;
    }) => {
      let resolvedId = targetRef.transcriptId;

      if (
        !resolvedId ||
        !meeting.transcript.some((line) => line.id === resolvedId)
      ) {
        if (typeof targetRef.timestampMs === "number") {
          const byMs =
            meeting.transcript.find(
              (line) => line.startMs === targetRef.timestampMs
            ) ??
            meeting.transcript.find(
              (line) => line.timestampSec === targetRef.timestampSec
            );
          resolvedId = byMs?.id;
        } else {
          resolvedId = meeting.transcript.find(
            (line) => line.timestampSec === targetRef.timestampSec
          )?.id;
        }
      }

      if (!resolvedId) return;
      const targetId = resolvedId;

      setTranscriptFilter("all");
      setTranscriptQuery("");

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const target = lineRefs.current[targetId];
          if (!target) return;
          target.scrollIntoView({ behavior: "smooth", block: "center" });
          setFocusedTranscriptId(targetId);
          setTimeout(() => {
            setFocusedTranscriptId((curr) =>
              curr === targetId ? null : curr
            );
          }, 2800);
        });
      });
    },
    [meeting.transcript]
  );

  useEffect(() => {
    if (didAutoScrollRef.current || meeting.transcript.length === 0) return;
    if (typeof window === "undefined") return;

    const params = new URLSearchParams(window.location.search);
    const lineParam = params.get("line")?.trim() || undefined;
    const rawT = params.get("t")?.trim();
    const parsedMs = rawT ? Number(rawT) : NaN;

    if (!lineParam && !Number.isFinite(parsedMs)) return;

    didAutoScrollRef.current = true;
    const timestampMs = Number.isFinite(parsedMs) ? parsedMs : undefined;
    const timestampSec =
      timestampMs !== undefined
        ? Math.max(0, Math.floor(timestampMs / 1000))
        : 0;

    const timer = setTimeout(() => {
      jumpToTranscript({
        transcriptId: lineParam,
        timestampMs,
        timestampSec,
      });
    }, 120);

    return () => clearTimeout(timer);
  }, [jumpToTranscript, meeting.transcript.length]);

  async function handleRemoveHighlight(highlightId: string) {
    if (!onDeleteHighlight || deletingHighlightId === highlightId) return;
    setDeletingHighlightId(highlightId);
    setHighlightDeleteError(null);
    const result = await onDeleteHighlight(highlightId);
    setDeletingHighlightId(null);
    if (!result.ok) {
      setHighlightDeleteError(
        result.error ?? "Unable to remove highlight."
      );
    }
  }

  async function handleLineSpeakerChange(lineId: string, nextSpeaker: string) {
    if (!onUpdateTranscriptSpeaker || updatingLineId === lineId) return;
    setUpdatingLineId(lineId);
    setSpeakerEditError(null);
    const result = await onUpdateTranscriptSpeaker(lineId, nextSpeaker);
    setUpdatingLineId(null);
    if (!result.ok) {
      setSpeakerEditError(
        result.error ?? "Unable to reassign transcript speaker."
      );
    }
  }

  const speakerMappings =
    "speakerMappings" in meeting ? meeting.speakerMappings : undefined;

  const availableSpeakerFilters = useMemo(() => {
    const seen = new Set<string>();
    for (const line of meeting.transcript) {
      if (line.speaker && line.speaker !== UNCERTAIN_SPEAKER_LABEL) {
        seen.add(line.speaker);
      }
    }
    return Array.from(seen).map((speakerKey) => ({
      id: speakerKey,
      label: resolveSpeakerDisplayName(speakerKey, speakerMappings),
    }));
  }, [meeting.transcript, speakerMappings]);

  const filteredTranscript = useMemo(() => {
    const q = transcriptQuery.trim().toLowerCase();
    return meeting.transcript.filter((line) => {
      if (transcriptFilter === "highlighted") {
        if (!line.isHighlighted) return false;
      } else if (transcriptFilter !== "all") {
        const hasFilterKey = availableSpeakerFilters.some(
          (item) => item.id === transcriptFilter
        );
        if (hasFilterKey && line.speaker !== transcriptFilter) {
          return false;
        }
      }
      if (!q) return true;
      const resolvedSpeaker = resolveSpeakerDisplayName(
        line.speaker,
        speakerMappings,
        line.speakerName
      );
      return (
        line.text.toLowerCase().includes(q) ||
        line.speaker.toLowerCase().includes(q) ||
        resolvedSpeaker.toLowerCase().includes(q) ||
        ((line.speakerUncertain ||
          line.speaker === UNCERTAIN_SPEAKER_LABEL) &&
          OVERLAPPING_SPEECH_NOTICE.toLowerCase().includes(q))
      );
    });
  }, [
    availableSpeakerFilters,
    meeting.transcript,
    speakerMappings,
    transcriptFilter,
    transcriptQuery,
  ]);

  const toggleActionCompleted = (id: string) => {
    if (readOnly) return;
    const current =
      actionItems.find((item) => item.id === id)?.completed ?? false;
    setCompletedOverrides((prev) => ({
      ...prev,
      [id]: !current,
    }));
  };

  return (
    <div className="space-y-8">
      {/* Meeting Editorial Metadata Header */}
      <section className="border-b border-border pb-7">
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          {!readOnly && "sourceMode" in meeting && (
            <Badge className="rounded-full border border-border bg-white px-2.5 py-0.5 font-medium text-ink">
              {meeting.sourceMode === "tab_and_mic" ? (
                <MonitorSpeaker className="mr-1 size-3 text-aqua" />
              ) : (
                <Mic className="mr-1 size-3 text-ink" />
              )}
              {formatSourceModeLabel(meeting.sourceMode)}
            </Badge>
          )}
          {!readOnly && "languageMode" in meeting && meeting.languageMode && (
            <Badge className="rounded-full border border-border bg-white px-2.5 py-0.5 font-medium text-ink">
              Language: {formatLanguageModeLabel(meeting.languageMode)}
            </Badge>
          )}
          {!readOnly &&
            "detectedLanguage" in meeting &&
            formatDetectedLanguageLabel(meeting.detectedLanguage) && (
              <Badge className="rounded-full border border-aqua/40 bg-aqua/10 px-2.5 py-0.5 font-medium text-ink">
                Detected:{" "}
                {formatDetectedLanguageLabel(meeting.detectedLanguage)}
              </Badge>
            )}
          {meeting.durationSec > 0 && (
            <>
              <span className="inline-flex items-center gap-1 font-mono text-ink-muted">
                <Clock className="size-3.5" />
                {formatDurationCompact(meeting.durationSec)}
              </span>
              <span className="text-ink-muted/40">·</span>
            </>
          )}
          <span className="text-ink-muted">{meeting.dateLabel}</span>
        </div>

        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
          {meeting.title}
        </h1>

        {meeting.speakers.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            {meeting.speakers.map((speaker) => {
              const tone = getSpeakerBadgeTone(speaker.label);
              return (
                <span
                  key={speaker.label}
                  className={cn(
                    "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium",
                    tone.badgeClass
                  )}
                >
                  <span
                    className={cn("h-2 w-2 rounded-full", tone.dotClass)}
                  />
                  <span className="font-semibold">{speaker.label}</span>
                  <span className="text-ink-muted">{speaker.displayName}</span>
                </span>
              );
            })}
          </div>
        )}
      </section>

      {/* Main Two-Column Editorial Split */}
      <div className="grid grid-cols-1 gap-7 lg:grid-cols-12">
        {/* Left (~60%): Summary, Decisions, Action Items, Highlights */}
        <div className="space-y-6 lg:col-span-7">
          {/* Executive Summary */}
          <Card className="rounded-[16px] border border-border bg-white py-5 shadow-[0_1px_3px_rgba(16,42,44,0.05)]">
            <CardHeader className="px-6 pb-3">
              <CardTitle className="text-lg font-semibold text-ink">
                Executive Summary
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 px-6">
              {meeting.summary ? (
                <p className="text-[15px] leading-relaxed text-ink">
                  {meeting.summary}
                </p>
              ) : notesGeneration?.kind === "generating" ? (
                <div
                  role="status"
                  className="flex items-center gap-3 rounded-xl border border-aqua/35 bg-ivory px-4 py-4 text-sm font-medium text-ink"
                >
                  <Loader2 className="size-4 shrink-0 animate-spin text-aqua" />
                  <span>Generating summary, decisions, and action items…</span>
                </div>
              ) : notesGeneration?.kind === "error" ? (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink/25 bg-ivory px-4 py-3.5 text-sm text-ink"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="mt-0.5 size-4 shrink-0 text-ink" />
                    <div className="space-y-0.5">
                      <div className="text-xs font-semibold text-ink">
                        Unable to generate meeting notes
                      </div>
                      <p className="text-xs leading-relaxed text-ink-muted">
                        {notesGeneration.message ??
                          "Could not generate notes right now. Please retry."}
                      </p>
                    </div>
                  </div>
                  {onRetryFinalize && (
                    <Button
                      type="button"
                      onClick={onRetryFinalize}
                      className="h-8 rounded-lg bg-ink px-3 text-xs font-semibold text-ivory hover:bg-ink/90"
                    >
                      <RotateCcw className="size-3.5" />
                      <span>Retry</span>
                    </Button>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-border bg-ivory px-4 py-4 text-sm text-ink-muted">
                  {("status" in meeting && meeting.status === "processing") ||
                  meeting.transcript.length > 0
                    ? "Transcript saved. Generating meeting notes is pending."
                    : "No transcript or summary recorded yet."}
                </div>
              )}

              {meeting.takeaways.length > 0 && (
                <div className="border-t border-border/70 pt-4">
                  <div className="mb-2.5 text-xs font-semibold tracking-wide text-ink-muted uppercase">
                    Key Takeaways
                  </div>
                  <ul className="space-y-2">
                    {meeting.takeaways.map((point, index) => (
                      <li
                        key={index}
                        className="flex items-start gap-2.5 text-sm leading-relaxed text-ink"
                      >
                        <span
                          aria-hidden="true"
                          className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-aqua"
                        />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Editable Speaker Mapping (Owner persisted notes only) */}
          {!readOnly && onSaveSpeakerMappings && (
            <SpeakerMappingCard
              speakerMappings={speakerMappings}
              onSaveSpeakerMappings={onSaveSpeakerMappings}
            />
          )}

          {/* Key Decisions */}
          <Card className="rounded-[16px] border border-border bg-white py-5 shadow-[0_1px_3px_rgba(16,42,44,0.05)]">
            <CardHeader className="flex flex-row items-center justify-between px-6 pb-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="size-4 text-aqua" />
                <CardTitle className="text-lg font-semibold text-ink">
                  Decisions
                </CardTitle>
              </div>
              <span className="rounded-full border border-border bg-ivory px-2.5 py-0.5 font-mono text-xs font-medium text-ink-muted">
                {meeting.decisions.length}
              </span>
            </CardHeader>
            <CardContent className="space-y-3 px-6">
              {meeting.decisions.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-ivory px-4 py-4 text-sm text-ink-muted">
                  No decisions recorded yet.
                </div>
              ) : (
                meeting.decisions.map((decision) => (
                  <div
                    key={decision.id}
                    className="flex items-start justify-between gap-4 rounded-xl border border-border border-l-4 border-l-aqua bg-ivory/60 px-4 py-3.5"
                  >
                    <p className="text-sm leading-relaxed font-medium text-ink">
                      {decision.text}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        jumpToTranscript({
                          transcriptId: decision.transcriptId,
                          timestampMs: decision.timestampMs,
                          timestampSec: decision.timestampSec,
                        })
                      }
                      className="shrink-0 rounded-lg border border-border bg-white px-2.5 py-1 font-mono text-xs font-medium text-ink transition-colors hover:border-aqua hover:bg-aqua/10"
                    >
                      @ {formatShortTimestamp(decision.timestampSec)}
                    </button>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* Action Items with Owners */}
          <Card className="rounded-[16px] border border-border bg-white py-5 shadow-[0_1px_3px_rgba(16,42,44,0.05)]">
            <CardHeader className="flex flex-row items-center justify-between px-6 pb-3">
              <div className="flex items-center gap-2">
                <ListChecks className="size-4 text-ink" />
                <CardTitle className="text-lg font-semibold text-ink">
                  Action Items
                </CardTitle>
              </div>
              <span className="rounded-full border border-ink/15 bg-lime px-2.5 py-0.5 font-mono text-xs font-semibold text-ink">
                {actionItems.filter((a) => !a.completed).length} open
              </span>
            </CardHeader>
            <CardContent className="space-y-3 px-6">
              {actionItems.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-ivory px-4 py-4 text-sm text-ink-muted">
                  No action items recorded yet.
                </div>
              ) : (
                actionItems.map((item) => (
                  <div
                    key={item.id}
                    className={cn(
                      "flex flex-col gap-3 rounded-xl border p-4 transition-colors sm:flex-row sm:items-start sm:justify-between",
                      item.completed
                        ? "border-border/70 bg-ivory/50"
                        : "border-border bg-white"
                    )}
                  >
                    <div className="flex items-start gap-3">
                      {readOnly ? (
                        <span
                          className={cn(
                            "mt-0.5 inline-flex h-5 items-center rounded-full border px-2 text-[11px] font-semibold",
                            item.completed
                              ? "border-border bg-ivory text-ink-muted"
                              : "border-ink/15 bg-lime text-ink"
                          )}
                        >
                          {item.completed ? "Done" : "Open"}
                        </span>
                      ) : (
                        <Checkbox
                          id={`action-${item.id}`}
                          checked={item.completed}
                          onCheckedChange={() => toggleActionCompleted(item.id)}
                          className="mt-0.5 size-4 rounded-[4px] border-ink/35 data-checked:border-ink data-checked:bg-ink data-checked:text-ivory"
                        />
                      )}

                      <div className="space-y-1.5">
                        <label
                          htmlFor={readOnly ? undefined : `action-${item.id}`}
                          className={cn(
                            "block text-sm leading-relaxed font-medium",
                            !readOnly && "cursor-pointer",
                            item.completed
                              ? "text-ink-muted line-through"
                              : "text-ink"
                          )}
                        >
                          {item.task}
                        </label>

                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-ivory px-2.5 py-0.5 font-medium text-ink">
                            <User className="size-3 text-ink-muted" />
                            <span>{item.owner}</span>
                            {!readOnly &&
                              "speaker" in item &&
                              typeof item.speaker === "string" &&
                              item.speaker.length > 0 && (
                                <span className="text-ink-muted">
                                  ({item.speaker})
                                </span>
                              )}
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        jumpToTranscript({
                          transcriptId: item.transcriptId,
                          timestampMs: item.timestampMs,
                          timestampSec: item.timestampSec,
                        })
                      }
                      className="w-fit shrink-0 rounded-lg border border-border bg-ivory px-2.5 py-1 font-mono text-xs font-medium text-ink transition-colors hover:border-aqua hover:bg-aqua/10"
                    >
                      @ {formatShortTimestamp(item.timestampSec)}
                    </button>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* Highlighted Moments */}
          {(!readOnly || meeting.highlights.length > 0) && (
            <Card className="rounded-[16px] border border-border bg-white py-5 shadow-[0_1px_3px_rgba(16,42,44,0.05)]">
              <CardHeader className="flex flex-row items-center justify-between px-6 pb-3">
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-lime text-ink">
                    <Bookmark className="size-3.5" />
                  </span>
                  <CardTitle className="text-lg font-semibold text-ink">
                    Highlighted Moments
                  </CardTitle>
                </div>
                <span className="font-mono text-xs text-ink-muted">
                  {meeting.highlights.length}
                </span>
              </CardHeader>
              <CardContent className="space-y-3 px-6">
                {highlightDeleteError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-ink/25 bg-ivory px-3 py-2 text-xs font-medium text-ink"
                  >
                    <AlertCircle className="mt-0.5 size-3.5 shrink-0 text-ink" />
                    <span>{highlightDeleteError}</span>
                  </div>
                )}

                {meeting.highlights.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border bg-ivory px-4 py-4 text-sm text-ink-muted">
                    No highlighted moments saved for this session.
                  </div>
                ) : (
                  meeting.highlights.map((hl) => (
                    <div
                      key={hl.id}
                      className="rounded-xl border border-ink/15 bg-lime/25 px-4 py-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-ink">
                          {hl.speaker}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              jumpToTranscript({
                                transcriptId: hl.transcriptId ?? undefined,
                                timestampMs: hl.timestampMs,
                                timestampSec: hl.timestampSec,
                              })
                            }
                            aria-label={`Jump to transcript at ${formatShortTimestamp(hl.timestampSec)}`}
                            className="rounded-lg border border-border bg-white px-2.5 py-0.5 font-mono text-xs font-medium text-ink transition-colors hover:border-aqua hover:bg-aqua/10"
                          >
                            @ {formatShortTimestamp(hl.timestampSec)}
                          </button>

                          {!readOnly && onDeleteHighlight && (
                            <button
                              type="button"
                              disabled={deletingHighlightId === hl.id}
                              onClick={() => void handleRemoveHighlight(hl.id)}
                              aria-label={`Delete highlight at ${formatShortTimestamp(hl.timestampSec)}`}
                              title="Remove highlight"
                              className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-border bg-white text-ink-muted transition-colors hover:border-ink/35 hover:text-ink disabled:opacity-50"
                            >
                              {deletingHighlightId === hl.id ? (
                                <Loader2 className="size-3 animate-spin" />
                              ) : (
                                <Trash2 className="size-3" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="mt-1.5 text-sm leading-relaxed text-ink">
                        &ldquo;{hl.text}&rdquo;
                      </p>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          )}
        </div>

        {/* Right (~40%): Full Interactive Transcript */}
        <aside className="lg:col-span-5">
          <Card className="sticky top-6 flex max-h-[calc(100vh-48px)] flex-col overflow-hidden rounded-[16px] border border-border bg-white py-0 shadow-[0_1px_3px_rgba(16,42,44,0.05)]">
            <CardHeader className="space-y-3 border-b border-border bg-white px-5 py-4">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base font-semibold text-ink">
                  Transcript
                </CardTitle>
                <span className="font-mono text-xs text-ink-muted">
                  {filteredTranscript.length} / {meeting.transcript.length}
                </span>
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-ink-muted" />
                <Input
                  type="search"
                  value={transcriptQuery}
                  onChange={(e) => setTranscriptQuery(e.target.value)}
                  placeholder="Filter transcript lines..."
                  aria-label="Filter transcript"
                  className="h-9 rounded-lg border-border bg-ivory pl-8 text-xs text-ink placeholder:text-ink-muted/65 focus-visible:border-aqua focus-visible:ring-aqua/25"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: "all", label: "All" },
                  ...availableSpeakerFilters,
                  { id: "highlighted", label: "Highlights" },
                ].map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setTranscriptFilter(pill.id)}
                    className={cn(
                      "rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors",
                      transcriptFilter === pill.id
                        ? "border-ink bg-ink text-ivory"
                        : "border-border bg-white text-ink-muted hover:bg-ivory hover:text-ink"
                    )}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>
            </CardHeader>

            <CardContent className="flex-1 space-y-3 overflow-y-auto p-5">
              {speakerEditError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-ink/25 bg-ivory px-3 py-2 text-xs font-medium text-ink"
                >
                  <AlertCircle className="mt-0.5 size-3.5 shrink-0 text-ink" />
                  <span>{speakerEditError}</span>
                </div>
              )}

              {meeting.transcript.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-ivory px-4 py-8 text-center text-xs text-ink-muted">
                  No transcript lines saved yet for this meeting.
                </div>
              ) : filteredTranscript.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-ivory px-4 py-8 text-center text-xs text-ink-muted">
                  No transcript lines match the active filter.
                </div>
              ) : (
                filteredTranscript.map((line) => {
                  const isUncertain =
                    Boolean(line.speakerUncertain) ||
                    line.speaker === UNCERTAIN_SPEAKER_LABEL;
                  const tone = getSpeakerBadgeTone(line.speaker, isUncertain);
                  const displaySpeaker = resolveSpeakerDisplayName(
                    line.speaker,
                    speakerMappings,
                    line.speakerName
                  );
                  const isFocused = focusedTranscriptId === line.id;

                  return (
                    <div
                      key={line.id}
                      ref={(el) => {
                        lineRefs.current[line.id] = el;
                      }}
                      className={cn(
                        "rounded-xl border p-3.5 transition-colors",
                        isFocused
                          ? "border-aqua bg-aqua/15 ring-1 ring-aqua"
                          : line.isHighlighted
                            ? "border-ink/25 bg-lime/20"
                            : "border-border bg-white"
                      )}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                              tone.badgeClass
                            )}
                          >
                            <span
                              className={cn(
                                "h-1.5 w-1.5 rounded-full",
                                tone.dotClass
                              )}
                            />
                            {displaySpeaker}
                          </span>

                          {isUncertain && (
                            <span className="rounded-full border border-dashed border-ink/20 bg-ivory px-2 py-0.5 text-[10px] font-medium text-ink-muted">
                              {OVERLAPPING_SPEECH_NOTICE}
                            </span>
                          )}

                          {line.isHighlighted && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-lime px-2 py-0.5 text-[10px] font-semibold text-ink">
                              <Bookmark className="size-2.5" />
                              Highlight
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {!readOnly && onUpdateTranscriptSpeaker && (
                            <select
                              aria-label={`Assign speaker for transcript line ${line.id}`}
                              value={
                                DIARIZED_SPEAKER_LABELS.includes(
                                  line.speaker as (typeof DIARIZED_SPEAKER_LABELS)[number]
                                )
                                  ? line.speaker
                                  : UNCERTAIN_SPEAKER_LABEL
                              }
                              disabled={updatingLineId === line.id}
                              onChange={(e) => {
                                void handleLineSpeakerChange(
                                  line.id,
                                  e.target.value
                                );
                              }}
                              className="h-7 rounded-lg border border-border bg-ivory px-2 text-[11px] font-medium text-ink focus:border-aqua focus:outline-none disabled:opacity-50"
                            >
                              {DIARIZED_SPEAKER_LABELS.map((label) => {
                                const mapped =
                                  speakerMappings?.[label]?.trim();
                                return (
                                  <option key={label} value={label}>
                                    {mapped ? `${mapped} (${label})` : label}
                                  </option>
                                );
                              })}
                              <option value={UNCERTAIN_SPEAKER_LABEL}>
                                {SPEAKER_UNCERTAIN_DISPLAY}
                              </option>
                            </select>
                          )}

                          <span className="font-mono text-[11px] text-ink-muted">
                            {formatShortTimestamp(
                              line.startMs !== undefined
                                ? Math.floor(line.startMs / 1000)
                                : line.timestampSec
                            )}
                          </span>
                        </div>
                      </div>

                      <p className="mt-2 text-sm leading-relaxed text-ink">
                        {line.text}
                      </p>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}
