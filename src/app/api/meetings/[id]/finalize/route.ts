import { ObjectId } from "mongodb";
import { NextResponse, type NextRequest } from "next/server";
import {
  GeminiNotesError,
  generateMeetingNotesFromTranscript,
} from "@/lib/gemini-notes";
import { toMeetingDetailDTO } from "@/lib/meeting-serializers";
import { associateHighlightsWithTranscript } from "@/lib/meeting-view-model";
import {
  getMeetingsCollection,
  MongoNotConfiguredError,
} from "@/lib/mongodb";
import { tokensMatch } from "@/lib/owner-token-server";

export async function POST(
  request: NextRequest,
  ctx: RouteContext<"/api/meetings/[id]/finalize">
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
    refreshSpeakerMappings?: unknown;
  };
  const ownerToken =
    typeof payload.ownerToken === "string" ? payload.ownerToken.trim() : "";
  const refreshSpeakerMappings = payload.refreshSpeakerMappings === true;

  if (!ownerToken) {
    return NextResponse.json(
      { error: "ownerToken is required in the request body." },
      { status: 400 }
    );
  }

  try {
    const collection = await getMeetingsCollection();
    const objectId = new ObjectId(id);

    const existing = await collection.findOne({ _id: objectId });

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
            "You can only generate meeting notes from the browser that created this meeting.",
        },
        { status: 403 }
      );
    }

    if (
      !refreshSpeakerMappings &&
      (existing.status === "ready" || existing.summary !== null)
    ) {
      return NextResponse.json({
        meeting: toMeetingDetailDTO(existing),
        alreadyFinalized: true,
      });
    }

    const transcript = Array.isArray(existing.transcript)
      ? existing.transcript
      : [];
    const hasFinalizedText = transcript.some(
      (line) => typeof line?.text === "string" && line.text.trim().length > 0
    );

    if (!hasFinalizedText) {
      return NextResponse.json(
        {
          error:
            "Cannot generate meeting notes because no finalized transcript exists yet.",
          code: "NO_FINALIZED_TRANSCRIPT",
        },
        { status: 400 }
      );
    }

    const generated = await generateMeetingNotesFromTranscript(
      transcript,
      existing.speakerMappings
    );
    const now = new Date();

    const updateFilter = refreshSpeakerMappings
      ? {
          _id: objectId,
          ownerToken: existing.ownerToken,
        }
      : {
          _id: objectId,
          ownerToken: existing.ownerToken,
          summary: null,
          status: { $ne: "ready" as const },
        };

    const reconciledHighlights = associateHighlightsWithTranscript(
      Array.isArray(existing.highlights) ? existing.highlights : [],
      transcript
    );

    const updated = await collection.findOneAndUpdate(
      updateFilter,
      {
        $set: {
          summary: generated.summary,
          keyTakeaways: generated.keyTakeaways,
          decisions: generated.decisions,
          actionItems: generated.actionItems,
          highlights: reconciledHighlights,
          status: "ready",
          updatedAt: now,
        },
      },
      {
        returnDocument: "after",
        projection: { ownerToken: 0 },
      }
    );

    if (!updated) {
      const latest = await collection.findOne(
        { _id: objectId },
        { projection: { ownerToken: 0 } }
      );
      if (latest && (latest.status === "ready" || latest.summary !== null)) {
        return NextResponse.json({
          meeting: toMeetingDetailDTO(latest),
          alreadyFinalized: true,
        });
      }

      return NextResponse.json(
        { error: "Meeting not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      meeting: toMeetingDetailDTO(updated),
      alreadyFinalized: false,
    });
  } catch (error) {
    if (error instanceof MongoNotConfiguredError) {
      return NextResponse.json(
        { error: error.message, code: "MONGODB_URI_MISSING" },
        { status: 503 }
      );
    }

    if (error instanceof GeminiNotesError) {
      console.error(`POST /api/meetings/${id}/finalize Gemini failure`, {
        code: error.code,
        status: error.status,
      });
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }

    console.error(`POST /api/meetings/${id}/finalize failed unexpectedly.`);
    return NextResponse.json(
      { error: "Failed to finalize meeting notes." },
      { status: 500 }
    );
  }
}
