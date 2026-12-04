"use client";

import { useLayoutEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowUpRight,
  Lock,
  MessageSquareText,
  RotateCcw,
  Search,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatShortTimestamp } from "@/lib/format";
import type { GroundedMeetingCitation } from "@/lib/gemini-qa";
import { getAllOwnedMeetingCredentials } from "@/lib/owner-tokens";

type AskState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "answered"; answer: string; citations: GroundedMeetingCitation[] }
  | { kind: "empty"; message: string }
  | { kind: "error"; message: string };

const SUGGESTED_QUESTIONS = [
  "What did we decide on pricing?",
  "What action items were assigned?",
];

export function AskMeetingsButton() {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [lastSubmittedQuestion, setLastSubmittedQuestion] = useState("");
  const [askState, setAskState] = useState<AskState>({ kind: "idle" });

  useLayoutEffect(() => {
    return () => {
      setOpen(false);
    };
  }, []);

  async function runQuery(rawQuestion: string) {
    const trimmed = rawQuestion.trim();
    if (!trimmed) return;

    setLastSubmittedQuestion(trimmed);
    setAskState({ kind: "loading" });

    const credentials = getAllOwnedMeetingCredentials();

    try {
      const response = await fetch("/api/meetings/ask", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          question: trimmed,
          credentials,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        answer?: string;
        empty?: boolean;
        citations?: GroundedMeetingCitation[];
        error?: string;
      };

      if (!response.ok) {
        setAskState({
          kind: "error",
          message:
            data.error ?? "Could not search your meetings right now. Retry.",
        });
        return;
      }

      if (data.empty || !data.citations || data.citations.length === 0) {
        setAskState({
          kind: "empty",
          message:
            data.answer ?? "I couldn’t find this in your saved meetings.",
        });
        return;
      }

      setAskState({
        kind: "answered",
        answer: data.answer ?? "",
        citations: data.citations,
      });
    } catch {
      setAskState({
        kind: "error",
        message: "Network error while searching your saved meetings.",
      });
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (askState.kind === "loading") return;
    void runQuery(question);
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={() => setOpen(true)}
        className="h-11 rounded-xl border-border bg-white px-4 text-sm font-semibold text-ink hover:bg-ivory"
      >
        <MessageSquareText className="size-4 text-aqua" />
        <span>Ask Meetings</span>
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[88vh] overflow-y-auto rounded-[16px] border border-border bg-white p-6 text-ink shadow-[0_12px_40px_rgba(16,42,44,0.12)] sm:max-w-[600px]">
          <DialogHeader className="gap-1.5">
            <div className="inline-flex w-fit items-center gap-1.5 rounded-full border border-border bg-ivory px-2.5 py-1 text-xs font-medium text-ink-muted">
              <Lock className="size-3.5 text-aqua" />
              <span>Private Browser-Owned Q&amp;A</span>
            </div>
            <DialogTitle className="pt-1 text-xl font-semibold tracking-tight text-ink">
              Ask your saved meetings
            </DialogTitle>
            <DialogDescription className="text-sm leading-relaxed text-ink-muted">
              Searches transcripts, decisions, and action items from meetings
              owned by this browser and cites exact timestamps.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-3 pt-1">
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-muted" />
                <Input
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="e.g., What did we decide on pricing?"
                  aria-label="Ask a question about your saved meetings"
                  maxLength={500}
                  disabled={askState.kind === "loading"}
                  className="h-11 rounded-xl border-border bg-ivory pl-10 text-sm text-ink placeholder:text-ink-muted/65 focus-visible:border-aqua focus-visible:ring-aqua/25"
                />
              </div>
              <Button
                type="submit"
                disabled={
                  !question.trim() || askState.kind === "loading"
                }
                className="h-11 rounded-xl bg-ink px-5 text-sm font-semibold text-ivory hover:bg-ink/90 disabled:opacity-50"
              >
                {askState.kind === "loading" ? "Searching..." : "Ask"}
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-medium text-ink-muted">
                Try:
              </span>
              {SUGGESTED_QUESTIONS.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  disabled={askState.kind === "loading"}
                  onClick={() => {
                    setQuestion(sample);
                    void runQuery(sample);
                  }}
                  className="rounded-lg border border-border bg-ivory px-2.5 py-1 text-xs font-medium text-ink transition-colors hover:border-aqua hover:bg-aqua/10 disabled:opacity-50"
                >
                  {sample}
                </button>
              ))}
            </div>
          </form>

          {/* Answer / Loading / Empty / Error Views */}
          {askState.kind === "loading" && (
            <div
              role="status"
              className="flex items-center gap-3 rounded-xl border border-aqua/35 bg-ivory px-4 py-4 text-sm font-medium text-ink"
            >
              <Sparkles className="size-4 shrink-0 animate-pulse text-aqua" />
              <span>Searching your owned meetings for grounded evidence…</span>
            </div>
          )}

          {askState.kind === "error" && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink/25 bg-ivory px-4 py-3.5 text-sm text-ink"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 size-4 shrink-0 text-ink" />
                <span className="text-xs leading-relaxed font-medium">
                  {askState.message}
                </span>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() => void runQuery(lastSubmittedQuestion)}
                className="h-8 rounded-lg border-border bg-white px-3 text-xs font-semibold text-ink hover:bg-secondary"
              >
                <RotateCcw className="size-3.5" />
                <span>Retry</span>
              </Button>
            </div>
          )}

          {askState.kind === "empty" && (
            <div
              role="status"
              className="rounded-xl border border-dashed border-border bg-ivory px-4 py-5 text-sm leading-relaxed text-ink"
            >
              <p className="font-medium">{askState.message}</p>
              <p className="mt-1 text-xs text-ink-muted">
                No matching keywords or grounded answer found in the meetings
                owned by this browser.
              </p>
            </div>
          )}

          {askState.kind === "answered" && (
            <div className="space-y-4">
              <div className="rounded-xl border border-aqua/35 bg-ivory px-4 py-4">
                <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-ink-muted uppercase">
                  <Sparkles className="size-3.5 text-aqua" />
                  <span>Grounded Answer</span>
                </div>
                <p className="text-sm leading-relaxed text-ink">
                  {askState.answer}
                </p>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold tracking-wide text-ink-muted uppercase">
                  Citations ({askState.citations.length})
                </div>
                <div className="space-y-2.5">
                  {askState.citations.map((citation) => {
                    const params = new URLSearchParams();
                    if (citation.transcriptId) {
                      params.set("line", citation.transcriptId);
                    }
                    params.set("t", String(citation.timestampMs));
                    const href = `/meetings/${citation.meetingId}?${params.toString()}`;

                    return (
                      <Link
                        key={citation.evidenceId}
                        href={href}
                        onClick={() => setOpen(false)}
                        className="group block rounded-xl border border-border bg-white px-4 py-3 transition-colors hover:border-aqua hover:bg-aqua/[0.05]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-ink group-hover:text-aqua">
                            {citation.meetingTitle}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-md border border-border bg-ivory px-2 py-0.5 font-mono text-[11px] font-medium text-ink">
                            @ {formatShortTimestamp(citation.timestampSec)}
                            <ArrowUpRight className="size-3" />
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                          <span className="font-semibold text-ink">
                            {citation.speaker}:
                          </span>{" "}
                          &ldquo;{citation.quote}&rdquo;
                        </p>
                      </Link>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
