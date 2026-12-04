import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function SharedNotesNotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-ivory px-6 py-12 text-ink">
      <Card className="w-full max-w-md rounded-[16px] border border-border bg-white p-4 shadow-[0_1px_3px_rgba(16,42,44,0.05)]">
        <CardHeader>
          <span className="font-mono text-xs font-semibold tracking-wider text-ink-muted uppercase">
            404 · Share Link Unavailable
          </span>
          <CardTitle className="pt-1 text-xl font-semibold text-ink">
            This shared meeting note is unavailable
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-5 text-sm leading-relaxed text-ink-muted">
          <p>
            The share link may have been disabled, or try the static demo link
            at <code className="font-mono text-ink">/share/demo-token</code>.
          </p>
          <div className="flex flex-wrap gap-2.5">
            <Link
              href="/share/demo-token"
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-ink px-4 text-xs font-semibold text-ivory hover:bg-ink/90"
            >
              Open Demo Shared Notes
            </Link>
            <Link
              href="/"
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-white px-4 text-xs font-semibold text-ink hover:bg-ivory"
            >
              <ArrowLeft className="size-3.5" />
              <span>Dashboard</span>
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
