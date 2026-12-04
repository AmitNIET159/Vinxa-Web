import type { MeetingLanguageMode } from "@/lib/languages";

export type AudioSourceMode = "tab_and_mic" | "mic_only";

export type MeetingStatus = "recording" | "processing" | "ready" | "completed";

export type SignalKind = "decision" | "action_item" | "question";

export interface PersistedHighlightItem {
  id: string;
  timestampMs: number;
  transcriptId: string | null;
  createdAt: string;
}

export interface MeetingHighlight {
  id: string;
  timestampSec: number;
  timestampMs?: number;
  transcriptId?: string | null;
  createdAt?: string;
  speaker: string;
  text: string;
}

export interface PersistedTranscriptItem {
  id: string;
  speaker: string;
  speakerUncertain?: boolean;
  speakerConfidence?: number;
  text: string;
  startMs: number;
  endMs: number;
}

export interface TranscriptLine {
  id: string;
  speaker: string;
  speakerName?: string;
  speakerUncertain?: boolean;
  speakerConfidence?: number;
  text: string;
  timestampSec: number;
  startMs?: number;
  endMs?: number;
  isHighlighted?: boolean;
  signal?: {
    type: SignalKind;
    summary: string;
  };
}

export interface PersistedDecisionItem {
  id: string;
  text: string;
  timestampMs: number;
}

export interface PersistedActionItem {
  id: string;
  task: string;
  owner: string;
  timestampMs: number;
  completed: boolean;
}

export interface MeetingDecision {
  id: string;
  text: string;
  timestampSec: number;
  timestampMs?: number;
  transcriptId?: string;
}

export interface MeetingActionItem {
  id: string;
  task: string;
  owner: string;
  speaker?: "Speaker 1" | "Speaker 2";
  completed: boolean;
  timestampSec: number;
  timestampMs?: number;
  transcriptId?: string;
}

export interface MockMeeting {
  id: string;
  shareToken?: string;
  isShared: boolean;
  title: string;
  dateLabel: string;
  durationSec: number;
  sourceMode: AudioSourceMode;
  languageMode?: MeetingLanguageMode;
  detectedLanguage?: string | null;
  status: MeetingStatus;
  speakers: Array<{ label: string; displayName: string }>;
  speakerMappings?: Record<string, string>;
  summary: string;
  takeaways: string[];
  decisions: MeetingDecision[];
  actionItems: MeetingActionItem[];
  highlights: MeetingHighlight[];
  transcript: TranscriptLine[];
}

export interface MockTranscriptLine {
  id: string;
  speaker: "Speaker 1" | "Speaker 2";
  text: string;
  delaySec: number;
  signal?: {
    type: SignalKind;
    summary: string;
  };
}

export interface MeetingCardDTO {
  id: string;
  title: string;
  sourceMode: AudioSourceMode;
  languageMode?: MeetingLanguageMode;
  detectedLanguage?: string | null;
  status: MeetingStatus;
  consentConfirmedAt: string;
  createdAt: string;
  updatedAt: string;
  summary: string | null;
  decisionsCount: number;
  actionItemsCount: number;
  openActionItemsCount: number;
  isShared: boolean;
  shareToken: string | null;
}

export interface MeetingDetailDTO {
  id: string;
  title: string;
  sourceMode: AudioSourceMode;
  languageMode?: MeetingLanguageMode;
  detectedLanguage?: string | null;
  status: MeetingStatus;
  consentConfirmedAt: string;
  createdAt: string;
  updatedAt: string;
  transcript: PersistedTranscriptItem[];
  highlights: PersistedHighlightItem[];
  speakerMappings?: Record<string, string>;
  summary: string | null;
  keyTakeaways: string[];
  decisions: PersistedDecisionItem[];
  actionItems: PersistedActionItem[];
  isShared: boolean;
  shareToken: string | null;
}

export interface SharedMeetingDTO {
  title: string;
  dateLabel: string;
  durationSec: number;
  speakers: Array<{ label: string; displayName: string }>;
  summary: string;
  takeaways: string[];
  decisions: MeetingDecision[];
  actionItems: Array<{
    id: string;
    task: string;
    owner: string;
    completed: boolean;
    timestampSec: number;
    timestampMs?: number;
    transcriptId?: string;
  }>;
  highlights: MeetingHighlight[];
  transcript: TranscriptLine[];
}
