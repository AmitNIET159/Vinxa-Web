"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Database, RefreshCw } from "lucide-react";
import { LiveRecordingWorkspace } from "@/components/live/live-recording-workspace";
import {
  PostMeetingNotes,
  type NotesGenerationState,
} from "@/components/notes/post-meeting-notes";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatMeetingDate } from "@/lib/format";
import { getOwnerToken } from "@/lib/owner-tokens";
import type {
  MeetingDetailDTO,
  MockMeeting,
  PersistedTranscriptItem,
} from "@/types/meeting";

interface PersistedMeetingLoaderProps {
  meetingId: string;
  mode: "live" | "notes";
}

type LoaderState =
  | { kind: "loading" }
  | { kind: "ready"; meeting: MockMeeting }
  | { kind: "error"; status: number; message: string };

function findTranscriptLineForTimestamp(
  transcript: PersistedTranscriptItem[],
  timestampMs: number
): PersistedTranscriptItem | undefined {
  if (transcript.length === 0 || !Number.isFinite(timestampMs)) {
    return undefined;
  }

  const exactMatch = transcript.find((line) => line.startMs === timestampMs);
  if (exactMatch) return exactMatch;

  const rangeMatch = transcript.find(
    (line) => timestampMs >= line.startMs && timestampMs <= line.endMs
  );
  if (rangeMatch) return rangeMatch;

  let closest = transcript[0];
  let bestDistance = Math.abs(closest.startMs - timestampMs);
  for (let i = 1; i < transcript.length; i++) {
    const distance = Math.abs(transcript[i].startMs - timestampMs);
    if (distance < bestDistance) {
      closest = transcript[i];
      bestDistance = distance;
    }
  }
  return closest;
}

function detailToViewModel(detail: MeetingDetailDTO): MockMeeting {
  const transcript = detail.transcript ?? [];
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
    takeaways: detail.keyTakeaways ?? [],
    decisions: (detail.decisions ?? []).map((decision) => {
      const matched = findTranscriptLineForTimestamp(
        transcript,
        decision.timestampMs
      );
      return {
        id: decision.id,
        text: decision.text,
        timestampSec: Math.floor(decision.timestampMs / 1000),
        timestampMs: decision.timestampMs,
        transcriptId: matched?.id,
      };
    }),
    actionItems: (detail.actionItems ?? []).map((item) => {
      const matched = findTranscriptLineForTimestamp(
        transcript,
        item.timestampMs
      );
      return {
        id: item.id,
        task: item.task,
        owner: item.owner,
        completed: item.completed,
        timestampSec: Math.floor(item.timestampMs / 1000),
        timestampMs: item.timestampMs,
        transcriptId: matched?.id,
      };
    }),
    highlights: [],
    transcript: transcript.map((item) => ({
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
  const [notesGeneration, setNotesGeneration] = useState<NotesGenerationState>({
    kind: "idle",
  });

  const isMountedRef = useRef(true);
  const autoFinalizeAttemptedForRef = useRef<string | null>(null);
  const inFlightFinalizeRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const finalizeNotes = useCallback(async () => {
    if (inFlightFinalizeRef.current) return;

    const ownerToken = getOwnerToken(meetingId)?.trim() ?? "";
    if (!ownerToken) {
      setNotesGeneration({
        kind: "error",
        message:
          "You can only generate meeting notes from the browser that created this meeting.",
      });
      return;
    }

    inFlightFinalizeRef.current = true;
    setNotesGeneration({ kind: "generating" });

    try {
      const response = await fetch(`/api/meetings/${meetingId}/finalize`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ownerToken }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        meeting?: MeetingDetailDTO;
        error?: string;
      };

      if (!isMountedRef.current) return;

      if (!response.ok || !data.meeting) {
        setNotesGeneration({
          kind: "error",
          message:
            data.error ??
            "Could not generate meeting notes right now. Please retry.",
        });
        return;
      }

      setState({
        kind: "ready",
        meeting: detailToViewModel(data.meeting),
      });
      setNotesGeneration({ kind: "idle" });
    } catch {
      if (!isMountedRef.current) return;
      setNotesGeneration({
        kind: "error",
        message: "Network error while generating meeting notes. Please retry.",
      });
    } finally {
      inFlightFinalizeRef.current = false;
    }
  }, [meetingId]);

  const loadMeeting = useCallback(async () => {
    setState({ kind: "loading" });
    setNotesGeneration({ kind: "idle" });
    try {
      const response = await fetch(`/api/meetings/${meetingId}`, {
        cache: "no-store",
      });
      const data = (await response.json().catch(() => ({}))) as {
        meeting?: MeetingDetailDTO;
        error?: string;
      };

      if (!isMountedRef.current) return;

      if (!response.ok || !data.meeting) {
        setState({
          kind: "error",
          status: response.status,
          message: data.error ?? "Unable to load this meeting record.",
        });
        return;
      }

      const detail = data.meeting;
      setState({
        kind: "ready",
        meeting: detailToViewModel(detail),
      });

      const needsFinalization =
        mode === "notes" &&
        detail.transcript.length > 0 &&
        detail.summary === null &&
        detail.status !== "ready";

      if (
        needsFinalization &&
        autoFinalizeAttemptedForRef.current !== meetingId
      ) {
        autoFinalizeAttemptedForRef.current = meetingId;
        void finalizeNotes();
      }
    } catch {
      if (!isMountedRef.current) return;
      setState({
        kind: "error",
        status: 0,
        message: "Network error while loading this meeting.",
      });
    }
  }, [finalizeNotes, meetingId, mode]);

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

  return (
    <PostMeetingNotes
      meeting={state.meeting}
      isPersisted
      notesGeneration={notesGeneration}
      onRetryFinalize={() => void finalizeNotes()}
    />
  );
}
