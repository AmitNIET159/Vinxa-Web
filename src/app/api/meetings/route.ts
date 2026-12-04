import { randomBytes } from "node:crypto";
import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";
import { isValidLanguageMode, type MeetingLanguageMode } from "@/lib/languages";
import { toMeetingCardDTO } from "@/lib/meeting-serializers";
import {
  getMeetingsCollection,
  MongoNotConfiguredError,
  type MeetingDbDocument,
} from "@/lib/mongodb";
import type { AudioSourceMode } from "@/types/meeting";

const VALID_SOURCES: AudioSourceMode[] = ["tab_and_mic", "mic_only"];

export async function GET() {
  try {
    const collection = await getMeetingsCollection();
    const docs = await collection
      .find(
        {},
        {
          projection: {
            ownerToken: 0,
            transcript: 0,
          },
        }
      )
      .sort({ createdAt: -1 })
      .limit(50)
      .toArray();

    return NextResponse.json({
      meetings: docs.map(toMeetingCardDTO),
    });
  } catch (error) {
    if (error instanceof MongoNotConfiguredError) {
      return NextResponse.json(
        {
          error: error.message,
          code: "MONGODB_URI_MISSING",
          allowDevFallback: process.env.NODE_ENV !== "production",
        },
        { status: 503 }
      );
    }

    console.error("GET /api/meetings failed:", error);
    return NextResponse.json(
      { error: "Unable to load meetings from MongoDB." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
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
    title?: unknown;
    sourceMode?: unknown;
    languageMode?: unknown;
    consentConfirmed?: unknown;
  };

  if (typeof payload.title !== "string") {
    return NextResponse.json(
      { error: "title must be a string." },
      { status: 400 }
    );
  }

  const trimmedTitle = payload.title.trim();
  if (trimmedTitle.length === 0) {
    return NextResponse.json(
      { error: "Meeting title cannot be empty." },
      { status: 400 }
    );
  }
  if (trimmedTitle.length > 140) {
    return NextResponse.json(
      { error: "Meeting title must be 140 characters or fewer." },
      { status: 400 }
    );
  }

  if (
    typeof payload.sourceMode !== "string" ||
    !VALID_SOURCES.includes(payload.sourceMode as AudioSourceMode)
  ) {
    return NextResponse.json(
      { error: "sourceMode must be 'tab_and_mic' or 'mic_only'." },
      { status: 400 }
    );
  }

  if (
    payload.languageMode !== undefined &&
    !isValidLanguageMode(payload.languageMode)
  ) {
    return NextResponse.json(
      {
        error:
          "languageMode must be one of 'auto', 'hinglish', 'en', 'hi', 'ta', or 'te'.",
      },
      { status: 400 }
    );
  }

  const languageMode: MeetingLanguageMode = isValidLanguageMode(
    payload.languageMode
  )
    ? payload.languageMode
    : "auto";

  if (payload.consentConfirmed !== true) {
    return NextResponse.json(
      {
        error:
          "Participant consent must be confirmed before creating a meeting.",
      },
      { status: 400 }
    );
  }

  try {
    const collection = await getMeetingsCollection();
    const now = new Date();
    const ownerToken = randomBytes(32).toString("hex");

    const document: MeetingDbDocument = {
      _id: new ObjectId(),
      title: trimmedTitle,
      sourceMode: payload.sourceMode as AudioSourceMode,
      languageMode,
      detectedLanguage: null,
      consentConfirmedAt: now,
      status: "recording",
      createdAt: now,
      updatedAt: now,
      transcript: [],
      highlights: [],
      speakerMappings: {},
      summary: null,
      keyTakeaways: [],
      decisions: [],
      actionItems: [],
      isShared: false,
      shareToken: null,
      ownerToken,
    };

    const result = await collection.insertOne(document);

    return NextResponse.json(
      {
        id: result.insertedId.toHexString(),
        ownerToken,
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof MongoNotConfiguredError) {
      return NextResponse.json(
        {
          error: error.message,
          code: "MONGODB_URI_MISSING",
        },
        { status: 503 }
      );
    }

    console.error("POST /api/meetings failed:", error);
    return NextResponse.json(
      { error: "Failed to create meeting record in MongoDB." },
      { status: 500 }
    );
  }
}
