import { formatMeetingDate, formatShortTimestamp } from "@/lib/format";
import type { MeetingDbDocument } from "@/lib/mongodb";
import {
  applySpeakerMappingsToText,
  resolveSpeakerDisplayName,
  sanitizeSpeakerMappings,
} from "@/lib/speakers";

const WEBHOOK_TIMEOUT_MS = 8000;

export interface ActionWebhookItemPayload {
  task: string;
  owner: string;
  timestamp: string;
  completed: boolean;
}

export interface ActionWebhookPayload {
  meetingTitle: string;
  meetingDate: string;
  shareUrl: string | null;
  actionItems: ActionWebhookItemPayload[];
}

export class ActionWebhookError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ActionWebhookError";
    this.status = status;
    this.code = code;
  }
}

export function getConfiguredActionWebhookUrl(): URL | null {
  const raw = process.env.ACTION_WEBHOOK_URL?.trim() ?? "";
  if (!raw) return null;

  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function isActionWebhookConfigured(): boolean {
  return getConfiguredActionWebhookUrl() !== null;
}

/**
 * Constructs a strictly minimal action-item webhook payload containing ONLY
 * meeting title, date, optional active share URL, and action items.
 * Never includes MongoDB IDs, ownerTokens, API keys, raw audio, transcripts, or secrets.
 */
export function buildActionWebhookPayload(
  doc: Pick<
    MeetingDbDocument,
    "title" | "createdAt" | "isShared" | "shareToken" | "actionItems" | "speakerMappings"
  >,
  publicOrigin?: string | null
): ActionWebhookPayload {
  const speakerMappings = sanitizeSpeakerMappings(doc.speakerMappings);
  const rawActions = Array.isArray(doc.actionItems) ? doc.actionItems : [];

  const sharePath =
    doc.isShared && typeof doc.shareToken === "string" && doc.shareToken.trim()
      ? `/share/${doc.shareToken.trim()}`
      : null;

  const shareUrl = sharePath
    ? publicOrigin
      ? `${publicOrigin.replace(/\/+$/, "")}${sharePath}`
      : sharePath
    : null;

  const meetingDate = formatMeetingDate(
    doc.createdAt instanceof Date
      ? doc.createdAt.toISOString()
      : String(doc.createdAt)
  );

  return {
    meetingTitle: doc.title,
    meetingDate,
    shareUrl,
    actionItems: rawActions.map((item) => ({
      task: item.task,
      owner: applySpeakerMappingsToText(
        resolveSpeakerDisplayName(item.owner, speakerMappings),
        speakerMappings
      ),
      timestamp: formatShortTimestamp(
        Math.max(0, Math.floor((item.timestampMs ?? 0) / 1000))
      ),
      completed: Boolean(item.completed),
    })),
  };
}

export async function deliverActionWebhookPayload(
  payload: ActionWebhookPayload
): Promise<{ sentCount: number }> {
  const webhookUrl = getConfiguredActionWebhookUrl();
  if (!webhookUrl) {
    throw new ActionWebhookError(
      503,
      "ACTION_WEBHOOK_NOT_CONFIGURED",
      "Action webhook delivery is not configured on this server."
    );
  }

  let response: Response;
  try {
    response = await fetch(webhookUrl.toString(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "Vinxa-Live-Webhook/1.0",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (error) {
    const isTimeout =
      error instanceof Error &&
      (error.name === "TimeoutError" || error.name === "AbortError");
    throw new ActionWebhookError(
      504,
      isTimeout ? "WEBHOOK_TIMEOUT" : "WEBHOOK_UNREACHABLE",
      isTimeout
        ? "Action webhook request timed out before receiving a response. Please retry."
        : "Could not connect to the configured action webhook endpoint. Please retry."
    );
  }

  if (!response.ok) {
    throw new ActionWebhookError(
      502,
      "WEBHOOK_HTTP_ERROR",
      `Action webhook endpoint returned HTTP ${response.status}. Please retry.`
    );
  }

  return { sentCount: payload.actionItems.length };
}
