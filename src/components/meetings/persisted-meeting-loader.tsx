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
import { detailToViewModel } from "@/lib/meeting-view-model";
import { getOwnerToken } from "@/lib/owner-tokens";
import { UNCERTAIN_SPEAKER_LABEL } from "@/lib/speakers";
import type { MeetingDetailDTO, MockMeeting } from "@/types/meeting";

interface PersistedMeetingLoaderProps {
  meetingId: string;
  mode: "live" | "notes";
}

type LoaderState =
  | { kind: "loading" }
  | { kind: "ready"; meeting: MockMeeting }
  | { kind: "error"; status: number; message: string };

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

  const handleShareStateChange = useCallback(
    (isShared: boolean, shareToken: string | null) => {
      setState((prev) => {
        if (prev.kind !== "ready") return prev;
        return {
          kind: "ready",
          meeting: {
            ...prev.meeting,
            isShared,
            shareToken: shareToken ?? undefined,
          },
        };
      });
    },
    []
  );

  const handleSaveSpeakerMappings = useCallback(
    async (
      nextMappings: Record<string, string>
    ): Promise<{ ok: boolean; error?: string }> => {
      const ownerToken = getOwnerToken(meetingId)?.trim() ?? "";
      if (!ownerToken) {
        return {
          ok: false,
          error:
            "You can only update speaker names from the browser that created this meeting.",
        };
      }

      try {
        const patchRes = await fetch(`/api/meetings/${meetingId}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            ownerToken,
            speakerMappings: nextMappings,
          }),
        });

        const patchData = (await patchRes.json().catch(() => ({}))) as {
          meeting?: MeetingDetailDTO;
          error?: string;
        };

        if (!isMountedRef.current) {
          return { ok: true };
        }

        if (patchRes.status === 403) {
          return {
            ok: false,
            error:
              "You can only update speaker names from the browser that created this meeting.",
          };
        }

        if (!patchRes.ok || !patchData.meeting) {
          return {
            ok: false,
            error: patchData.error ?? "Unable to save speaker names.",
          };
        }

        const updatedDetail = patchData.meeting;
        setState({
          kind: "ready",
          meeting: detailToViewModel(updatedDetail),
        });

        if (
          updatedDetail.transcript.length > 0 &&
          (updatedDetail.status === "ready" || updatedDetail.summary !== null)
        ) {
          const finRes = await fetch(`/api/meetings/${meetingId}/finalize`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              ownerToken,
              refreshSpeakerMappings: true,
            }),
          });

          const finData = (await finRes.json().catch(() => ({}))) as {
            meeting?: MeetingDetailDTO;
            error?: string;
          };

          if (!isMountedRef.current) {
            return { ok: true };
          }

          if (!finRes.ok || !finData.meeting) {
            return {
              ok: false,
              error:
                finData.error ??
                "Speaker names were saved, but AI notes could not refresh right now.",
            };
          }

          setState({
            kind: "ready",
            meeting: detailToViewModel(finData.meeting),
          });
        }

        return { ok: true };
      } catch {
        return {
          ok: false,
          error: "Network error while saving speaker names.",
        };
      }
    },
    [meetingId]
  );

  const handleUpdateTranscriptSpeaker = useCallback(
    async (
      lineId: string,
      nextSpeaker: string
    ): Promise<{ ok: boolean; error?: string }> => {
      if (state.kind !== "ready") {
        return { ok: false, error: "Meeting is not loaded yet." };
      }

      const ownerToken = getOwnerToken(meetingId)?.trim() ?? "";
      if (!ownerToken) {
        return {
          ok: false,
          error:
            "You can only reassign speaker labels from the browser that created this meeting.",
        };
      }

      const normalizedNextSpeaker = nextSpeaker.trim();
      const updatedTranscript = state.meeting.transcript.map((item) => {
        const isTarget = item.id === lineId;
        const speaker = isTarget
          ? normalizedNextSpeaker
          : item.speaker || UNCERTAIN_SPEAKER_LABEL;
        const keepUncertain = isTarget
          ? normalizedNextSpeaker === UNCERTAIN_SPEAKER_LABEL
          : Boolean(item.speakerUncertain);

        return {
          id: item.id,
          speaker,
          ...(keepUncertain ? { speakerUncertain: true } : {}),
          ...(typeof item.speakerConfidence === "number"
            ? { speakerConfidence: item.speakerConfidence }
            : {}),
          text: item.text,
          startMs: item.startMs ?? item.timestampSec * 1000,
          endMs: item.endMs ?? item.timestampSec * 1000,
        };
      });

      try {
        const patchRes = await fetch(`/api/meetings/${meetingId}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            ownerToken,
            transcript: updatedTranscript,
          }),
        });

        const patchData = (await patchRes.json().catch(() => ({}))) as {
          meeting?: MeetingDetailDTO;
          error?: string;
        };

        if (!isMountedRef.current) {
          return { ok: true };
        }

        if (patchRes.status === 403) {
          return {
            ok: false,
            error:
              "You can only reassign speaker labels from the browser that created this meeting.",
          };
        }

        if (!patchRes.ok || !patchData.meeting) {
          return {
            ok: false,
            error: patchData.error ?? "Unable to update transcript speaker.",
          };
        }

        setState({
          kind: "ready",
          meeting: detailToViewModel(patchData.meeting),
        });

        return { ok: true };
      } catch {
        return {
          ok: false,
          error: "Network error while updating speaker label.",
        };
      }
    },
    [meetingId, state]
  );

  const handleDeleteHighlight = useCallback(
    async (highlightId: string): Promise<{ ok: boolean; error?: string }> => {
      if (state.kind !== "ready") {
        return { ok: false, error: "Meeting is not loaded yet." };
      }

      const ownerToken = getOwnerToken(meetingId)?.trim() ?? "";
      if (!ownerToken) {
        return {
          ok: false,
          error:
            "You can only delete highlights from the browser that created this meeting.",
        };
      }

      const remaining = state.meeting.highlights
        .filter((item) => item.id !== highlightId)
        .map((item) => ({
          id: item.id,
          timestampMs: item.timestampMs ?? item.timestampSec * 1000,
          transcriptId: item.transcriptId ?? null,
          createdAt: item.createdAt ?? new Date().toISOString(),
        }));

      try {
        const patchRes = await fetch(`/api/meetings/${meetingId}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            ownerToken,
            highlights: remaining,
          }),
        });

        const patchData = (await patchRes.json().catch(() => ({}))) as {
          meeting?: MeetingDetailDTO;
          error?: string;
        };

        if (!isMountedRef.current) {
          return { ok: true };
        }

        if (patchRes.status === 403) {
          return {
            ok: false,
            error:
              "You can only delete highlights from the browser that created this meeting.",
          };
        }

        if (!patchRes.ok || !patchData.meeting) {
          return {
            ok: false,
            error: patchData.error ?? "Unable to delete highlight.",
          };
        }

        setState({
          kind: "ready",
          meeting: detailToViewModel(patchData.meeting),
        });

        return { ok: true };
      } catch {
        return {
          ok: false,
          error: "Network error while deleting highlight.",
        };
      }
    },
    [meetingId, state]
  );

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
      onShareStateChange={handleShareStateChange}
      onSaveSpeakerMappings={handleSaveSpeakerMappings}
      onUpdateTranscriptSpeaker={handleUpdateTranscriptSpeaker}
      onDeleteHighlight={handleDeleteHighlight}
    />
  );
}
