"use client";

import { useLayoutEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  Copy,
  Info,
  Loader2,
  Mic,
  MonitorSpeaker,
  Plus,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { defaultMeetingTitle } from "@/lib/format";
import {
  getLanguageOption,
  LANGUAGE_OPTIONS,
  type MeetingLanguageMode,
} from "@/lib/languages";
import { saveOwnerToken } from "@/lib/owner-tokens";
import { cn } from "@/lib/utils";
import type { AudioSourceMode } from "@/types/meeting";

interface StartRecordingModalProps {
  buttonLabel?: string;
  buttonVariant?: "primary" | "outline";
  className?: string;
}

const DISCLOSURE_SCRIPT =
  "Hi everyone, I'm using Vinxa Live to take structured notes during our call today.";

export function StartRecordingButton({
  buttonLabel = "Start New Recording",
  buttonVariant = "primary",
  className,
}: StartRecordingModalProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [sourceMode, setSourceMode] = useState<AudioSourceMode>("tab_and_mic");
  const [languageMode, setLanguageMode] = useState<MeetingLanguageMode>("auto");
  const [consentConfirmed, setConsentConfirmed] = useState(false);
  const [copiedDisclosure, setCopiedDisclosure] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Reset modal open state if Next.js Activity hides this route.
  useLayoutEffect(() => {
    return () => {
      setOpen(false);
    };
  }, []);

  function handleOpenChange(nextOpen: boolean) {
    if (isSubmitting) return;
    setOpen(nextOpen);
    if (!nextOpen) {
      setErrorMessage(null);
    }
  }

  async function handleCopyDisclosure() {
    try {
      await navigator.clipboard.writeText(DISCLOSURE_SCRIPT);
      setCopiedDisclosure(true);
      setTimeout(() => setCopiedDisclosure(false), 2000);
    } catch {
      // Ignore clipboard rejection in restricted contexts.
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!consentConfirmed || isSubmitting) return;

    setIsSubmitting(true);
    setErrorMessage(null);

    const effectiveTitle = title.trim() || defaultMeetingTitle();

    try {
      const response = await fetch("/api/meetings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          title: effectiveTitle,
          sourceMode,
          languageMode,
          consentConfirmed: true,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        id?: string;
        ownerToken?: string;
        error?: string;
      };

      if (!response.ok || !data.id || !data.ownerToken) {
        setErrorMessage(
          data.error ?? "Unable to create meeting in MongoDB. Please try again."
        );
        setIsSubmitting(false);
        return;
      }

      saveOwnerToken(data.id, data.ownerToken);
      setOpen(false);
      setTitle("");
      setLanguageMode("auto");
      setConsentConfirmed(false);
      setIsSubmitting(false);
      router.push(`/meetings/${data.id}/live`);
    } catch {
      setErrorMessage(
        "Network error while creating the meeting. Check your connection and try again."
      );
      setIsSubmitting(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        onClick={() => setOpen(true)}
        variant={buttonVariant === "outline" ? "outline" : "default"}
        className={cn(
          buttonVariant === "primary"
            ? "h-11 rounded-xl bg-ink px-5 text-sm font-semibold text-ivory hover:bg-ink/90"
            : "h-11 rounded-xl border-border bg-white px-5 text-sm font-semibold text-ink hover:bg-ivory",
          className
        )}
      >
        <span
          aria-hidden="true"
          className="inline-flex h-2 w-2 rounded-full bg-lime"
        />
        <Plus className="size-4" />
        <span>{buttonLabel}</span>
      </Button>

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="rounded-[16px] border border-border bg-white p-6 text-ink shadow-[0_12px_40px_rgba(16,42,44,0.12)] sm:max-w-[540px]">
          <form onSubmit={handleSubmit} className="flex flex-col gap-5">
            <DialogHeader className="gap-1.5">
              <div className="inline-flex w-fit items-center gap-1.5 rounded-full border border-border bg-ivory px-2.5 py-1 text-xs font-medium text-ink-muted">
                <ShieldCheck className="size-3.5 text-aqua" />
                <span>Participant Consent Gate</span>
              </div>
              <DialogTitle className="pt-1 text-xl font-semibold tracking-tight text-ink">
                Start a new meeting capture
              </DialogTitle>
              <DialogDescription className="text-sm leading-relaxed text-ink-muted">
                Enter a meeting title, choose your audio source, and confirm
                participant notice before entering the live recording screen.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-2">
              <Label
                htmlFor="meeting-title"
                className="text-sm font-medium text-ink"
              >
                Meeting title
              </Label>
              <Input
                id="meeting-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Q1 Onboarding & Release Alignment"
                maxLength={140}
                disabled={isSubmitting}
                className="h-11 rounded-xl border-border bg-white px-3.5 text-sm text-ink placeholder:text-ink-muted/60 focus-visible:border-aqua focus-visible:ring-aqua/25"
              />
              <p className="text-xs text-ink-muted">
                Leave blank to auto-name with the current date and time.
              </p>
            </div>

            <div className="space-y-2.5">
              <Label className="text-sm font-medium text-ink">
                Audio capture source
              </Label>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setSourceMode("tab_and_mic")}
                  aria-pressed={sourceMode === "tab_and_mic"}
                  className={cn(
                    "flex flex-col items-start gap-2 rounded-[14px] border p-4 text-left transition-colors disabled:opacity-60",
                    sourceMode === "tab_and_mic"
                      ? "border-aqua bg-aqua/[0.06] ring-1 ring-aqua"
                      : "border-border bg-white hover:border-ink/30"
                  )}
                >
                  <div className="flex w-full items-center justify-between">
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-white text-ink">
                      <MonitorSpeaker className="size-4" />
                    </span>
                    <span className="rounded-full bg-lime px-2 py-0.5 text-[11px] font-semibold text-ink">
                      Recommended
                    </span>
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-ink">
                      Meeting Tab + Microphone
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                      Captures remote participants from a browser call tab plus
                      your local mic.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setSourceMode("mic_only")}
                  aria-pressed={sourceMode === "mic_only"}
                  className={cn(
                    "flex flex-col items-start gap-2 rounded-[14px] border p-4 text-left transition-colors disabled:opacity-60",
                    sourceMode === "mic_only"
                      ? "border-aqua bg-aqua/[0.06] ring-1 ring-aqua"
                      : "border-border bg-white hover:border-ink/30"
                  )}
                >
                  <div className="flex w-full items-center justify-between">
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-white text-ink">
                      <Mic className="size-4" />
                    </span>
                    <span className="rounded-full border border-border bg-ivory px-2 py-0.5 text-[11px] font-medium text-ink-muted">
                      In-Room
                    </span>
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-ink">
                      Microphone Only
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                      Captures only your local microphone for in-person rooms or
                      voice notes.
                    </p>
                  </div>
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <Label
                htmlFor="meeting-language"
                className="text-sm font-medium text-ink"
              >
                Recording language
              </Label>
              <select
                id="meeting-language"
                aria-label="Recording language"
                disabled={isSubmitting}
                value={languageMode}
                onChange={(e) =>
                  setLanguageMode(e.target.value as MeetingLanguageMode)
                }
                className="h-11 w-full rounded-xl border border-border bg-white px-3.5 text-sm text-ink focus:border-aqua focus:outline-none disabled:opacity-60"
              >
                {LANGUAGE_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
              {(() => {
                const selectedOption = getLanguageOption(languageMode);
                return selectedOption.assemblyAiSupported ? (
                  <p className="text-xs text-ink-muted">
                    {selectedOption.description}
                  </p>
                ) : (
                  <div
                    role="status"
                    className="flex items-start gap-2 rounded-xl border border-ink/25 bg-ivory px-3 py-2 text-xs font-medium text-ink"
                  >
                    <AlertCircle className="mt-0.5 size-3.5 shrink-0 text-ink" />
                    <span>{selectedOption.unsupportedReason}</span>
                  </div>
                );
              })()}
            </div>

            <div className="flex items-start gap-3 rounded-xl border border-border bg-ivory px-3.5 py-3">
              <Info className="mt-0.5 size-4 shrink-0 text-aqua" />
              <div className="text-xs leading-relaxed text-ink-muted">
                {sourceMode === "tab_and_mic" ? (
                  <>
                    <span className="font-semibold text-ink">
                      Browser tab-audio instruction:
                    </span>{" "}
                    When your browser opens the tab picker, select your active
                    Zoom, Google Meet, or Teams tab and enable{" "}
                    <span className="font-semibold text-ink">
                      &ldquo;Share tab audio&rdquo;
                    </span>{" "}
                    so remote voices are captured cleanly.
                  </>
                ) : (
                  <>
                    <span className="font-semibold text-ink">
                      Microphone mode instruction:
                    </span>{" "}
                    Only your local microphone input will be used. Browser tab
                    audio will not be captured unless you switch back to Meeting
                    Tab + Microphone.
                  </>
                )}
              </div>
            </div>

            <div className="space-y-2.5 rounded-xl border border-border bg-white p-3.5">
              <div className="flex items-start gap-3">
                <Checkbox
                  id="consent-checkbox"
                  disabled={isSubmitting}
                  checked={consentConfirmed}
                  onCheckedChange={(checked) =>
                    setConsentConfirmed(Boolean(checked))
                  }
                  className="mt-0.5 size-4 rounded-[4px] border-ink/35 data-checked:border-ink data-checked:bg-ink data-checked:text-ivory"
                />
                <Label
                  htmlFor="consent-checkbox"
                  className="block cursor-pointer text-xs leading-relaxed font-normal text-ink"
                >
                  I confirm all participants have been informed that this
                  meeting is being captured and transcribed for notes.
                </Label>
              </div>
              <div className="flex items-center justify-between border-t border-border/70 pt-2.5 pl-7">
                <span className="text-[11px] text-ink-muted">
                  Need a quick call notice?
                </span>
                <button
                  type="button"
                  onClick={handleCopyDisclosure}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-ivory px-2.5 py-1 text-[11px] font-medium text-ink transition-colors hover:bg-secondary"
                >
                  {copiedDisclosure ? (
                    <>
                      <Check className="size-3 text-ink" />
                      <span>Copied script</span>
                    </>
                  ) : (
                    <>
                      <Copy className="size-3 text-ink-muted" />
                      <span>Copy verbal/chat notice</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <Label
                htmlFor="meeting-language"
                className="text-sm font-medium text-ink"
              >
                Recording language
              </Label>
              <select
                id="meeting-language"
                aria-label="Recording language"
                disabled={isSubmitting}
                value={languageMode}
                onChange={(e) =>
                  setLanguageMode(e.target.value as MeetingLanguageMode)
                }
                className="h-11 w-full rounded-xl border border-border bg-white px-3.5 text-sm text-ink focus:border-aqua focus:outline-none disabled:opacity-60"
              >
                {LANGUAGE_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
              {(() => {
                const selectedOption = getLanguageOption(languageMode);
                return selectedOption.assemblyAiSupported ? (
                  <p className="text-xs text-ink-muted">
                    {selectedOption.description}
                  </p>
                ) : (
                  <div
                    role="status"
                    className="flex items-start gap-2 rounded-xl border border-ink/25 bg-ivory px-3 py-2 text-xs font-medium text-ink"
                  >
                    <AlertCircle className="mt-0.5 size-3.5 shrink-0 text-ink" />
                    <span>{selectedOption.unsupportedReason}</span>
                  </div>
                );
              })()}
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-ink/25 bg-ivory px-3.5 py-3 text-xs font-medium text-ink"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0 text-ink" />
                <span>{errorMessage}</span>
              </div>
            )}

            <DialogFooter className="-mx-6 -mb-6 rounded-b-[16px] border-t border-border bg-ivory px-6 py-4">
              <Button
                type="button"
                variant="outline"
                disabled={isSubmitting}
                onClick={() => handleOpenChange(false)}
                className="h-10 rounded-xl border-border bg-white px-4 text-sm font-medium text-ink hover:bg-secondary"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={!consentConfirmed || isSubmitting}
                className="h-10 rounded-xl bg-ink px-5 text-sm font-semibold text-ivory hover:bg-ink/90 disabled:opacity-45"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    <span>Creating Meeting...</span>
                  </>
                ) : (
                  <span>Confirm & Open Live Room</span>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
