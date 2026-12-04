import { formatMeetingDate } from "@/lib/format";
import {
  computeDurationSecFromTranscript,
  mapPersistedSections,
} from "@/lib/meeting-view-model";
import { getMeetingsCollection, isMongoConfigured } from "@/lib/mongodb";
import type {
  PersistedActionItem,
  PersistedDecisionItem,
  PersistedHighlightItem,
  PersistedTranscriptItem,
  SharedMeetingDTO,
} from "@/types/meeting";

interface SharedMeetingProjection {
  title: string;
  createdAt: Date;
  transcript?: PersistedTranscriptItem[];
  highlights?: PersistedHighlightItem[];
  speakerMappings?: Record<string, string>;
  summary?: string | null;
  keyTakeaways?: string[];
  decisions?: PersistedDecisionItem[];
  actionItems?: PersistedActionItem[];
}

export async function getSharedMeetingByToken(
  token: string
): Promise<SharedMeetingDTO | null> {
  const trimmedToken = token.trim();
  if (!trimmedToken || !isMongoConfigured()) {
    return null;
  }

  try {
    const collection = await getMeetingsCollection();
    const doc = (await collection.findOne(
      {
        isShared: true,
        shareToken: trimmedToken,
      },
      {
        projection: {
          _id: 0,
          title: 1,
          createdAt: 1,
          transcript: 1,
          highlights: 1,
          speakerMappings: 1,
          summary: 1,
          keyTakeaways: 1,
          decisions: 1,
          actionItems: 1,
        },
      }
    )) as SharedMeetingProjection | null;

    if (!doc) {
      return null;
    }

    const transcript = Array.isArray(doc.transcript) ? doc.transcript : [];
    const mapped = mapPersistedSections(
      transcript,
      Array.isArray(doc.decisions) ? doc.decisions : [],
      Array.isArray(doc.actionItems) ? doc.actionItems : [],
      doc.speakerMappings,
      Array.isArray(doc.highlights) ? doc.highlights : []
    );

    return {
      title: doc.title,
      dateLabel: formatMeetingDate(
        doc.createdAt instanceof Date
          ? doc.createdAt.toISOString()
          : String(doc.createdAt)
      ),
      durationSec: computeDurationSecFromTranscript(transcript),
      speakers: mapped.speakers,
      summary: doc.summary ?? "",
      takeaways: Array.isArray(doc.keyTakeaways) ? doc.keyTakeaways : [],
      decisions: mapped.decisions,
      actionItems: mapped.actionItems,
      highlights: mapped.highlights,
      transcript: mapped.transcript,
    };
  } catch {
    console.error("Failed to fetch shared meeting from MongoDB.");
    return null;
  }
}
