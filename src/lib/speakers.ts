export const DIARIZED_SPEAKER_LABELS = [
  "Speaker A",
  "Speaker B",
  "Speaker C",
  "Speaker D",
] as const;

export type DiarizedSpeakerLabel = (typeof DIARIZED_SPEAKER_LABELS)[number];

export const UNCERTAIN_SPEAKER_LABEL = "UNKNOWN";
export const SPEAKER_UNCERTAIN_DISPLAY = "Speaker uncertain";
export const OVERLAPPING_SPEECH_NOTICE =
  "Overlapping speech — speaker uncertain";
export const MIN_SPEAKER_CONFIDENCE = 0.55;
export const MAX_SPEAKER_NAME_LENGTH = 60;

interface AssemblyAiWordSpeakerLike {
  speaker?: string;
  speaker_label?: string;
}

/**
 * Normalizes AssemblyAI Streaming v3 speaker identifiers into Speaker A–D or UNKNOWN.
 */
export function normalizeDiarizedSpeakerLabel(
  rawLabel?: string | null
): DiarizedSpeakerLabel | typeof UNCERTAIN_SPEAKER_LABEL {
  if (typeof rawLabel !== "string") {
    return UNCERTAIN_SPEAKER_LABEL;
  }

  const trimmed = rawLabel.trim();
  if (!trimmed) {
    return UNCERTAIN_SPEAKER_LABEL;
  }

  const normalized = trimmed.replace(/^speaker\s+/i, "").trim().toUpperCase();
  if (normalized === "A") return "Speaker A";
  if (normalized === "B") return "Speaker B";
  if (normalized === "C") return "Speaker C";
  if (normalized === "D") return "Speaker D";

  return UNCERTAIN_SPEAKER_LABEL;
}

/**
 * Resolves the finalized Turn speaker label and marks PENDING, UNKNOWN, low-confidence,
 * or mixed-word turns as uncertain rather than silently defaulting to Speaker A.
 */
export function resolveTurnSpeakerFromAssemblyAi(
  speakerLabel?: string | null,
  words?: AssemblyAiWordSpeakerLike[],
  speakerConfidence?: number | null
): {
  speaker: DiarizedSpeakerLabel | typeof UNCERTAIN_SPEAKER_LABEL;
  speakerUncertain: boolean;
  speakerConfidence?: number;
} {
  const normalizedConfidence =
    typeof speakerConfidence === "number" &&
    Number.isFinite(speakerConfidence) &&
    speakerConfidence >= 0 &&
    speakerConfidence <= 1
      ? Number(speakerConfidence.toFixed(4))
      : undefined;

  const isLowConfidence =
    normalizedConfidence !== undefined &&
    normalizedConfidence < MIN_SPEAKER_CONFIDENCE;

  const primary = normalizeDiarizedSpeakerLabel(speakerLabel);

  const distinctWordSpeakers = new Set<DiarizedSpeakerLabel>();
  let hasUnknownWord = false;

  if (Array.isArray(words)) {
    for (const word of words) {
      const candidate = word?.speaker ?? word?.speaker_label;
      if (typeof candidate !== "string" || !candidate.trim()) continue;
      const normalized = normalizeDiarizedSpeakerLabel(candidate);
      if (normalized === UNCERTAIN_SPEAKER_LABEL) {
        hasUnknownWord = true;
      } else {
        distinctWordSpeakers.add(normalized);
      }
    }
  }

  const hasOverlappingWordSpeakers = distinctWordSpeakers.size > 1;

  if (primary === UNCERTAIN_SPEAKER_LABEL || isLowConfidence) {
    return {
      speaker: UNCERTAIN_SPEAKER_LABEL,
      speakerUncertain: true,
      ...(normalizedConfidence !== undefined
        ? { speakerConfidence: normalizedConfidence }
        : {}),
    };
  }

  return {
    speaker: primary,
    speakerUncertain: hasOverlappingWordSpeakers || hasUnknownWord,
    ...(normalizedConfidence !== undefined
      ? { speakerConfidence: normalizedConfidence }
      : {}),
  };
}

export function isValidDiarizedSpeakerLabel(
  label: string
): label is DiarizedSpeakerLabel {
  return (DIARIZED_SPEAKER_LABELS as readonly string[]).includes(label);
}

/**
 * Sanitizes caller-provided Speaker A–D display name mappings. Empty names revert to default labels.
 */
export function sanitizeSpeakerMappings(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }

  const cleaned: Record<string, string> = {};
  for (const label of DIARIZED_SPEAKER_LABELS) {
    const candidate = (raw as Record<string, unknown>)[label];
    if (typeof candidate !== "string") continue;
    const trimmed = candidate.trim().slice(0, MAX_SPEAKER_NAME_LENGTH);
    if (trimmed.length > 0) {
      cleaned[label] = trimmed;
    }
  }
  return cleaned;
}

export function resolveSpeakerDisplayName(
  speaker: string,
  speakerMappings?: Record<string, string>,
  fallbackDisplayName?: string
): string {
  const mapped = speakerMappings?.[speaker]?.trim();
  if (mapped) {
    return mapped;
  }

  if (speaker === UNCERTAIN_SPEAKER_LABEL) {
    return SPEAKER_UNCERTAIN_DISPLAY;
  }

  if (fallbackDisplayName?.trim()) {
    return fallbackDisplayName.trim();
  }

  return speaker;
}

/**
 * Replaces generic Speaker A-D labels mentioned inside decisions or owner strings
 * with user-entered display names when mapped.
 */
export function applySpeakerMappingsToText(
  text: string,
  speakerMappings?: Record<string, string>
): string {
  if (!text || !speakerMappings) return text;
  let updated = text;
  for (const label of DIARIZED_SPEAKER_LABELS) {
    const mapped = speakerMappings[label]?.trim();
    if (!mapped) continue;
    const escapedLabel = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    updated = updated.replace(
      new RegExp(`\\b${escapedLabel}\\b`, "gi"),
      mapped
    );
  }
  return updated;
}

export function collectMappableSpeakers(): DiarizedSpeakerLabel[] {
  return [...DIARIZED_SPEAKER_LABELS];
}

export interface SpeakerBadgeTone {
  badgeClass: string;
  dotClass: string;
}

export function getSpeakerBadgeTone(
  speaker: string,
  speakerUncertain?: boolean
): SpeakerBadgeTone {
  if (speaker === UNCERTAIN_SPEAKER_LABEL || speakerUncertain) {
    if (speaker === UNCERTAIN_SPEAKER_LABEL) {
      return {
        badgeClass: "border-dashed border-ink/25 bg-ivory text-ink-muted",
        dotClass: "bg-ink-muted",
      };
    }
  }

  switch (speaker) {
    case "Speaker B":
    case "Speaker 2":
      return {
        badgeClass: "border-aqua/45 bg-aqua/12 text-ink",
        dotClass: "bg-aqua",
      };
    case "Speaker C":
      return {
        badgeClass: "border-ink/20 bg-lime/35 text-ink",
        dotClass: "bg-ink",
      };
    case "Speaker D":
      return {
        badgeClass: "border-ink/25 bg-secondary text-ink",
        dotClass: "bg-ink-muted",
      };
    case "Speaker A":
    case "Speaker 1":
    default:
      return {
        badgeClass: "border-ink/15 bg-ivory text-ink",
        dotClass: "bg-ink",
      };
  }
}
