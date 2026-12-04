export type MeetingLanguageMode =
  | "auto"
  | "hinglish"
  | "en"
  | "hi"
  | "ta"
  | "te";

export interface LanguageOption {
  id: MeetingLanguageMode;
  label: string;
  shortLabel: string;
  description: string;
  assemblyAiSupported: boolean;
  assemblyAiLanguageCodes: string[];
  unsupportedReason?: string;
}

export const LANGUAGE_OPTIONS: readonly LanguageOption[] = [
  {
    id: "auto",
    label: "Auto-detect",
    shortLabel: "Auto-detect",
    description:
      "Automatically detects spoken languages across AssemblyAI’s 32 supported streaming languages.",
    assemblyAiSupported: true,
    assemblyAiLanguageCodes: [],
  },
  {
    id: "hinglish",
    label: "Hindi + English (Hinglish)",
    shortLabel: "Hinglish (HI + EN)",
    description:
      "Steers real-time transcription for natural Hindi and English code-switching.",
    assemblyAiSupported: true,
    assemblyAiLanguageCodes: ["en", "hi"],
  },
  {
    id: "en",
    label: "English",
    shortLabel: "English",
    description: "Steers real-time transcription toward English speech.",
    assemblyAiSupported: true,
    assemblyAiLanguageCodes: ["en"],
  },
  {
    id: "hi",
    label: "Hindi",
    shortLabel: "Hindi",
    description: "Steers real-time transcription toward Hindi speech.",
    assemblyAiSupported: true,
    assemblyAiLanguageCodes: ["hi"],
  },
  {
    id: "ta",
    label: "Tamil",
    shortLabel: "Tamil",
    description:
      "Not currently supported by AssemblyAI Streaming v3 (assemblyai-stt-3-7-realtime).",
    assemblyAiSupported: false,
    assemblyAiLanguageCodes: [],
    unsupportedReason:
      "Tamil is not supported by AssemblyAI Streaming v3 (assemblyai-stt-3-7-realtime). Choose Auto-detect, Hindi + English (Hinglish), English, or Hindi to start live transcription.",
  },
  {
    id: "te",
    label: "Telugu",
    shortLabel: "Telugu",
    description:
      "Not currently supported by AssemblyAI Streaming v3 (assemblyai-stt-3-7-realtime).",
    assemblyAiSupported: false,
    assemblyAiLanguageCodes: [],
    unsupportedReason:
      "Telugu is not supported by AssemblyAI Streaming v3 (assemblyai-stt-3-7-realtime). Choose Auto-detect, Hindi + English (Hinglish), English, or Hindi to start live transcription.",
  },
] as const;

const VALID_LANGUAGE_MODES = new Set<string>(LANGUAGE_OPTIONS.map((o) => o.id));

const DETECTED_LANGUAGE_NAMES: Record<string, string> = {
  en: "English",
  hi: "Hindi",
  es: "Spanish",
  fr: "French",
  de: "German",
  it: "Italian",
  pt: "Portuguese",
  ja: "Japanese",
  ko: "Korean",
  zh: "Mandarin",
  ar: "Arabic",
  ur: "Urdu",
  mr: "Marathi",
  ta: "Tamil",
  te: "Telugu",
  multi: "Multilingual",
};

export function isValidLanguageMode(value: unknown): value is MeetingLanguageMode {
  return typeof value === "string" && VALID_LANGUAGE_MODES.has(value);
}

export function getLanguageOption(mode?: MeetingLanguageMode): LanguageOption {
  const found = LANGUAGE_OPTIONS.find((item) => item.id === mode);
  return found ?? LANGUAGE_OPTIONS[0];
}

export function formatLanguageModeLabel(mode?: MeetingLanguageMode): string {
  return getLanguageOption(mode).label;
}

export function formatDetectedLanguageLabel(code?: string | null): string | null {
  if (typeof code !== "string") return null;
  const normalized = code.trim().toLowerCase();
  if (!normalized) return null;
  return DETECTED_LANGUAGE_NAMES[normalized] ?? normalized.toUpperCase();
}
