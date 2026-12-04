"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Printer,
  Radio,
  Share2,
  Trash2,
} from "lucide-react";
import { VinxaLogo } from "@/components/brand/vinxa-logo";
import { NotesDocumentView } from "@/components/notes/notes-document-view";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatShortTimestamp } from "@/lib/format";
import { getOwnerToken, removeOwnerToken } from "@/lib/owner-tokens";
import type { MockMeeting } from "@/types/meeting";

export interface NotesGenerationState {
  kind: "idle" | "generating" | "error";
  message?: string;
}

interface PostMeetingNotesProps {
  meeting: MockMeeting;
  isPersisted?: boolean;
  notesGeneration?: NotesGenerationState;
  onRetryFinalize?: () => void;
}

function buildMarkdownPreview(meeting: MockMeeting): string {
  const lines = [
    `# ${meeting.title}`,
    ``,
    `- **Date:** ${meeting.dateLabel}`,
    `- **Speakers:** ${
      meeting.speakers.length > 0
        ? meeting.speakers
            .map((s) => `${s.displayName} (${s.label})`)
            .join(", ")
        : meeting.transcript.length > 0
          ? Array.from(
              new Set(
                meeting.transcript.map((line) => line.speakerName ?? line.speaker)
              )
            ).join(", ")
          : "Pending"
    }`,
    ``,
    `## Executive Summary`,
    meeting.summary || "_No summary generated yet._",
    ``,
    `## Key Takeaways`,
    ...(meeting.takeaways.length > 0
      ? meeting.takeaways.map((point) => `- ${point}`)
      : ["_No key takeaways recorded yet._"]),
    ``,
    `## Decisions`,
    ...(meeting.decisions.length > 0
      ? meeting.decisions.map(
          (d) => `- ${d.text} (@ ${formatShortTimestamp(d.timestampSec)})`
        )
      : ["_No decisions recorded yet._"]),
    ``,
    `## Action Items`,
    ...(meeting.actionItems.length > 0
      ? meeting.actionItems.map(
          (a) =>
            `- [${a.completed ? "x" : " "}] ${a.task} — **${a.owner}** (@ ${formatShortTimestamp(a.timestampSec)})`
        )
      : ["_No action items recorded yet._"]),
    ``,
    `## Transcript`,
    ...(meeting.transcript.length > 0
      ? meeting.transcript.map(
          (line) =>
            `- [${formatShortTimestamp(line.timestampSec)}] **${line.speakerName ?? line.speaker}:** ${line.text}`
        )
      : ["_No transcript recorded yet._"]),
  ];
  return lines.join("\n");
}

export function PostMeetingNotes({
  meeting,
  isPersisted = false,
  notesGeneration,
  onRetryFinalize,
}: PostMeetingNotesProps) {
  const router = useRouter();
  const [shareOpen, setShareOpen] = useState(false);
  const [markdownOpen, setMarkdownOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [isShared, setIsShared] = useState(meeting.isShared);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedMarkdown, setCopiedMarkdown] = useState(false);

  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const shareToken = meeting.shareToken ?? "demo-token";
  const sharePath = `/share/${shareToken}`;

  function openDeleteDialog() {
    setDeleteError(null);
    setDeleteOpen(true);
  }

  async function handleCopyShareLink() {
    const fullUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}${sharePath}`
        : sharePath;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore clipboard failures.
    }
  }

  async function handleCopyMarkdown() {
    try {
      await navigator.clipboard.writeText(buildMarkdownPreview(meeting));
      setCopiedMarkdown(true);
      setTimeout(() => setCopiedMarkdown(false), 2000);
    } catch {
      // Ignore clipboard failures.
    }
  }

  function handleExportPdf() {
    if (typeof window !== "undefined") {
      window.print();
    }
  }

  async function handleConfirmDelete() {
    if (!isPersisted) {
      setDeleteOpen(false);
      router.push("/");
      return;
    }

    const tokenToSend = getOwnerToken(meeting.id)?.trim() ?? "";
    if (!tokenToSend) {
      setDeleteError(
        "You can only delete this meeting from the browser that created it."
      );
      return;
    }

    setIsDeleting(true);
    setDeleteError(null);

    try {
      const response = await fetch(`/api/meetings/${meeting.id}`, {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ownerToken: tokenToSend }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        deleted?: boolean;
        error?: string;
      };

      if (response.status === 403) {
        setDeleteError(
          "You can only delete this meeting from the browser that created it."
        );
        setIsDeleting(false);
        return;
      }

      if (!response.ok || !data.deleted) {
        setDeleteError(data.error ?? "Unable to delete meeting.");
        setIsDeleting(false);
        return;
      }

      removeOwnerToken(meeting.id);
      setIsDeleting(false);
      setDeleteOpen(false);
      router.push("/");
      router.refresh();
    } catch {
      setDeleteError("Network error while deleting the meeting.");
      setIsDeleting(false);
    }
  }

  return (
    <div className="min-h-screen bg-ivory text-ink">
      {/* Editorial Top Action Bar */}
      <header className="border-b border-border bg-white print:hidden">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-4">
            <Link href="/" className="focus-visible:outline-none">
              <VinxaLogo compact />
            </Link>
            <div className="h-5 w-px bg-border" />
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted transition-colors hover:text-ink"
            >
              <ArrowLeft className="size-3.5" />
              <span>Meeting Ledger</span>
            </Link>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/meetings/${meeting.id}/live`}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-ivory px-3 text-xs font-semibold text-ink transition-colors hover:bg-secondary"
            >
              <Radio className="size-3.5 text-aqua" />
              <span>Live View</span>
            </Link>

            <Button
              type="button"
              variant="outline"
              onClick={() => setMarkdownOpen(true)}
              className="h-9 rounded-xl border-border bg-white px-3 text-xs font-semibold text-ink hover:bg-ivory"
            >
              <Download className="size-3.5" />
              <span>Export Markdown</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={handleExportPdf}
              className="h-9 rounded-xl border-border bg-white px-3 text-xs font-semibold text-ink hover:bg-ivory"
            >
              <Printer className="size-3.5" />
              <span>Export PDF</span>
            </Button>

            <Button
              type="button"
              onClick={() => setShareOpen(true)}
              className="h-9 rounded-xl border border-aqua/50 bg-aqua/15 px-3.5 text-xs font-semibold text-ink hover:bg-aqua/25"
            >
              <Share2 className="size-3.5" />
              <span>Share Link</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={openDeleteDialog}
              className="h-9 rounded-xl border-border bg-white px-3 text-xs font-semibold text-ink-muted hover:border-ink/40 hover:text-ink"
            >
              <Trash2 className="size-3.5" />
              <span className="hidden sm:inline">Delete</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-9 sm:py-10">
        <NotesDocumentView
          meeting={meeting}
          notesGeneration={notesGeneration}
          onRetryFinalize={onRetryFinalize}
        />
      </main>

      {/* Share Read-Only Link Dialog */}
      <Dialog open={shareOpen} onOpenChange={setShareOpen}>
        <DialogContent className="rounded-[16px] border border-border bg-white p-6 text-ink sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-lg font-semibold text-ink">
              Share read-only notes
            </DialogTitle>
            <DialogDescription className="text-sm text-ink-muted">
              Anyone with this link can view the summary, decisions, action
              items, and transcript without editing access.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-1">
            <div className="flex items-center justify-between rounded-xl border border-border bg-ivory px-3.5 py-2.5">
              <div>
                <div className="text-xs font-semibold text-ink">
                  Public read-only access
                </div>
                <div className="text-[11px] text-ink-muted">
                  Static preview route (sharing persistence arrives later)
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsShared((prev) => !prev)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                  isShared
                    ? "border border-aqua/45 bg-aqua/20 text-ink"
                    : "border border-border bg-white text-ink-muted"
                }`}
              >
                {isShared ? "Enabled" : "Disabled"}
              </button>
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-border bg-white p-2">
              <code className="flex-1 truncate px-2 font-mono text-xs text-ink">
                {sharePath}
              </code>
              <Button
                type="button"
                onClick={handleCopyShareLink}
                className="h-8 rounded-lg bg-ink px-3 text-xs font-semibold text-ivory hover:bg-ink/90"
              >
                {copiedLink ? (
                  <>
                    <Check className="size-3.5" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="size-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </Button>
            </div>
          </div>

          <DialogFooter className="-mx-6 -mb-6 rounded-b-[16px] border-t border-border bg-ivory px-6 py-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShareOpen(false)}
              className="h-9 rounded-xl border-border bg-white px-4 text-xs font-semibold text-ink"
            >
              Close
            </Button>
            <Link
              href={sharePath}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-ink px-4 text-xs font-semibold text-ivory hover:bg-ink/90"
            >
              <span>Open Read-Only Page</span>
              <ExternalLink className="size-3.5" />
            </Link>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Markdown Export Preview Dialog */}
      <Dialog open={markdownOpen} onOpenChange={setMarkdownOpen}>
        <DialogContent className="rounded-[16px] border border-border bg-white p-6 text-ink sm:max-w-lg">
          <DialogHeader>
            <div className="inline-flex w-fit items-center gap-1.5 rounded-full border border-border bg-ivory px-2.5 py-0.5 text-xs font-medium text-ink-muted">
              <FileText className="size-3.5 text-aqua" />
              <span>Markdown Preview</span>
            </div>
            <DialogTitle className="pt-1 text-lg font-semibold text-ink">
              Export meeting notes as Markdown
            </DialogTitle>
          </DialogHeader>

          <pre className="max-h-72 overflow-y-auto rounded-xl border border-border bg-ivory p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap text-ink">
            {buildMarkdownPreview(meeting)}
          </pre>

          <DialogFooter className="-mx-6 -mb-6 rounded-b-[16px] border-t border-border bg-ivory px-6 py-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => setMarkdownOpen(false)}
              className="h-9 rounded-xl border-border bg-white px-4 text-xs font-semibold text-ink"
            >
              Close
            </Button>
            <Button
              type="button"
              onClick={handleCopyMarkdown}
              className="h-9 rounded-xl bg-ink px-4 text-xs font-semibold text-ivory hover:bg-ink/90"
            >
              {copiedMarkdown ? (
                <>
                  <Check className="size-3.5" />
                  <span>Copied Markdown</span>
                </>
              ) : (
                <>
                  <Copy className="size-3.5" />
                  <span>Copy Markdown</span>
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Recording Confirmation Dialog */}
      <Dialog
        open={deleteOpen}
        onOpenChange={(nextOpen) => {
          if (isDeleting) return;
          setDeleteOpen(nextOpen);
        }}
      >
        <DialogContent className="rounded-[16px] border border-border bg-white p-6 text-ink sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-lg font-semibold text-ink">
              Delete this recording?
            </DialogTitle>
            <DialogDescription className="text-sm leading-relaxed text-ink-muted">
              {isPersisted
                ? "This permanently removes the meeting from your saved ledger."
                : "In this static demo view, confirming returns you to the dashboard without altering MongoDB."}
            </DialogDescription>
          </DialogHeader>

          {deleteError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-ink/25 bg-ivory px-3.5 py-2.5 text-xs font-medium text-ink"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0 text-ink" />
              <span>{deleteError}</span>
            </div>
          )}

          <DialogFooter className="-mx-6 -mb-6 rounded-b-[16px] border-t border-border bg-ivory px-6 py-4">
            <Button
              type="button"
              variant="outline"
              disabled={isDeleting}
              onClick={() => setDeleteOpen(false)}
              className="h-9 rounded-xl border-border bg-white px-4 text-xs font-semibold text-ink"
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={isDeleting}
              onClick={() => void handleConfirmDelete()}
              className="h-9 rounded-xl bg-ink px-4 text-xs font-semibold text-ivory hover:bg-ink/90"
            >
              {isDeleting ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  <span>Deleting...</span>
                </>
              ) : (
                <span>
                  {isPersisted
                    ? "Permanently Delete Meeting"
                    : "Confirm & Return to Dashboard"}
                </span>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
