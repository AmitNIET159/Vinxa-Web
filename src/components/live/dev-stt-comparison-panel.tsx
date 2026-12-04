"use client";

import { useState } from "react";
import { AlertCircle, ChevronDown, ChevronUp, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { GnaniComparisonStatus, GnaniSegment } from "@/hooks/use-gnani-comparison";
import type { TranscriptionConnectionState, TranscriptionErrorState } from "@/hooks/use-live-transcription";
import { cn } from "@/lib/utils";
import type { PersistedTranscriptItem } from "@/types/meeting";

interface DevSttComparisonPanelProps {
  assemblyStatus: TranscriptionConnectionState;
  assemblyError: TranscriptionErrorState | null;
  assemblyConnectLatencyMs: number | null;
  assemblyLastLatencyMs: number | null;
  assemblyTurns: PersistedTranscriptItem[];
  assemblyPartialText: string;
  gnaniStatus: GnaniComparisonStatus;
  gnaniError: string | null;
  gnaniConnectLatencyMs: number | null;
  gnaniLastLatencyMs: number | null;
  gnaniLanguage: string | null;
  gnaniSegments: GnaniSegment[];
  gnaniPartialText: string;
}

function statusPillClasses(state: string): string {
  if (state === "live") return "border-aqua/45 bg-aqua/15 text-ink";
  if (state === "error") return "border-ink/25 bg-ivory text-ink";
  if (state === "connecting" || state === "reconnecting") {
    return "border-border bg-ivory text-ink-muted";
  }
  return "border-border bg-white text-ink-muted";
}

export function DevSttComparisonPanel({
  assemblyStatus,
  assemblyError,
  assemblyConnectLatencyMs,
  assemblyLastLatencyMs,
  assemblyTurns,
  assemblyPartialText,
  gnaniStatus,
  gnaniError,
  gnaniConnectLatencyMs,
  gnaniLastLatencyMs,
  gnaniLanguage,
  gnaniSegments,
  gnaniPartialText,
}: DevSttComparisonPanelProps) {
  const [expanded, setExpanded] = useState(true);

  if (process.env.NODE_ENV !== "development") {
    return null;
  }

  return (
    <section
      aria-label="Development STT comparison test"
      className="mx-auto w-full max-w-7xl px-5 pb-8"
    >
      <Card className="rounded-[16px] border border-border bg-white py-0 shadow-[0_1px_3px_rgba(16,42,44,0.05)]">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b border-border px-6 py-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <Badge className="rounded-full border border-ink/20 bg-lime px-2.5 py-0.5 text-[11px] font-semibold text-ink">
              DEV ONLY
            </Badge>
            <CardTitle className="text-base font-semibold text-ink">
              AssemblyAI vs. Gnani Transcription Comparison
            </CardTitle>
            <span className="text-xs text-ink-muted">
              Parallel 16 kHz mono PCM accuracy test (never saved to MongoDB or shared links)
            </span>
          </div>

          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-ivory px-3 text-xs font-semibold text-ink hover:bg-secondary"
          >
            <span>{expanded ? "Hide panel" : "Show panel"}</span>
            {expanded ? (
              <ChevronUp className="size-3.5" />
            ) : (
              <ChevronDown className="size-3.5" />
            )}
          </button>
        </CardHeader>

        {expanded && (
          <CardContent className="grid grid-cols-1 gap-5 p-6 lg:grid-cols-2">
            {/* AssemblyAI Provider Card */}
            <div className="flex flex-col gap-3 rounded-xl border border-border bg-ivory/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
                <div>
                  <div className="text-sm font-semibold text-ink">
                    AssemblyAI Streaming v3
                  </div>
                  <div className="font-mono text-[11px] text-ink-muted">
                    assemblyai-stt-3-7-realtime · primary pipeline
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-semibold capitalize",
                      statusPillClasses(assemblyStatus)
                    )}
                  >
                    {(assemblyStatus === "connecting" ||
                      assemblyStatus === "reconnecting") && (
                      <Loader2 className="size-3 animate-spin text-aqua" />
                    )}
                    {assemblyStatus}
                  </span>
                  {assemblyConnectLatencyMs !== null && (
                    <span className="rounded-full border border-border bg-white px-2 py-0.5 font-mono text-ink-muted">
                      connect: {assemblyConnectLatencyMs}ms
                    </span>
                  )}
                  {assemblyLastLatencyMs !== null && (
                    <span className="rounded-full border border-border bg-white px-2 py-0.5 font-mono text-ink">
                      turn lag: {assemblyLastLatencyMs}ms
                    </span>
                  )}
                </div>
              </div>

              {assemblyError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-ink/25 bg-white px-3 py-2 text-xs text-ink"
                >
                  <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                  <span>{assemblyError.message}</span>
                </div>
              )}

              <div className="min-h-[160px] max-h-[280px] space-y-2 overflow-y-auto rounded-lg border border-border bg-white p-3.5 text-sm leading-relaxed text-ink">
                {assemblyTurns.length === 0 && !assemblyPartialText ? (
                  <p className="text-xs text-ink-muted">
                    Waiting for finalized or partial AssemblyAI transcript…
                  </p>
                ) : (
                  <>
                    {assemblyTurns.map((turn) => (
                      <p key={turn.id}>
                        <span className="mr-1.5 font-mono text-[11px] font-semibold text-ink-muted">
                          [{turn.speaker}]
                        </span>
                        {turn.text}
                      </p>
                    ))}
                    {assemblyPartialText && (
                      <p className="text-ink-muted italic">
                        {assemblyPartialText}
                      </p>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Gnani Provider Card (text-accuracy only, no speaker labels) */}
            <div className="flex flex-col gap-3 rounded-xl border border-border bg-ivory/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
                <div>
                  <div className="text-sm font-semibold text-ink">
                    Gnani Vachana v3
                  </div>
                  <div className="font-mono text-[11px] text-ink-muted">
                    prisma-v3.0 · indic-auto · codemix (text-only)
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-semibold capitalize",
                      statusPillClasses(gnaniStatus)
                    )}
                  >
                    {gnaniStatus === "connecting" && (
                      <Loader2 className="size-3 animate-spin text-aqua" />
                    )}
                    {gnaniStatus}
                  </span>
                  {gnaniLanguage && (
                    <span className="rounded-full border border-border bg-white px-2 py-0.5 font-mono text-ink-muted">
                      lang: {gnaniLanguage}
                    </span>
                  )}
                  {gnaniConnectLatencyMs !== null && (
                    <span className="rounded-full border border-border bg-white px-2 py-0.5 font-mono text-ink-muted">
                      connect: {gnaniConnectLatencyMs}ms
                    </span>
                  )}
                  {gnaniLastLatencyMs !== null && (
                    <span className="rounded-full border border-border bg-white px-2 py-0.5 font-mono text-ink">
                      latency: {gnaniLastLatencyMs}ms
                    </span>
                  )}
                </div>
              </div>

              {gnaniError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-ink/25 bg-white px-3 py-2 text-xs text-ink"
                >
                  <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                  <span>{gnaniError}</span>
                </div>
              )}

              <div className="min-h-[160px] max-h-[280px] space-y-2 overflow-y-auto rounded-lg border border-border bg-white p-3.5 text-sm leading-relaxed text-ink">
                {gnaniSegments.length === 0 && !gnaniPartialText ? (
                  <p className="text-xs text-ink-muted">
                    Waiting for Gnani transcript text (Hindi / Hinglish / Indian English)…
                  </p>
                ) : (
                  <>
                    {gnaniSegments.map((seg) => (
                      <p key={seg.id}>{seg.text}</p>
                    ))}
                    {gnaniPartialText && (
                      <p className="text-ink-muted italic">
                        {gnaniPartialText}
                      </p>
                    )}
                  </>
                )}
              </div>
            </div>
          </CardContent>
        )}
      </Card>
    </section>
  );
}
