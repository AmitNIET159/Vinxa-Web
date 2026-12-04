"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Database, RefreshCw } from "lucide-react";
import { LiveRecordingWorkspace } from "@/components/live/live-recording-workspace";
import { PostMeetingNotes } from "@/components/notes/post-meeting-notes";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatMeetingDate } from "@/lib/format";
import type { MeetingDetailDTO, MockMeeting } from "@/types/meeting";

interface PersistedMeetingLoaderProps {
  meetingId: string;
  mode: "live" | "notes";
}

type LoaderState =
  | { kind: "loading" }
  | { kind: "ready"; meeting: MockMeeting }
  | { kind: "error"; status: number; message: string };

function detailToViewModel(detail: MeetingDetailDTO): MockMeeting {
  return {
    id: detail.id,
    shareToken: detail.shareToken ?? undefined,
    isShared: detail.isShared,
    title: detail.title,
    dateLabel: formatMeetingDate(detail.createdAt),
    durationSec: 0,
    sourceMode: detail.sourceMode,
    status: detail.status,
    speakers: [],
    summary: detail.summary ?? "",
    takeaways: [],
    decisions: detail.decisions,
    actionItems: detail.actionItems,
    highlights: [],
    transcript: detail.transcript.map((item) => ({
      id: item.id,
      speaker: item.speaker === "Speaker 2" ? "Speaker 2" : "Speaker 1",
      speakerName: item.speaker,
      text: item.text,
      timestampSec: Math.floor(item.startMs / 1000),
      startMs: item.startMs,
      endMs: item.endMs,
    })),
  };
}

export function PersistedMeetingLoader({
  meetingId,
  mode,
}: PersistedMeetingLoaderProps) {
  const [state, setState] = useState<LoaderState>({ kind: "loading" });

  const loadMeeting = useCallback(async () => {
    setState({ kind: "loading" });
    try {
      const response = await fetch(`/api/meetings/${meetingId}`, {
        cache: "no-store",
      });
      const data = (await response.json().catch(() => ({}))) as {
        meeting?: MeetingDetailDTO;
        error?: string;
      };

      if (!response.ok || !data.meeting) {
        setState({
          kind: "error",
          status: response.status,
          message: data.error ?? "Unable to load this meeting record.",
        });
        return;
      }

      setState({
        kind: "ready",
        meeting: detailToViewModel(data.meeting),
      });
    } catch {
      setState({
        kind: "error",
        status: 0,
        message: "Network error while loading this meeting.",
      });
    }
  }, [meetingId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadMeeting();
  }, [loadMeeting]);

  if (state.kind === "loading") {
    return (
      <div className="min-h-screen bg-ivory" aria-busy="true">
        <div className="h-[68px] border-b border-border bg-white" />
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-6 px-6 py-10 lg:grid-cols-12">
          <div className="h-[460px] animate-pulse rounded-[16px] border border-border bg-white lg:col-span-7" />
          <div className="h-[460px] animate-pulse rounded-[16px] border border-border bg-white lg:col-span-5" />
        </div>
      </div>
    );
  }

  if (state.kind === "error") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ivory px-6 py-12 text-ink">
        <Card className="w-full max-w-md rounded-[16px] border border-border bg-white p-4 shadow-[0_1px_3px_rgba(16,42,44,0.05)]">
          <CardHeader>
            <div className="inline-flex w-fit items-center gap-2 rounded-full border border-border bg-ivory px-3 py-1 text-xs font-medium text-ink">
              <Database className="size-3.5 text-aqua" />
              <span>
                {state.status === 404
                  ? "Meeting Not Found"
                  : state.status === 400
                    ? "Invalid Meeting ID"
                    : "Unable to Load Meeting"}
              </span>
            </div>
            <CardTitle className="pt-2 text-xl font-semibold text-ink">
              {state.status === 404
                ? "This meeting does not exist"
                : "Could not open meeting"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5 text-sm leading-relaxed text-ink-muted">
            <p>{state.message}</p>
            <div className="flex flex-wrap gap-2.5">
              <Link
                href="/"
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-ink px-4 text-xs font-semibold text-ivory hover:bg-ink/90"
              >
                <ArrowLeft className="size-3.5" />
                <span>Back to Dashboard</span>
              </Link>
              <Button
                type="button"
                variant="outline"
                onClick={() => void loadMeeting()}
                className="h-10 rounded-xl border-border bg-white px-4 text-xs font-semibold text-ink hover:bg-ivory"
              >
                <RefreshCw className="size-3.5" />
                <span>Retry</span>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (mode === "live") {
    return <LiveRecordingWorkspace meeting={state.meeting} isPersisted />;
  }

  return <PostMeetingNotes meeting={state.meeting} isPersisted />;
}
