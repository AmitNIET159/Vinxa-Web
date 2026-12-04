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
import {
  OVERLAPPING_SPEECH_NOTICE,
  resolveSpeakerDisplayName,
  UNCERTAIN_SPEAKER_LABEL,
} from "@/lib/speakers";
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
  onShareStateChange?: (isShared: boolean, shareToken: string | null) => void;
  onSaveSpeakerMappings?: (
    mappings: Record<string, string>
  ) => Promise<{ ok: boolean; error?: string }>;
  onUpdateTranscriptSpeaker?: (
    lineId: string,
    speaker: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onDeleteHighlight?: (
    highlightId: string
  ) => Promise<{ ok: boolean; error?: string }>;
}

function extractShareTokenFromUrl(shareUrl: string): string | null {
  try {
    const parsed = new URL(shareUrl, "http://localhost");
    const prefix = "/share/";
    if (!parsed.pathname.startsWith(prefix)) return null;
    const token = parsed.pathname.slice(prefix.length).trim();
    return token.length > 0 ? decodeURIComponent(token) : null;
  } catch {
    return null;
  }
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
                meeting.transcript.map(
                  (line) =>
                    line.speakerName ??
                    resolveSpeakerDisplayName(
                      line.speaker,
                      meeting.speakerMappings
                    )
                )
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
    `## Highlighted Moments`,
    ...(meeting.highlights.length > 0
      ? meeting.highlights.map(
          (hl) =>
            `- [@ ${formatShortTimestamp(hl.timestampSec)}] **${hl.speaker}**: "${hl.text}"`
        )
      : ["_No highlighted moments saved yet._"]),
    ``,
    `## Transcript`,
    ...(meeting.transcript.length > 0
      ? meeting.transcript.map((line) => {
          const speakerLabel =
            line.speakerName ??
            resolveSpeakerDisplayName(line.speaker, meeting.speakerMappings);
          const uncertainSuffix =
            line.speakerUncertain || line.speaker === UNCERTAIN_SPEAKER_LABEL
              ? ` _(${OVERLAPPING_SPEECH_NOTICE})_`
              : "";
          return `- [${formatShortTimestamp(line.timestampSec)}] **${speakerLabel}**${uncertainSuffix}: ${line.text}`;
        })
      : ["_No transcript recorded yet._"]),
  ];
  return lines.join("\n");
}

export function PostMeetingNotes({
  meeting,
  isPersisted = false,
  notesGeneration,
  onRetryFinalize,
  onShareStateChange,
  onSaveSpeakerMappings,
  onUpdateTranscriptSpeaker,
  onDeleteHighlight,
}: PostMeetingNotesProps) {
  const router = useRouter();
  const [shareOpen, setShareOpen] = useState(false);
  const [markdownOpen, setMarkdownOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [mockIsShared, setMockIsShared] = useState(meeting.isShared);
  const [persistedIsSharedOverride, setPersistedIsSharedOverride] = useState<
    boolean | null
  >(null);
  const [localShareUrl, setLocalShareUrl] = useState<string | null>(null);
  const [shareAction, setShareAction] = useState<
    "idle" | "enabling" | "revoking"
  >("idle");
  const [shareError, setShareError] = useState<string | null>(null);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedMarkdown, setCopiedMarkdown] = useState(false);

  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const isShareAllowed = !isPersisted || meeting.status === "ready";
  const effectiveIsShared = isPersisted
    ? (persistedIsSharedOverride ?? meeting.isShared)
    : mockIsShared;

  const mockShareToken = meeting.shareToken ?? "demo-token";
  const persistedShareToken =
    (localShareUrl ? extractShareTokenFromUrl(localShareUrl) : null) ??
    meeting.shareToken ??
    null;

  const effectiveSharePath = isPersisted
    ? persistedShareToken && effectiveIsShared
      ? `/share/${persistedShareToken}`
      : null
    : `/share/${mockShareToken}`;

  const effectiveShareUrl = isPersisted
    ? effectiveIsShared
      ? (localShareUrl ??
        (persistedShareToken && typeof window !== "undefined"
          ? `${window.location.origin}/share/${persistedShareToken}`
          : effectiveSharePath))
      : null
    : effectiveSharePath;

  function openDeleteDialog() {
    setDeleteError(null);
    setDeleteOpen(true);
  }

  async function enableShareLink() {
    if (!isPersisted) return;

    if (meeting.status !== "ready") {
      setShareError("Sharing is only available after meeting notes are ready.");
      return;
    }

    const ownerToken = getOwnerToken(meeting.id)?.trim() ?? "";
    if (!ownerToken) {
      setShareError(
        "You can only manage sharing from the browser that created this meeting."
      );
      return;
    }

    setShareAction("enabling");
    setShareError(null);
    setShareFeedback(null);

    try {
      const response = await fetch(`/api/meetings/${meeting.id}/share`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ownerToken }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        shareUrl?: string;
        isShared?: boolean;
        error?: string;
      };

      if (response.status === 403) {
        setShareError(
          "You can only manage sharing from the browser that created this meeting."
        );
        return;
      }

      if (!response.ok || !data.shareUrl || data.isShared !== true) {
        setShareError(data.error ?? "Unable to enable share link right now.");
        return;
      }

      const nextToken = extractShareTokenFromUrl(data.shareUrl);
      setLocalShareUrl(data.shareUrl);
      setPersistedIsSharedOverride(true);
      onShareStateChange?.(true, nextToken);
    } catch {
      setShareError("Network error while enabling the share link.");
    } finally {
      setShareAction("idle");
    }
  }

  async function handleRevokeShareLink() {
    if (!isPersisted) {
      setMockIsShared(false);
      return;
    }

    const ownerToken = getOwnerToken(meeting.id)?.trim() ?? "";
    if (!ownerToken) {
      setShareError(
        "You can only manage sharing from the browser that created this meeting."
      );
      return;
    }

    setShareAction("revoking");
    setShareError(null);
    setShareFeedback(null);

    try {
      const response = await fetch(`/api/meetings/${meeting.id}/share`, {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ownerToken }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        isShared?: boolean;
        error?: string;
      };

      if (response.status === 403) {
        setShareError(
          "You can only manage sharing from the browser that created this meeting."
        );
        return;
      }

      if (!response.ok || data.isShared !== false) {
        setShareError(data.error ?? "Unable to revoke share link right now.");
        return;
      }

      setLocalShareUrl(null);
      setPersistedIsSharedOverride(false);
      setCopiedLink(false);
      setCopyError(null);
      setShareFeedback(
        "Share link revoked. Previous shared URLs are no longer active."
      );
      onShareStateChange?.(false, null);
    } catch {
      setShareError("Network error while revoking the share link.");
    } finally {
      setShareAction("idle");
    }
  }

  function openShareDialog() {
    if (isPersisted && meeting.status !== "ready") {
      return;
    }
    setShareError(null);
    setShareFeedback(null);
    setCopyError(null);
    setCopiedLink(false);
    setShareOpen(true);

    if (isPersisted) {
      void enableShareLink();
    }
  }

  async function handleCopyShareLink() {
    const targetUrl = isPersisted
      ? effectiveShareUrl
      : typeof window !== "undefined" && effectiveSharePath
        ? `${window.location.origin}${effectiveSharePath}`
        : effectiveSharePath;

    if (!targetUrl) return;

    setCopyError(null);
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      setCopyError(
        "Could not access clipboard automatically. Copy the link above manually."
      );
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
              disabled={!isShareAllowed}
              title={
                !isShareAllowed
                  ? "Generate meeting notes before sharing"
                  : "Share read-only meeting link"
              }
              onClick={openShareDialog}
              className="h-9 rounded-xl border border-aqua/50 bg-aqua/15 px-3.5 text-xs font-semibold text-ink hover:bg-aqua/25 disabled:cursor-not-allowed disabled:opacity-50"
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
          onSaveSpeakerMappings={isPersisted ? onSaveSpeakerMappings : undefined}
          onUpdateTranscriptSpeaker={
            isPersisted ? onUpdateTranscriptSpeaker : undefined
          }
          onDeleteHighlight={isPersisted ? onDeleteHighlight : undefined}
        />
      </main>

      {/* Share Read-Only Link Dialog */}
      <Dialog
        open={shareOpen}
        onOpenChange={(nextOpen) => {
          if (shareAction !== "idle") return;
          setShareOpen(nextOpen);
        }}
      >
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

          {isPersisted ? (
            <div className="space-y-4 py-1">
              {shareAction !== "idle" && (
                <div
                  role="status"
                  className="flex items-center gap-3 rounded-xl border border-aqua/35 bg-ivory px-3.5 py-3 text-xs font-medium text-ink"
                >
                  <Loader2 className="size-4 shrink-0 animate-spin text-aqua" />
                  <span>
                    {shareAction === "revoking"
                      ? "Revoking public share link…"
                      : "Generating secure share link…"}
                  </span>
                </div>
              )}

              {shareError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-ink/25 bg-ivory px-3.5 py-2.5 text-xs font-medium text-ink"
                >
                  <AlertCircle className="mt-0.5 size-4 shrink-0 text-ink" />
                  <span>{shareError}</span>
                </div>
              )}

              {shareFeedback && !shareError && (
                <div
                  role="status"
                  className="rounded-xl border border-border bg-ivory px-3.5 py-2.5 text-xs font-medium text-ink"
                >
                  {shareFeedback}
                </div>
              )}

              {effectiveIsShared && effectiveShareUrl && !shareError && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between rounded-xl border border-border bg-ivory px-3.5 py-2.5">
                    <div>
                      <div className="text-xs font-semibold text-ink">
                        Public read-only access
                      </div>
                      <div className="text-[11px] text-ink-muted">
                        Read-only link active in MongoDB
                      </div>
                    </div>
                    <span className="rounded-full border border-aqua/45 bg-aqua/20 px-3 py-1 text-xs font-semibold text-ink">
                      Enabled
                    </span>
                  </div>

                  <div className="flex items-center gap-2 rounded-xl border border-border bg-white p-2">
                    <code className="flex-1 truncate px-2 font-mono text-xs text-ink">
                      {effectiveShareUrl}
                    </code>
                    <Button
                      type="button"
                      disabled={shareAction !== "idle"}
                      onClick={() => void handleCopyShareLink()}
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
                          <span>Copy Link</span>
                        </>
                      )}
                    </Button>
                  </div>

                  {copiedLink && (
                    <p
                      role="status"
                      className="text-xs font-medium text-ink"
                    >
                      Share link copied to clipboard.
                    </p>
                  )}

                  {copyError && !copiedLink && (
                    <p
                      role="alert"
                      className="text-xs font-medium text-ink-muted"
                    >
                      {copyError}
                    </p>
                  )}

                  <div className="flex items-center justify-between rounded-xl border border-border bg-ivory/60 px-3.5 py-2.5">
                    <span className="text-xs text-ink-muted">
                      Disable public access immediately
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={shareAction !== "idle"}
                      onClick={() => void handleRevokeShareLink()}
                      className="h-8 rounded-lg border-border bg-white px-3 text-xs font-semibold text-ink hover:border-ink/40 hover:bg-ivory"
                    >
                      Revoke Link
                    </Button>
                  </div>
                </div>
              )}

              {!effectiveIsShared &&
                shareAction === "idle" &&
                !shareError && (
                  <div className="flex items-center justify-between rounded-xl border border-border bg-ivory px-3.5 py-3">
                    <div>
                      <div className="text-xs font-semibold text-ink">
                        Public read-only access
                      </div>
                      <div className="text-[11px] text-ink-muted">
                        Disabled — create a new link to share these notes
                      </div>
                    </div>
                    <Button
                      type="button"
                      onClick={() => void enableShareLink()}
                      className="h-8 rounded-lg bg-ink px-3 text-xs font-semibold text-ivory hover:bg-ink/90"
                    >
                      Enable Share Link
                    </Button>
                  </div>
                )}
            </div>
          ) : (
            <div className="space-y-4 py-1">
              <div className="flex items-center justify-between rounded-xl border border-border bg-ivory px-3.5 py-2.5">
                <div>
                  <div className="text-xs font-semibold text-ink">
                    Public read-only access
                  </div>
                  <div className="text-[11px] text-ink-muted">
                    Static demo preview route (development fallback)
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMockIsShared((prev) => !prev)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                    mockIsShared
                      ? "border border-aqua/45 bg-aqua/20 text-ink"
                      : "border border-border bg-white text-ink-muted"
                  }`}
                >
                  {mockIsShared ? "Enabled" : "Disabled"}
                </button>
              </div>

              <div className="flex items-center gap-2 rounded-xl border border-border bg-white p-2">
                <code className="flex-1 truncate px-2 font-mono text-xs text-ink">
                  {effectiveSharePath}
                </code>
                <Button
                  type="button"
                  onClick={() => void handleCopyShareLink()}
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
                      <span>Copy Link</span>
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}

          <DialogFooter className="-mx-6 -mb-6 rounded-b-[16px] border-t border-border bg-ivory px-6 py-4">
            <Button
              type="button"
              variant="outline"
              disabled={shareAction !== "idle"}
              onClick={() => setShareOpen(false)}
              className="h-9 rounded-xl border-border bg-white px-4 text-xs font-semibold text-ink"
            >
              Close
            </Button>
            {effectiveSharePath && effectiveIsShared && !shareError && (
              <Link
                href={effectiveSharePath}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-ink px-4 text-xs font-semibold text-ivory hover:bg-ink/90"
              >
                <span>Open Read-Only Page</span>
                <ExternalLink className="size-3.5" />
              </Link>
            )}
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
