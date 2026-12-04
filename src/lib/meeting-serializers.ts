import type { MeetingDbDocument } from "@/lib/mongodb";
import { sanitizeSpeakerMappings } from "@/lib/speakers";
import type { MeetingCardDTO, MeetingDetailDTO } from "@/types/meeting";

type CardSourceDoc = Omit<MeetingDbDocument, "ownerToken" | "transcript">;
type DetailSourceDoc = Omit<MeetingDbDocument, "ownerToken">;

function toIsoString(value: Date | string): string {
  return value instanceof Date
    ? value.toISOString()
    : new Date(value).toISOString();
}

export function toMeetingCardDTO(doc: CardSourceDoc): MeetingCardDTO {
  const decisions = doc.decisions ?? [];
  const actionItems = doc.actionItems ?? [];

  return {
    id: doc._id.toHexString(),
    title: doc.title,
    sourceMode: doc.sourceMode,
    languageMode: doc.languageMode ?? "auto",
    detectedLanguage: doc.detectedLanguage ?? null,
    status: doc.status,
    consentConfirmedAt: toIsoString(doc.consentConfirmedAt),
    createdAt: toIsoString(doc.createdAt),
    updatedAt: toIsoString(doc.updatedAt),
    summary: doc.summary ?? null,
    decisionsCount: decisions.length,
    actionItemsCount: actionItems.length,
    openActionItemsCount: actionItems.filter((item) => !item.completed).length,
    isShared: Boolean(doc.isShared),
    shareToken: doc.shareToken ?? null,
  };
}

export function toMeetingDetailDTO(doc: DetailSourceDoc): MeetingDetailDTO {
  return {
    id: doc._id.toHexString(),
    title: doc.title,
    sourceMode: doc.sourceMode,
    languageMode: doc.languageMode ?? "auto",
    detectedLanguage: doc.detectedLanguage ?? null,
    status: doc.status,
    consentConfirmedAt: toIsoString(doc.consentConfirmedAt),
    createdAt: toIsoString(doc.createdAt),
    updatedAt: toIsoString(doc.updatedAt),
    transcript: doc.transcript ?? [],
    highlights: Array.isArray(doc.highlights) ? doc.highlights : [],
    speakerMappings: sanitizeSpeakerMappings(doc.speakerMappings),
    summary: doc.summary ?? null,
    keyTakeaways: Array.isArray(doc.keyTakeaways) ? doc.keyTakeaways : [],
    decisions: doc.decisions ?? [],
    actionItems: doc.actionItems ?? [],
    isShared: Boolean(doc.isShared),
    shareToken: doc.shareToken ?? null,
  };
}
