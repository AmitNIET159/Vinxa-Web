export type AudioSourceMode = "tab_and_mic" | "mic_only";

export type MeetingStatus = "recording" | "processing" | "completed";

export type SignalKind = "decision" | "action_item" | "question";

export interface MeetingHighlight {
  id: string;
  timestampSec: number;
  speaker: "Speaker 1" | "Speaker 2";
  text: string;
}

export interface PersistedTranscriptItem {
  id: string;
  speaker: string;
  text: string;
  startMs: number;
  endMs: number;
}

export interface TranscriptLine {
  id: string;
  speaker: "Speaker 1" | "Speaker 2";
  speakerName?: string;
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

export interface MeetingDecision {
  id: string;
  text: string;
  timestampSec: number;
  transcriptId: string;
}

export interface MeetingActionItem {
  id: string;
  task: string;
  owner: string;
  speaker: "Speaker 1" | "Speaker 2";
  completed: boolean;
  timestampSec: number;
  transcriptId: string;
}

export interface MockMeeting {
  id: string;
  shareToken?: string;
  isShared: boolean;
  title: string;
  dateLabel: string;
  durationSec: number;
  sourceMode: AudioSourceMode;
  status: MeetingStatus;
  speakers: Array<{ label: "Speaker 1" | "Speaker 2"; displayName: string }>;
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
  status: MeetingStatus;
  consentConfirmedAt: string;
  createdAt: string;
  updatedAt: string;
  transcript: PersistedTranscriptItem[];
  summary: string | null;
  decisions: MeetingDecision[];
  actionItems: MeetingActionItem[];
  isShared: boolean;
  shareToken: string | null;
}
