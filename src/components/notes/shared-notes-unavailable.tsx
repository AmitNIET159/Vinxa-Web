import { Lock } from "lucide-react";
import { VinxaLogo } from "@/components/brand/vinxa-logo";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function SharedNotesUnavailable() {
  return (
    <div className="min-h-screen bg-ivory text-ink">
      <header className="border-b border-border bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <VinxaLogo />
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-ivory px-3 py-1 text-xs font-semibold text-ink-muted">
            <Lock className="size-3" />
            Shared Notes · Read-Only
          </span>
        </div>
      </header>

      <main className="flex items-center justify-center px-6 py-20">
        <Card className="w-full max-w-md rounded-[16px] border border-border bg-white p-4 shadow-[0_1px_3px_rgba(16,42,44,0.05)]">
          <CardHeader>
            <span className="font-mono text-xs font-semibold tracking-wider text-ink-muted uppercase">
              Share Link Unavailable
            </span>
            <CardTitle className="pt-1 text-xl font-semibold text-ink">
              This shared meeting link is unavailable or has been revoked.
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm leading-relaxed text-ink-muted">
            <p>
              Ask the meeting organizer to share a new read-only link if you
              need access to these notes.
            </p>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
