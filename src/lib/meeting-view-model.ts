import { formatMeetingDate } from "@/lib/format";
import {
  applySpeakerMappingsToText,
  DIARIZED_SPEAKER_LABELS,
  resolveSpeakerDisplayName,
  sanitizeSpeakerMappings,
  UNCERTAIN_SPEAKER_LABEL,
} from "@/lib/speakers";
import type {
  MeetingDetailDTO,
  MeetingHighlight,
  MockMeeting,
  PersistedActionItem,
  PersistedDecisionItem,
  PersistedHighlightItem,
  PersistedTranscriptItem,
  SharedMeetingDTO,
} from "@/types/meeting";

export function findTranscriptLineForTimestamp(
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

export function computeDurationSecFromTranscript(
  transcript: PersistedTranscriptItem[]
): number {
  if (!transcript || transcript.length === 0) return 0;
  let maxMs = 0;
  for (const item of transcript) {
    if (
      typeof item.endMs === "number" &&
      Number.isFinite(item.endMs) &&
      item.endMs > maxMs
    ) {
      maxMs = item.endMs;
    } else if (
      typeof item.startMs === "number" &&
      Number.isFinite(item.startMs) &&
      item.startMs > maxMs
    ) {
      maxMs = item.startMs;
    }
  }
  return maxMs > 0 ? Math.floor(maxMs / 1000) : 0;
}

export function associateHighlightsWithTranscript(
  highlights: PersistedHighlightItem[],
  transcript: PersistedTranscriptItem[]
): PersistedHighlightItem[] {
  if (!Array.isArray(highlights) || highlights.length === 0) {
    return [];
  }

  return highlights.map((hl) => {
    const directMatch =
      typeof hl.transcriptId === "string" && hl.transcriptId.trim().length > 0
        ? transcript.find((line) => line.id === hl.transcriptId)
        : undefined;
    const matched =
      directMatch ?? findTranscriptLineForTimestamp(transcript, hl.timestampMs);

    return {
      id: hl.id,
      timestampMs: hl.timestampMs,
      transcriptId: matched?.id ?? null,
      createdAt: hl.createdAt,
    };
  });
}

export function mapPersistedSections(
  transcript: PersistedTranscriptItem[],
  decisions: PersistedDecisionItem[],
  actionItems: PersistedActionItem[],
  rawSpeakerMappings?: Record<string, string>,
  rawHighlights?: PersistedHighlightItem[]
) {
  const speakerMappings = sanitizeSpeakerMappings(rawSpeakerMappings);
  const reconciledHighlights = associateHighlightsWithTranscript(
    Array.isArray(rawHighlights) ? rawHighlights : [],
    transcript
  );
  const highlightedTranscriptIds = new Set(
    reconciledHighlights
      .map((item) => item.transcriptId)
      .filter((value): value is string => typeof value === "string")
  );
  const transcriptById = new Map(transcript.map((item) => [item.id, item]));

  const highlights: MeetingHighlight[] = reconciledHighlights.map((hl) => {
    const matched = hl.transcriptId
      ? transcriptById.get(hl.transcriptId)
      : undefined;
    const speakerLabel = matched?.speaker
      ? resolveSpeakerDisplayName(matched.speaker, speakerMappings)
      : "Bookmarked Moment";

    return {
      id: hl.id,
      timestampSec: Math.max(0, Math.floor(hl.timestampMs / 1000)),
      timestampMs: hl.timestampMs,
      transcriptId: matched?.id ?? null,
      createdAt: hl.createdAt,
      speaker: speakerLabel,
      text:
        matched?.text ??
        "Bookmarked during live capture (no finalized transcript line recorded near this timestamp).",
    };
  });

  const speakers = DIARIZED_SPEAKER_LABELS.filter((label) =>
    Boolean(speakerMappings[label])
  ).map((label) => ({
    label,
    displayName: speakerMappings[label],
  }));

  return {
    speakerMappings,
    speakers,
    highlights,
    decisions: decisions.map((decision) => {
      const matched = findTranscriptLineForTimestamp(
        transcript,
        decision.timestampMs
      );
      return {
        id: decision.id,
        text: applySpeakerMappingsToText(decision.text, speakerMappings),
        timestampSec: Math.floor(decision.timestampMs / 1000),
        timestampMs: decision.timestampMs,
        transcriptId: matched?.id,
      };
    }),
    actionItems: actionItems.map((item) => {
      const matched = findTranscriptLineForTimestamp(
        transcript,
        item.timestampMs
      );
      const displayOwner = applySpeakerMappingsToText(
        resolveSpeakerDisplayName(item.owner, speakerMappings),
        speakerMappings
      );
      return {
        id: item.id,
        task: item.task,
        owner: displayOwner,
        completed: item.completed,
        timestampSec: Math.floor(item.timestampMs / 1000),
        timestampMs: item.timestampMs,
        transcriptId: matched?.id,
      };
    }),
    transcript: transcript.map((item) => {
      const speaker = item.speaker || UNCERTAIN_SPEAKER_LABEL;
      const mappedName = speakerMappings[speaker]?.trim();
      const speakerUncertain =
        item.speakerUncertain === true || speaker === UNCERTAIN_SPEAKER_LABEL;
      return {
        id: item.id,
        speaker,
        ...(mappedName ? { speakerName: mappedName } : {}),
        ...(speakerUncertain ? { speakerUncertain: true } : {}),
        ...(typeof item.speakerConfidence === "number"
          ? { speakerConfidence: item.speakerConfidence }
          : {}),
        text: item.text,
        timestampSec: Math.floor(item.startMs / 1000),
        startMs: item.startMs,
        endMs: item.endMs,
        ...(highlightedTranscriptIds.has(item.id)
          ? { isHighlighted: true }
          : {}),
      };
    }),
  };
}

export function detailToViewModel(detail: MeetingDetailDTO): MockMeeting {
  const transcript = detail.transcript ?? [];
  const mapped = mapPersistedSections(
    transcript,
    detail.decisions ?? [],
    detail.actionItems ?? [],
    detail.speakerMappings,
    detail.highlights ?? []
  );

  return {
    id: detail.id,
    shareToken: detail.shareToken ?? undefined,
    isShared: detail.isShared,
    title: detail.title,
    dateLabel: formatMeetingDate(detail.createdAt),
    durationSec: computeDurationSecFromTranscript(transcript),
    sourceMode: detail.sourceMode,
    languageMode: detail.languageMode ?? "auto",
    detectedLanguage: detail.detectedLanguage ?? null,
    status: detail.status,
    speakers: mapped.speakers,
    speakerMappings: mapped.speakerMappings,
    summary: detail.summary ?? "",
    takeaways: detail.keyTakeaways ?? [],
    decisions: mapped.decisions,
    actionItems: mapped.actionItems,
    highlights: mapped.highlights,
    transcript: mapped.transcript,
  };
}

export function mockToSharedMeetingDTO(mock: MockMeeting): SharedMeetingDTO {
  return {
    title: mock.title,
    dateLabel: mock.dateLabel,
    durationSec: mock.durationSec,
    speakers: mock.speakers.map((s) => ({
      label: s.label,
      displayName: s.displayName,
    })),
    summary: mock.summary,
    takeaways: [...mock.takeaways],
    decisions: mock.decisions.map((d) => ({
      id: d.id,
      text: d.text,
      timestampSec: d.timestampSec,
      timestampMs: d.timestampMs,
      transcriptId: d.transcriptId,
    })),
    actionItems: mock.actionItems.map((a) => ({
      id: a.id,
      task: a.task,
      owner: a.owner,
      completed: a.completed,
      timestampSec: a.timestampSec,
      timestampMs: a.timestampMs,
      transcriptId: a.transcriptId,
    })),
    highlights: mock.highlights.map((h) => ({
      id: h.id,
      timestampSec: h.timestampSec,
      speaker: h.speaker,
      text: h.text,
    })),
    transcript: mock.transcript.map((line) => ({
      id: line.id,
      speaker: line.speaker,
      speakerName: line.speakerName,
      text: line.text,
      timestampSec: line.timestampSec,
      startMs: line.startMs,
      endMs: line.endMs,
      isHighlighted: line.isHighlighted,
    })),
  };
}
