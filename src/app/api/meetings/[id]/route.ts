import { ObjectId } from "mongodb";
import { NextResponse, type NextRequest } from "next/server";
import { isValidLanguageMode, type MeetingLanguageMode } from "@/lib/languages";
import { toMeetingDetailDTO } from "@/lib/meeting-serializers";
import { associateHighlightsWithTranscript } from "@/lib/meeting-view-model";
import {
  getMeetingsCollection,
  MongoNotConfiguredError,
} from "@/lib/mongodb";
import { tokensMatch } from "@/lib/owner-token-server";
import { sanitizeSpeakerMappings } from "@/lib/speakers";
import type {
  MeetingStatus,
  PersistedHighlightItem,
  PersistedTranscriptItem,
} from "@/types/meeting";

const VALID_STATUSES: MeetingStatus[] = [
  "recording",
  "processing",
  "ready",
  "completed",
];

function sanitizeTranscriptItems(
  rawTranscript: unknown
): { ok: true; items: PersistedTranscriptItem[] } | { ok: false; error: string } {
  if (!Array.isArray(rawTranscript)) {
    return { ok: false, error: "transcript must be an array." };
  }

  if (rawTranscript.length > 5000) {
    return {
      ok: false,
      error: "transcript exceeds maximum allowed length (5000 entries).",
    };
  }

  const sanitized: PersistedTranscriptItem[] = [];

  for (let index = 0; index < rawTranscript.length; index++) {
    const raw = rawTranscript[index];
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return {
        ok: false,
        error: `transcript[${index}] must be an object.`,
      };
    }

    const entry = raw as {
      id?: unknown;
      speaker?: unknown;
      speakerUncertain?: unknown;
      speakerConfidence?: unknown;
      text?: unknown;
      startMs?: unknown;
      endMs?: unknown;
    };

    const id = typeof entry.id === "string" ? entry.id.trim() : "";
    const speaker =
      typeof entry.speaker === "string" ? entry.speaker.trim() : "";
    const text = typeof entry.text === "string" ? entry.text.trim() : "";
    const startMs = entry.startMs;
    const endMs = entry.endMs;

    if (!id || id.length > 100) {
      return {
        ok: false,
        error: `transcript[${index}].id must be a non-empty string (<= 100 chars).`,
      };
    }
    if (!speaker || speaker.length > 40) {
      return {
        ok: false,
        error: `transcript[${index}].speaker must be a non-empty string (<= 40 chars).`,
      };
    }
    if (!text || text.length > 4000) {
      return {
        ok: false,
        error: `transcript[${index}].text must be a non-empty string (<= 4000 chars).`,
      };
    }
    if (
      typeof startMs !== "number" ||
      !Number.isFinite(startMs) ||
      startMs < 0
    ) {
      return {
        ok: false,
        error: `transcript[${index}].startMs must be a non-negative finite number.`,
      };
    }
    if (
      typeof endMs !== "number" ||
      !Number.isFinite(endMs) ||
      endMs < startMs
    ) {
      return {
        ok: false,
        error: `transcript[${index}].endMs must be a finite number >= startMs.`,
      };
    }

    const safeStart = Math.round(startMs);
    const safeEnd = Math.max(safeStart, Math.round(endMs));
    const safeConfidence =
      typeof entry.speakerConfidence === "number" &&
      Number.isFinite(entry.speakerConfidence) &&
      entry.speakerConfidence >= 0 &&
      entry.speakerConfidence <= 1
        ? Number(entry.speakerConfidence.toFixed(4))
        : undefined;

    sanitized.push({
      id,
      speaker,
      ...(entry.speakerUncertain === true ? { speakerUncertain: true } : {}),
      ...(safeConfidence !== undefined
        ? { speakerConfidence: safeConfidence }
        : {}),
      text,
      startMs: safeStart,
      endMs: safeEnd,
    });
  }

  return { ok: true, items: sanitized };
}

function sanitizeHighlightItems(
  rawHighlights: unknown
): { ok: true; items: PersistedHighlightItem[] } | { ok: false; error: string } {
  if (!Array.isArray(rawHighlights)) {
    return { ok: false, error: "highlights must be an array." };
  }

  if (rawHighlights.length > 200) {
    return {
      ok: false,
      error: "highlights exceeds maximum allowed length (200 entries).",
    };
  }

  const sanitized: PersistedHighlightItem[] = [];
  for (let index = 0; index < rawHighlights.length; index++) {
    const raw = rawHighlights[index];
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return {
        ok: false,
        error: `highlights[${index}] must be an object.`,
      };
    }

    const entry = raw as {
      id?: unknown;
      timestampMs?: unknown;
      transcriptId?: unknown;
      createdAt?: unknown;
    };

    const id = typeof entry.id === "string" ? entry.id.trim() : "";
    const timestampMs = entry.timestampMs;
    const rawTranscriptId = entry.transcriptId;
    const rawCreatedAt =
      typeof entry.createdAt === "string" ? entry.createdAt.trim() : "";

    if (!id || id.length > 100) {
      return {
        ok: false,
        error: `highlights[${index}].id must be a non-empty string (<= 100 chars).`,
      };
    }

    if (
      typeof timestampMs !== "number" ||
      !Number.isFinite(timestampMs) ||
      timestampMs < 0
    ) {
      return {
        ok: false,
        error: `highlights[${index}].timestampMs must be a non-negative finite number.`,
      };
    }

    let transcriptId: string | null = null;
    if (rawTranscriptId !== null && rawTranscriptId !== undefined) {
      if (
        typeof rawTranscriptId !== "string" ||
        rawTranscriptId.trim().length === 0 ||
        rawTranscriptId.trim().length > 100
      ) {
        return {
          ok: false,
          error: `highlights[${index}].transcriptId must be null or a valid string ID.`,
        };
      }
      transcriptId = rawTranscriptId.trim();
    }

    const parsedCreatedAt = rawCreatedAt ? Date.parse(rawCreatedAt) : NaN;
    const createdAt = Number.isFinite(parsedCreatedAt)
      ? new Date(parsedCreatedAt).toISOString()
      : new Date().toISOString();

    sanitized.push({
      id,
      timestampMs: Math.round(timestampMs),
      transcriptId,
      createdAt,
    });
  }

  return { ok: true, items: sanitized };
}

export async function GET(
  _req: NextRequest,
  ctx: RouteContext<"/api/meetings/[id]">
) {
  const { id } = await ctx.params;

  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Invalid meeting ID." }, { status: 400 });
  }

  try {
    const collection = await getMeetingsCollection();
    const doc = await collection.findOne(
      { _id: new ObjectId(id) },
      { projection: { ownerToken: 0 } }
    );

    if (!doc) {
      return NextResponse.json(
        { error: "Meeting not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      meeting: toMeetingDetailDTO(doc),
    });
  } catch (error) {
    if (error instanceof MongoNotConfiguredError) {
      return NextResponse.json(
        { error: error.message, code: "MONGODB_URI_MISSING" },
        { status: 503 }
      );
    }

    console.error(`GET /api/meetings/${id} failed:`, error);
    return NextResponse.json(
      { error: "Failed to load meeting from MongoDB." },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  ctx: RouteContext<"/api/meetings/[id]">
) {
  const { id } = await ctx.params;

  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Invalid meeting ID." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json(
      { error: "Request body must be a JSON object." },
      { status: 400 }
    );
  }

  const payload = body as {
    ownerToken?: unknown;
    transcript?: unknown;
    highlights?: unknown;
    speakerMappings?: unknown;
    languageMode?: unknown;
    detectedLanguage?: unknown;
    status?: unknown;
  };

  const ownerToken =
    typeof payload.ownerToken === "string" ? payload.ownerToken.trim() : "";

  if (!ownerToken) {
    return NextResponse.json(
      { error: "ownerToken is required in the request body." },
      { status: 400 }
    );
  }

  const updateFields: {
    updatedAt: Date;
    transcript?: PersistedTranscriptItem[];
    highlights?: PersistedHighlightItem[];
    speakerMappings?: Record<string, string>;
    languageMode?: MeetingLanguageMode;
    detectedLanguage?: string | null;
    status?: MeetingStatus;
  } = {
    updatedAt: new Date(),
  };

  let hasMutatedField = false;

  if (payload.transcript !== undefined) {
    const validated = sanitizeTranscriptItems(payload.transcript);
    if (!validated.ok) {
      return NextResponse.json({ error: validated.error }, { status: 400 });
    }
    updateFields.transcript = validated.items;
    hasMutatedField = true;
  }

  if (payload.highlights !== undefined) {
    const validatedHighlights = sanitizeHighlightItems(payload.highlights);
    if (!validatedHighlights.ok) {
      return NextResponse.json(
        { error: validatedHighlights.error },
        { status: 400 }
      );
    }
    updateFields.highlights = validatedHighlights.items;
    hasMutatedField = true;
  }

  if (payload.speakerMappings !== undefined) {
    if (
      !payload.speakerMappings ||
      typeof payload.speakerMappings !== "object" ||
      Array.isArray(payload.speakerMappings)
    ) {
      return NextResponse.json(
        { error: "speakerMappings must be an object." },
        { status: 400 }
      );
    }
    updateFields.speakerMappings = sanitizeSpeakerMappings(
      payload.speakerMappings
    );
    hasMutatedField = true;
  }

  if (payload.languageMode !== undefined) {
    if (!isValidLanguageMode(payload.languageMode)) {
      return NextResponse.json(
        {
          error:
            "languageMode must be 'auto', 'hinglish', 'en', 'hi', 'ta', or 'te'.",
        },
        { status: 400 }
      );
    }
    updateFields.languageMode = payload.languageMode;
    hasMutatedField = true;
  }

  if (payload.detectedLanguage !== undefined) {
    if (payload.detectedLanguage === null) {
      updateFields.detectedLanguage = null;
    } else if (
      typeof payload.detectedLanguage === "string" &&
      payload.detectedLanguage.trim().length <= 20
    ) {
      updateFields.detectedLanguage =
        payload.detectedLanguage.trim().toLowerCase() || null;
    } else {
      return NextResponse.json(
        { error: "detectedLanguage must be null or a short ISO language code." },
        { status: 400 }
      );
    }
    hasMutatedField = true;
  }

  if (payload.status !== undefined) {
    if (
      typeof payload.status !== "string" ||
      !VALID_STATUSES.includes(payload.status as MeetingStatus)
    ) {
      return NextResponse.json(
        {
          error:
            "status must be 'recording', 'processing', 'ready', or 'completed'.",
        },
        { status: 400 }
      );
    }
    updateFields.status = payload.status as MeetingStatus;
    hasMutatedField = true;
  }

  if (!hasMutatedField) {
    return NextResponse.json(
      {
        error:
          "Provide transcript, highlights, speakerMappings, languageMode, detectedLanguage, or status to update.",
      },
      { status: 400 }
    );
  }

  try {
    const collection = await getMeetingsCollection();
    const objectId = new ObjectId(id);

    const existing = await collection.findOne(
      { _id: objectId },
      { projection: { ownerToken: 1, transcript: 1, highlights: 1 } }
    );

    if (!existing) {
      return NextResponse.json(
        { error: "Meeting not found." },
        { status: 404 }
      );
    }

    if (!existing.ownerToken || !tokensMatch(existing.ownerToken, ownerToken)) {
      return NextResponse.json(
        {
          error:
            "You do not have permission to update this meeting from this browser.",
        },
        { status: 403 }
      );
    }

    if (
      updateFields.highlights !== undefined ||
      updateFields.transcript !== undefined
    ) {
      const effectiveTranscript =
        updateFields.transcript ??
        (Array.isArray(existing.transcript) ? existing.transcript : []);
      const effectiveHighlights =
        updateFields.highlights ??
        (Array.isArray(existing.highlights) ? existing.highlights : []);
      updateFields.highlights = associateHighlightsWithTranscript(
        effectiveHighlights,
        effectiveTranscript
      );
    }

    const updated = await collection.findOneAndUpdate(
      { _id: objectId, ownerToken: existing.ownerToken },
      { $set: updateFields },
      {
        returnDocument: "after",
        projection: { ownerToken: 0 },
      }
    );

    if (!updated) {
      return NextResponse.json(
        { error: "Meeting not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      meeting: toMeetingDetailDTO(updated),
    });
  } catch (error) {
    if (error instanceof MongoNotConfiguredError) {
      return NextResponse.json(
        { error: error.message, code: "MONGODB_URI_MISSING" },
        { status: 503 }
      );
    }

    console.error(`PATCH /api/meetings/${id} failed:`, error);
    return NextResponse.json(
      { error: "Failed to save transcript to MongoDB." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  ctx: RouteContext<"/api/meetings/[id]">
) {
  const { id } = await ctx.params;

  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Invalid meeting ID." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json(
      { error: "Request body must be a JSON object." },
      { status: 400 }
    );
  }

  const payload = body as { ownerToken?: unknown };
  const ownerToken =
    typeof payload.ownerToken === "string" ? payload.ownerToken.trim() : "";

  if (!ownerToken) {
    return NextResponse.json(
      { error: "ownerToken is required in the request body." },
      { status: 400 }
    );
  }

  try {
    const collection = await getMeetingsCollection();
    const objectId = new ObjectId(id);

    const existing = await collection.findOne(
      { _id: objectId },
      { projection: { ownerToken: 1 } }
    );

    if (!existing) {
      return NextResponse.json(
        { error: "Meeting not found." },
        { status: 404 }
      );
    }

    if (!existing.ownerToken || !tokensMatch(existing.ownerToken, ownerToken)) {
      return NextResponse.json(
        {
          error:
            "Invalid ownerToken. Only the creator who holds the owner token can delete this meeting.",
        },
        { status: 403 }
      );
    }

    const result = await collection.deleteOne({
      _id: objectId,
      ownerToken: existing.ownerToken,
    });

    if (result.deletedCount === 0) {
      return NextResponse.json(
        { error: "Meeting could not be deleted." },
        { status: 404 }
      );
    }

    return NextResponse.json({ deleted: true, id });
  } catch (error) {
    if (error instanceof MongoNotConfiguredError) {
      return NextResponse.json(
        { error: error.message, code: "MONGODB_URI_MISSING" },
        { status: 503 }
      );
    }

    console.error(`DELETE /api/meetings/${id} failed:`, error);
    return NextResponse.json(
      { error: "Failed to delete meeting from MongoDB." },
      { status: 500 }
    );
  }
}
