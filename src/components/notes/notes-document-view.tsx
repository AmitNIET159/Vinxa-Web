"use client";

import { useMemo, useRef, useState } from "react";
import {
  Bookmark,
  CheckCircle2,
  Clock,
  ListChecks,
  Mic,
  MonitorSpeaker,
  Search,
  User,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  formatDurationCompact,
  formatShortTimestamp,
  formatSourceModeLabel,
} from "@/lib/format";
import { cn } from "@/lib/utils";
import type { MeetingActionItem, MockMeeting } from "@/types/meeting";

type TranscriptFilter = "all" | "Speaker 1" | "Speaker 2" | "highlighted";

interface NotesDocumentViewProps {
  meeting: MockMeeting;
  readOnly?: boolean;
}

export function NotesDocumentView({
  meeting,
  readOnly = false,
}: NotesDocumentViewProps) {
  const [actionItems, setActionItems] = useState<MeetingActionItem[]>(
    meeting.actionItems
  );
  const [transcriptFilter, setTranscriptFilter] =
    useState<TranscriptFilter>("all");
  const [transcriptQuery, setTranscriptQuery] = useState("");
  const [focusedTranscriptId, setFocusedTranscriptId] = useState<string | null>(
    null
  );

  const lineRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const filteredTranscript = useMemo(() => {
    const q = transcriptQuery.trim().toLowerCase();
    return meeting.transcript.filter((line) => {
      if (transcriptFilter === "Speaker 1" && line.speaker !== "Speaker 1") {
        return false;
      }
      if (transcriptFilter === "Speaker 2" && line.speaker !== "Speaker 2") {
        return false;
      }
      if (transcriptFilter === "highlighted" && !line.isHighlighted) {
        return false;
      }
      if (!q) return true;
      return (
        line.text.toLowerCase().includes(q) ||
        (line.speakerName?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [meeting.transcript, transcriptFilter, transcriptQuery]);

  const jumpToTranscript = (transcriptId: string) => {
    setTranscriptFilter("all");
    setTranscriptQuery("");

    requestAnimationFrame(() => {
      const target = lineRefs.current[transcriptId];
      if (!target) return;
      target.scrollIntoView({ behavior: "smooth", block: "center" });
      setFocusedTranscriptId(transcriptId);
      setTimeout(() => {
        setFocusedTranscriptId((curr) =>
          curr === transcriptId ? null : curr
        );
      }, 1400);
    });
  };

  const toggleActionCompleted = (id: string) => {
    if (readOnly) return;
    setActionItems((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, completed: !item.completed } : item
      )
    );
  };

  return (
    <div className="space-y-8">
      {/* Meeting Editorial Metadata Header */}
      <section className="border-b border-border pb-7">
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <Badge className="rounded-full border border-border bg-white px-2.5 py-0.5 font-medium text-ink">
            {meeting.sourceMode === "tab_and_mic" ? (
              <MonitorSpeaker className="mr-1 size-3 text-aqua" />
            ) : (
              <Mic className="mr-1 size-3 text-ink" />
            )}
            {formatSourceModeLabel(meeting.sourceMode)}
          </Badge>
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
              const isTwo = speaker.label === "Speaker 2";
              return (
                <span
                  key={speaker.label}
                  className={cn(
                    "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium text-ink",
                    isTwo
                      ? "border-aqua/45 bg-aqua/10"
                      : "border-border bg-white"
                  )}
                >
                  <span
                    className={cn(
                      "h-2 w-2 rounded-full",
                      isTwo ? "bg-aqua" : "bg-ink"
                    )}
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
              ) : (
                <div className="rounded-xl border border-dashed border-border bg-ivory px-4 py-4 text-sm text-ink-muted">
                  {meeting.status === "processing" ||
                  meeting.transcript.length > 0
                    ? "Transcript saved. Generating meeting notes is the next step."
                    : "No transcript or summary recorded yet. Open Live View to capture audio and transcribe."}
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
                      onClick={() => jumpToTranscript(decision.transcriptId)}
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
                            <span className="text-ink-muted">
                              ({item.speaker})
                            </span>
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => jumpToTranscript(item.transcriptId)}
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
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-ink">
                        {hl.speaker}
                      </span>
                      <span className="font-mono text-ink-muted">
                        @ {formatShortTimestamp(hl.timestampSec)}
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm leading-relaxed text-ink">
                      &ldquo;{hl.text}&rdquo;
                    </p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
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
                {(
                  [
                    { id: "all", label: "All" },
                    { id: "Speaker 1", label: "Speaker 1" },
                    { id: "Speaker 2", label: "Speaker 2" },
                    { id: "highlighted", label: "Highlights" },
                  ] as const
                ).map((pill) => (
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
                  const isTwo = line.speaker === "Speaker 2";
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
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold text-ink",
                              isTwo
                                ? "border-aqua/45 bg-aqua/12"
                                : "border-ink/15 bg-ivory"
                            )}
                          >
                            <span
                              className={cn(
                                "h-1.5 w-1.5 rounded-full",
                                isTwo ? "bg-aqua" : "bg-ink"
                              )}
                            />
                            {line.speakerName ?? line.speaker}
                          </span>

                          {line.isHighlighted && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-lime px-2 py-0.5 text-[10px] font-semibold text-ink">
                              <Bookmark className="size-2.5" />
                              Highlight
                            </span>
                          )}
                        </div>

                        <span className="font-mono text-[11px] text-ink-muted">
                          {formatShortTimestamp(
                            line.startMs !== undefined
                              ? Math.floor(line.startMs / 1000)
                              : line.timestampSec
                          )}
                        </span>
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
