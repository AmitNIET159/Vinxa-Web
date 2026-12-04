import Link from "next/link";
import { ExternalLink, Radio } from "lucide-react";
import { VinxaLogo } from "@/components/brand/vinxa-logo";
import { AskMeetingsButton } from "@/components/dashboard/ask-meetings-dialog";
import { StartRecordingButton } from "@/components/dashboard/consent-modal";
import { MeetingsLedger } from "@/components/dashboard/meetings-ledger";

export default function DashboardPage() {
  return (
    <div className="min-h-screen bg-ivory text-ink">
      <header className="border-b border-border bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <Link href="/" className="focus-visible:outline-none">
            <VinxaLogo />
          </Link>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/meetings/demo-id/live"
              className="hidden h-10 items-center gap-1.5 rounded-xl border border-border bg-ivory px-3.5 text-xs font-semibold text-ink transition-colors hover:bg-secondary sm:inline-flex"
            >
              <Radio className="size-3.5 text-aqua" />
              <span>Live Screen Demo</span>
            </Link>
            <Link
              href="/share/demo-token"
              className="hidden h-10 items-center gap-1.5 rounded-xl border border-border bg-white px-3.5 text-xs font-semibold text-ink transition-colors hover:bg-ivory md:inline-flex"
            >
              <ExternalLink className="size-3.5 text-ink-muted" />
              <span>Shared View Demo</span>
            </Link>
            <AskMeetingsButton />
            <StartRecordingButton />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-10 sm:py-12">
        <section className="mb-9 flex flex-col justify-between gap-6 border-b border-border pb-8 md:flex-row md:items-end">
          <div className="max-w-2xl space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full border border-border bg-white px-3 py-1 text-xs font-medium text-ink-muted">
              <span className="h-2 w-2 rounded-full bg-aqua" />
              <span>Editorial AI Meeting Notetaker</span>
            </div>
            <h1 className="text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
              Your meeting ledger
            </h1>
            <p className="text-base leading-relaxed text-ink-muted">
              Review structured decisions and action items, open consented live
              sessions, or share read-only recaps with teammates.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <Link
              href="/meetings/demo-id"
              className="rounded-lg border border-border bg-white px-3 py-1.5 font-medium text-ink transition-colors hover:border-ink/35"
            >
              Demo Notes →
            </Link>
          </div>
        </section>

        <section aria-label="Saved meetings">
          <MeetingsLedger />
        </section>
      </main>
    </div>
  );
}
