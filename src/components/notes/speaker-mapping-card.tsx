"use client";

import { useState, type FormEvent } from "react";
import { AlertCircle, Check, Loader2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  collectMappableSpeakers,
  getSpeakerBadgeTone,
  MAX_SPEAKER_NAME_LENGTH,
} from "@/lib/speakers";
import { cn } from "@/lib/utils";
import type { TranscriptLine } from "@/types/meeting";

interface SpeakerMappingCardProps {
  transcript: TranscriptLine[];
  speakerMappings?: Record<string, string>;
  onSaveSpeakerMappings: (
    mappings: Record<string, string>
  ) => Promise<{ ok: boolean; error?: string }>;
}

export function SpeakerMappingCard({
  transcript,
  speakerMappings,
  onSaveSpeakerMappings,
}: SpeakerMappingCardProps) {
  const speakerKeys = collectMappableSpeakers(transcript, speakerMappings);

  const [draftOverrides, setDraftOverrides] = useState<Record<string, string>>(
    {}
  );
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);

  const getValueForSpeaker = (label: string) =>
    label in draftOverrides
      ? draftOverrides[label]
      : (speakerMappings?.[label] ?? "");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSaving) return;

    const payload: Record<string, string> = {};
    for (const label of speakerKeys) {
      const value = getValueForSpeaker(label).trim();
      if (value) {
        payload[label] = value.slice(0, MAX_SPEAKER_NAME_LENGTH);
      }
    }

    setIsSaving(true);
    setErrorMessage(null);
    setSavedFeedback(null);

    const result = await onSaveSpeakerMappings(payload);

    setIsSaving(false);
    if (!result.ok) {
      setErrorMessage(result.error ?? "Unable to save speaker names.");
      return;
    }

    setDraftOverrides({});
    setSavedFeedback("Speaker names saved and applied.");
  }

  return (
    <Card className="rounded-[16px] border border-border bg-white py-5 shadow-[0_1px_3px_rgba(16,42,44,0.05)]">
      <CardHeader className="px-6 pb-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="size-4 text-aqua" />
            <CardTitle className="text-lg font-semibold text-ink">
              Speaker Mapping
            </CardTitle>
          </div>
          <span className="font-mono text-xs text-ink-muted">
            {speakerKeys.length} labels
          </span>
        </div>
        <p className="text-xs leading-relaxed text-ink-muted">
          Assign optional display names to detected voices. Blank fields keep
          the default Speaker A–D labels.
        </p>
      </CardHeader>

      <CardContent className="px-6">
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {speakerKeys.map((label) => {
              const tone = getSpeakerBadgeTone(label);
              const inputId = `speaker-map-${label.replace(/\s+/g, "-").toLowerCase()}`;

              return (
                <div
                  key={label}
                  className="flex flex-col gap-1.5 rounded-xl border border-border bg-ivory/60 p-3"
                >
                  <label
                    htmlFor={inputId}
                    className="flex items-center gap-2 text-xs font-semibold text-ink"
                  >
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                        tone.badgeClass
                      )}
                    >
                      <span
                        className={cn("h-1.5 w-1.5 rounded-full", tone.dotClass)}
                      />
                      {label}
                    </span>
                    <span className="text-ink-muted">→</span>
                  </label>
                  <Input
                    id={inputId}
                    type="text"
                    value={getValueForSpeaker(label)}
                    disabled={isSaving}
                    maxLength={MAX_SPEAKER_NAME_LENGTH}
                    onChange={(e) => {
                      const nextValue = e.target.value;
                      setSavedFeedback(null);
                      setErrorMessage(null);
                      setDraftOverrides((prev) => ({
                        ...prev,
                        [label]: nextValue,
                      }));
                    }}
                    placeholder={`Display name (default: ${label})`}
                    aria-label={`Display name for ${label}`}
                    className="h-9 rounded-lg border-border bg-white text-xs text-ink placeholder:text-ink-muted/60 focus-visible:border-aqua focus-visible:ring-aqua/25"
                  />
                </div>
              );
            })}
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-ink/25 bg-ivory px-3.5 py-2.5 text-xs font-medium text-ink"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0 text-ink" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-xs text-ink-muted">
              {savedFeedback ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                  <Check className="size-3.5 text-aqua" />
                  {savedFeedback}
                </span>
              ) : (
                "Saving updates transcript labels and action-item owners."
              )}
            </span>

            <Button
              type="submit"
              disabled={isSaving}
              className="h-9 rounded-xl bg-ink px-4 text-xs font-semibold text-ivory hover:bg-ink/90"
            >
              {isSaving ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  <span>Saving &amp; Updating Notes…</span>
                </>
              ) : (
                <span>Save Speaker Names</span>
              )}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
