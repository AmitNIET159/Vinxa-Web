"use client";

import Link from "next/link";
import { ArrowLeft, Lock, Printer } from "lucide-react";
import { VinxaLogo } from "@/components/brand/vinxa-logo";
import { NotesDocumentView } from "@/components/notes/notes-document-view";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { MockMeeting } from "@/types/meeting";

interface SharedNotesViewProps {
  meeting: MockMeeting;
}

export function SharedNotesView({ meeting }: SharedNotesViewProps) {
  return (
    <div className="min-h-screen bg-ivory text-ink">
      <header className="border-b border-border bg-white print:hidden">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex flex-wrap items-center gap-3">
            <Link href="/" className="focus-visible:outline-none">
              <VinxaLogo />
            </Link>
            <Badge className="rounded-full border border-aqua/45 bg-aqua/15 px-3 py-1 text-xs font-semibold text-ink">
              <Lock className="mr-1.5 size-3" />
              Shared Notes · Read-Only
            </Badge>
          </div>

          <div className="flex items-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              onClick={() => window.print()}
              className="h-9 rounded-xl border-border bg-white px-3.5 text-xs font-semibold text-ink hover:bg-ivory"
            >
              <Printer className="size-3.5" />
              <span>Print / Save PDF</span>
            </Button>

            <Link
              href="/"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-ivory px-3.5 text-xs font-semibold text-ink transition-colors hover:bg-secondary"
            >
              <ArrowLeft className="size-3.5" />
              <span>Dashboard</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-9 sm:py-10">
        <NotesDocumentView meeting={meeting} readOnly />
      </main>
    </div>
  );
}
