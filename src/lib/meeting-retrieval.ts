import { findTranscriptLineForTimestamp } from "@/lib/meeting-view-model";
import {
  applySpeakerMappingsToText,
  resolveSpeakerDisplayName,
  sanitizeSpeakerMappings,
} from "@/lib/speakers";
import type {
  PersistedActionItem,
  PersistedDecisionItem,
  PersistedTranscriptItem,
} from "@/types/meeting";

export interface OwnedMeetingSearchSource {
  id: string;
  title: string;
  transcript: PersistedTranscriptItem[];
  speakerMappings?: Record<string, string>;
  decisions: PersistedDecisionItem[];
  actionItems: PersistedActionItem[];
}

export interface RetrievedMeetingEvidence {
  evidenceId: string;
  kind: "decision" | "action_item" | "transcript";
  meetingId: string;
  meetingTitle: string;
  transcriptId: string | null;
  timestampMs: number;
  timestampSec: number;
  speaker: string;
  quote: string;
  score: number;
}

const STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "are",
  "was",
  "were",
  "what",
  "when",
  "where",
  "which",
  "who",
  "whom",
  "why",
  "how",
  "did",
  "does",
  "have",
  "has",
  "had",
  "about",
  "with",
  "from",
  "that",
  "this",
  "these",
  "those",
  "into",
  "your",
  "our",
  "you",
  "they",
  "them",
  "there",
  "here",
  "can",
  "could",
  "would",
  "should",
  "will",
  "shall",
  "all",
  "any",
  "some",
  "been",
  "being",
  "not",
  "but",
  "than",
  "then",
  "too",
  "very",
  "just",
  "meeting",
  "meetings",
  "kya",
  "hai",
  "hain",
  "mein",
  "hum",
  "aap",
  "tha",
  "thee",
]);

export function extractSearchKeywords(query: string): string[] {
  const matches = query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const unique: string[] = [];
  const seen = new Set<string>();

  for (const raw of matches) {
    const token = raw.trim();
    if (token.length < 2 || STOPWORDS.has(token) || seen.has(token)) {
      continue;
    }
    seen.add(token);
    unique.push(token);
  }

  return unique;
}

function scoreKeywordOverlap(haystackText: string, keywords: string[]): number {
  const haystackTokens =
    haystackText.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  if (haystackTokens.length === 0) return 0;

  let hits = 0;
  for (const kw of keywords) {
    const matched = haystackTokens.some(
      (word) =>
        word === kw ||
        (kw.length >= 4 && (word.startsWith(kw) || kw.startsWith(word)))
    );
    if (matched) {
      hits += 1;
    }
  }
  return hits;
}

/**
 * Pure keyword retrieval over owned meetings' decisions, action items, and transcript lines.
 * Returns empty array when no verified evidence matches query keywords.
 */
export function retrieveEvidenceFromOwnedMeetings(
  question: string,
  meetings: OwnedMeetingSearchSource[],
  maxResults = 12
): RetrievedMeetingEvidence[] {
  const keywords = extractSearchKeywords(question);
  if (keywords.length === 0 || meetings.length === 0) {
    return [];
  }

  const candidates: RetrievedMeetingEvidence[] = [];

  for (const meeting of meetings) {
    const speakerMappings = sanitizeSpeakerMappings(meeting.speakerMappings);
    const transcript = Array.isArray(meeting.transcript) ? meeting.transcript : [];
    const transcriptById = new Map(transcript.map((line) => [line.id, line]));

    // 1. Score Decisions (mapped to nearest source transcript line for jumping)
    for (const decision of meeting.decisions ?? []) {
      const mappedText = applySpeakerMappingsToText(
        decision.text,
        speakerMappings
      );
      const linkedLine = findTranscriptLineForTimestamp(
        transcript,
        decision.timestampMs
      );
      const searchText = `${meeting.title} decision ${mappedText} ${linkedLine?.text ?? ""}`;
      const hits = scoreKeywordOverlap(searchText, keywords);
      if (hits === 0) continue;

      candidates.push({
        evidenceId: `${meeting.id}:dec:${decision.id}`,
        kind: "decision",
        meetingId: meeting.id,
        meetingTitle: meeting.title,
        transcriptId: linkedLine?.id ?? null,
        timestampMs: decision.timestampMs,
        timestampSec: Math.max(0, Math.floor(decision.timestampMs / 1000)),
        speaker: linkedLine
          ? resolveSpeakerDisplayName(linkedLine.speaker, speakerMappings)
          : "Decision",
        quote: mappedText,
        score: hits * 3 + (hits === keywords.length ? 2 : 0),
      });
    }

    // 2. Score Action Items
    for (const item of meeting.actionItems ?? []) {
      const ownerDisplay = applySpeakerMappingsToText(
        resolveSpeakerDisplayName(item.owner, speakerMappings),
        speakerMappings
      );
      const linkedLine = findTranscriptLineForTimestamp(
        transcript,
        item.timestampMs
      );
      const quote = `${item.task} (Owner: ${ownerDisplay}${item.completed ? ", Completed" : ", Open"})`;
      const searchText = `${meeting.title} action ${item.task} ${ownerDisplay} ${linkedLine?.text ?? ""}`;
      const hits = scoreKeywordOverlap(searchText, keywords);
      if (hits === 0) continue;

      candidates.push({
        evidenceId: `${meeting.id}:act:${item.id}`,
        kind: "action_item",
        meetingId: meeting.id,
        meetingTitle: meeting.title,
        transcriptId: linkedLine?.id ?? null,
        timestampMs: item.timestampMs,
        timestampSec: Math.max(0, Math.floor(item.timestampMs / 1000)),
        speaker: ownerDisplay,
        quote,
        score: hits * 2.5 + (hits === keywords.length ? 1.5 : 0),
      });
    }

    // 3. Score Finalized Transcript Lines
    for (const line of transcript) {
      const resolvedSpeaker = resolveSpeakerDisplayName(
        line.speaker,
        speakerMappings
      );
      const searchText = `${meeting.title} ${resolvedSpeaker} ${line.text}`;
      const hits = scoreKeywordOverlap(searchText, keywords);
      if (hits === 0) continue;

      const resolvedLine = transcriptById.get(line.id) ?? line;
      candidates.push({
        evidenceId: `${meeting.id}:tr:${line.id}`,
        kind: "transcript",
        meetingId: meeting.id,
        meetingTitle: meeting.title,
        transcriptId: resolvedLine.id,
        timestampMs: resolvedLine.startMs,
        timestampSec: Math.max(0, Math.floor(resolvedLine.startMs / 1000)),
        speaker: resolvedSpeaker,
        quote: resolvedLine.text,
        score: hits * 2 + (hits === keywords.length ? 1 : 0),
      });
    }
  }

  // Deduplicate by (meetingId + transcriptId + quote) while keeping highest score.
  candidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.timestampMs - a.timestampMs;
  });

  const selected: RetrievedMeetingEvidence[] = [];
  const seenKeys = new Set<string>();
  for (const item of candidates) {
    const dedupKey = `${item.meetingId}:${item.kind}:${item.transcriptId ?? item.timestampMs}:${item.quote}`;
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);
    selected.push(item);
    if (selected.length >= maxResults) break;
  }

  return selected;
}
