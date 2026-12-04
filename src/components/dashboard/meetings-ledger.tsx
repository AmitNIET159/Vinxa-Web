"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Database,
  ExternalLink,
  ListChecks,
  Mic,
  MonitorSpeaker,
  Radio,
  RefreshCw,
  Search,
  Share2,
} from "lucide-react";
import { StartRecordingButton } from "@/components/dashboard/consent-modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatMeetingDate, formatSourceModeLabel } from "@/lib/format";
import { MOCK_MEETINGS } from "@/lib/mock-meetings";
import { cn } from "@/lib/utils";
import type { MeetingCardDTO } from "@/types/meeting";

type LedgerFilter = "all" | "shared" | "open_actions";

type LoadState =
  | { kind: "loading" }
  | { kind: "ready"; meetings: MeetingCardDTO[]; isDevFallback: boolean }
  | { kind: "error"; message: string; isMissingUri: boolean };

function mockMeetingsToCards(): MeetingCardDTO[] {
  return MOCK_MEETINGS.map((m) => ({
    id: m.id,
    title: m.title,
    sourceMode: m.sourceMode,
    status: m.status,
    consentConfirmedAt: m.dateLabel,
    createdAt: m.dateLabel,
    updatedAt: m.dateLabel,
    summary: m.summary,
    decisionsCount: m.decisions.length,
    actionItemsCount: m.actionItems.length,
    openActionItemsCount: m.actionItems.filter((a) => !a.completed).length,
    isShared: m.isShared,
    shareToken: m.shareToken ?? null,
  }));
}

export function MeetingsLedger() {
  const [loadState, setLoadState] = useState<LoadState>({ kind: "loading" });
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<LedgerFilter>("all");

  const fetchMeetings = useCallback(async () => {
    setLoadState({ kind: "loading" });
    try {
      const response = await fetch("/api/meetings", { cache: "no-store" });
      const data = (await response.json().catch(() => ({}))) as {
        meetings?: MeetingCardDTO[];
        error?: string;
        code?: string;
        allowDevFallback?: boolean;
      };

      if (response.ok && Array.isArray(data.meetings)) {
        setLoadState({
          kind: "ready",
          meetings: data.meetings,
          isDevFallback: false,
        });
        return;
      }

      if (
        response.status === 503 &&
        data.code === "MONGODB_URI_MISSING" &&
        data.allowDevFallback
      ) {
        setLoadState({
          kind: "ready",
          meetings: mockMeetingsToCards(),
          isDevFallback: true,
        });
        return;
      }

      setLoadState({
        kind: "error",
        message:
          data.error ?? "Unable to load meetings from the server.",
        isMissingUri: data.code === "MONGODB_URI_MISSING",
      });
    } catch {
      setLoadState({
        kind: "error",
        message: "Network error while loading meetings.",
        isMissingUri: false,
      });
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchMeetings();
  }, [fetchMeetings]);

  const meetings = useMemo(
    () => (loadState.kind === "ready" ? loadState.meetings : []),
    [loadState]
  );

  const filteredMeetings = useMemo(() => {
    const normalized = query.trim().toLowerCase();

    return meetings.filter((meeting) => {
      if (filter === "shared" && !meeting.isShared) return false;
      if (filter === "open_actions" && meeting.openActionItemsCount === 0) {
        return false;
      }
      if (!normalized) return true;

      const haystack = [meeting.title, meeting.summary ?? "", meeting.status]
        .join(" ")
        .toLowerCase();
      return haystack.includes(normalized);
    });
  }, [filter, meetings, query]);

  if (loadState.kind === "loading") {
    return (
      <div className="space-y-8" aria-busy="true" aria-label="Loading meetings">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="h-[88px] animate-pulse rounded-[16px] border border-border bg-white"
            />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="h-[236px] animate-pulse rounded-[16px] border border-border bg-white"
            />
          ))}
        </div>
      </div>
    );
  }

  if (loadState.kind === "error") {
    return (
      <Card className="rounded-[16px] border border-border bg-white p-3 shadow-[0_1px_3px_rgba(16,42,44,0.05)]">
        <CardHeader className="pb-2">
          <div className="inline-flex w-fit items-center gap-2 rounded-full border border-border bg-ivory px-3 py-1 text-xs font-medium text-ink">
            <Database className="size-3.5 text-aqua" />
            <span>
              {loadState.isMissingUri
                ? "Database Not Configured"
                : "Unable to Load Meetings"}
            </span>
          </div>
          <CardTitle className="pt-2 text-xl font-semibold text-ink">
            Could not load saved meetings
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm leading-relaxed text-ink-muted">
          <p>{loadState.message}</p>
        </CardContent>
        <CardFooter className="mt-2 flex flex-wrap items-center justify-between gap-3 border-t border-border/80 bg-ivory/60 px-6 py-4">
          <Link
            href="/meetings/demo-id"
            className="text-xs font-semibold text-ink transition-colors hover:text-aqua"
          >
            View static demo notes →
          </Link>
          <Button
            type="button"
            variant="outline"
            onClick={() => void fetchMeetings()}
            className="h-9 rounded-xl border-border bg-white px-4 text-xs font-semibold text-ink hover:bg-ivory"
          >
            <RefreshCw className="size-3.5" />
            <span>Retry</span>
          </Button>
        </CardFooter>
      </Card>
    );
  }

  const totalOpenActions = meetings.reduce(
    (sum, m) => sum + m.openActionItemsCount,
    0
  );
  const sharedCount = meetings.filter((m) => m.isShared).length;
  const totalDecisions = meetings.reduce((sum, m) => sum + m.decisionsCount, 0);

  return (
    <div className="space-y-8">
      {loadState.isDevFallback && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-ink/20 bg-white px-5 py-3.5 shadow-[0_1px_2px_rgba(16,42,44,0.04)]"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-aqua" />
            <div className="text-xs leading-relaxed text-ink-muted">
              <span className="font-semibold text-ink">
                Development fallback active:
              </span>{" "}
              <code className="font-mono text-ink">MONGODB_URI</code> is not
              set, so mock meetings are shown. Add{" "}
              <code className="font-mono text-ink">MONGODB_URI</code> to{" "}
              <code className="font-mono text-ink">.env.local</code> to load and
              persist real meetings.
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => void fetchMeetings()}
            className="h-8 rounded-lg border-border bg-ivory px-3 text-xs font-semibold text-ink hover:bg-secondary"
          >
            <RefreshCw className="size-3" />
            <span>Recheck DB</span>
          </Button>
        </div>
      )}

      {/* Summary Metrics Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-[16px] border border-border bg-white px-5 py-4 shadow-[0_1px_2px_rgba(16,42,44,0.04)]">
          <div className="text-xs font-medium tracking-wide text-ink-muted uppercase">
            Saved Meetings
          </div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-ink">
            {meetings.length}
          </div>
        </div>
        <div className="rounded-[16px] border border-border bg-white px-5 py-4 shadow-[0_1px_2px_rgba(16,42,44,0.04)]">
          <div className="text-xs font-medium tracking-wide text-ink-muted uppercase">
            Open Action Items
          </div>
          <div className="mt-1.5 flex items-baseline gap-2 font-mono text-2xl font-semibold text-ink">
            <span>{totalOpenActions}</span>
            <span className="text-xs font-normal text-ink-muted">
              assigned
            </span>
          </div>
        </div>
        <div className="rounded-[16px] border border-border bg-white px-5 py-4 shadow-[0_1px_2px_rgba(16,42,44,0.04)]">
          <div className="text-xs font-medium tracking-wide text-ink-muted uppercase">
            Shared & Decisions
          </div>
          <div className="mt-1.5 flex items-baseline gap-2 font-mono text-2xl font-semibold text-ink">
            <span>{sharedCount}</span>
            <span className="text-xs font-normal text-ink-muted">shared</span>
            <span className="text-ink-muted/40">·</span>
            <span>{totalDecisions}</span>
            <span className="text-xs font-normal text-ink-muted">
              decisions
            </span>
          </div>
        </div>
      </div>

      {/* Empty State when MongoDB is connected and has 0 meetings */}
      {meetings.length === 0 ? (
        <Card className="rounded-[16px] border border-border bg-white px-6 py-12 text-center shadow-[0_1px_3px_rgba(16,42,44,0.05)]">
          <CardContent className="mx-auto flex max-w-md flex-col items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-ivory text-ink">
              <Mic className="size-5 text-aqua" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-xl font-semibold tracking-tight text-ink">
                No meetings recorded yet
              </h2>
              <p className="text-sm leading-relaxed text-ink-muted">
                Start your first consented session to save a meeting record in
                MongoDB and enter the live room.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <StartRecordingButton />
              <Link
                href="/meetings/demo-id"
                className="inline-flex h-11 items-center rounded-xl border border-border bg-white px-4 text-sm font-semibold text-ink transition-colors hover:bg-ivory"
              >
                Open Static Demo
              </Link>
            </div>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Search & Filter Controls */}
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="relative flex-1 sm:max-w-md">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-muted" />
              <Input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search saved meetings..."
                aria-label="Search saved meetings"
                className="h-11 rounded-xl border-border bg-white pl-10 text-sm text-ink placeholder:text-ink-muted/65 focus-visible:border-aqua focus-visible:ring-aqua/25"
              />
            </div>

            <div
              className="inline-flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-white p-1"
              role="group"
              aria-label="Filter meetings"
            >
              {(
                [
                  { id: "all", label: "All Meetings" },
                  { id: "open_actions", label: "Open Actions" },
                  { id: "shared", label: "Shared" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={cn(
                    "rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
                    filter === tab.id
                      ? "bg-ink text-ivory"
                      : "text-ink-muted hover:bg-ivory hover:text-ink"
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredMeetings.length === 0 ? (
            <Card className="rounded-[16px] border border-border bg-white px-6 py-12 text-center shadow-[0_1px_3px_rgba(16,42,44,0.05)]">
              <CardContent className="mx-auto flex max-w-md flex-col items-center gap-3">
                <h2 className="text-lg font-semibold text-ink">
                  No meetings match &ldquo;{query}&rdquo;
                </h2>
                <p className="text-sm text-ink-muted">
                  Try another search term or reset filters to view all meetings.
                </p>
                <div className="flex items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      setFilter("all");
                    }}
                    className="h-10 rounded-xl border border-border bg-ivory px-4 text-xs font-semibold text-ink hover:bg-secondary"
                  >
                    Reset filters
                  </button>
                </div>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
              {filteredMeetings.map((meeting) => (
                <Card
                  key={meeting.id}
                  className="flex flex-col justify-between rounded-[16px] border border-border bg-white py-5 shadow-[0_1px_3px_rgba(16,42,44,0.05)] transition-colors hover:border-ink/35"
                >
                  <CardHeader className="gap-3 px-5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge className="rounded-full border border-border bg-ivory px-2.5 py-0.5 text-[11px] font-medium text-ink">
                          {meeting.sourceMode === "tab_and_mic" ? (
                            <MonitorSpeaker className="mr-1 size-3 text-aqua" />
                          ) : (
                            <Mic className="mr-1 size-3 text-ink" />
                          )}
                          {formatSourceModeLabel(meeting.sourceMode)}
                        </Badge>
                        {meeting.isShared && (
                          <Badge className="rounded-full border border-aqua/40 bg-aqua/15 px-2 py-0.5 text-[11px] font-semibold text-ink">
                            <Share2 className="mr-1 size-2.5" />
                            Shared
                          </Badge>
                        )}
                      </div>

                      <Badge
                        className={cn(
                          "rounded-full border px-2 py-0.5 text-[11px] font-semibold text-ink",
                          meeting.status === "recording"
                            ? "border-aqua/45 bg-aqua/15"
                            : meeting.status === "processing"
                              ? "border-border bg-ivory"
                              : "border-ink/15 bg-lime"
                        )}
                      >
                        {meeting.status === "recording"
                          ? "Recording"
                          : meeting.status === "processing"
                            ? "Transcript Saved"
                            : meeting.status === "ready"
                              ? "Ready"
                              : "Completed"}
                      </Badge>
                    </div>

                    <div>
                      <Link href={`/meetings/${meeting.id}`} className="group">
                        <CardTitle className="line-clamp-2 text-lg leading-snug font-semibold text-ink transition-colors group-hover:text-aqua">
                          {meeting.title}
                        </CardTitle>
                      </Link>
                      <p className="mt-1 text-xs text-ink-muted">
                        {formatMeetingDate(meeting.createdAt)}
                      </p>
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-4 px-5">
                    <p className="line-clamp-3 text-sm leading-relaxed text-ink-muted">
                      {meeting.summary ??
                        "Session initialized in MongoDB. Summary and action items will appear here after notes generation."}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 rounded-lg border border-ink/15 bg-lime px-2.5 py-1 font-semibold text-ink">
                        <ListChecks className="size-3.5" />
                        {meeting.openActionItemsCount} open{" "}
                        {meeting.openActionItemsCount === 1
                          ? "action"
                          : "actions"}
                      </span>

                      <span className="inline-flex items-center gap-1 rounded-lg border border-border bg-ivory px-2.5 py-1 font-medium text-ink">
                        <CheckCircle2 className="size-3 text-aqua" />
                        {meeting.decisionsCount}{" "}
                        {meeting.decisionsCount === 1
                          ? "decision"
                          : "decisions"}
                      </span>
                    </div>
                  </CardContent>

                  <CardFooter className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 bg-transparent px-5 pt-4 pb-0">
                    <div className="flex items-center gap-3">
                      <Link
                        href={`/meetings/${meeting.id}/live`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted transition-colors hover:text-ink"
                      >
                        <Radio className="size-3 text-aqua" />
                        <span>Live view</span>
                      </Link>

                      {meeting.isShared && meeting.shareToken && (
                        <Link
                          href={`/share/${meeting.shareToken}`}
                          className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted transition-colors hover:text-ink"
                        >
                          <ExternalLink className="size-3" />
                          <span>Shared link</span>
                        </Link>
                      )}
                    </div>

                    <Link
                      href={`/meetings/${meeting.id}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-ink transition-colors hover:text-aqua"
                    >
                      <span>Open notes</span>
                      <ArrowUpRight className="size-3.5" />
                    </Link>
                  </CardFooter>
                </Card>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
