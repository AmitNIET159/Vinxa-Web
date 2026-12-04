import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";
import { GeminiNotesError } from "@/lib/gemini-notes";
import {
  answerQuestionFromEvidence,
  NOT_FOUND_IN_MEETINGS_ANSWER,
} from "@/lib/gemini-qa";
import {
  retrieveEvidenceFromOwnedMeetings,
  type OwnedMeetingSearchSource,
} from "@/lib/meeting-retrieval";
import {
  getMeetingsCollection,
  MongoNotConfiguredError,
} from "@/lib/mongodb";
import { tokensMatch } from "@/lib/owner-token-server";

const MAX_QUESTION_CHARS = 500;
const MAX_OWNED_MEETINGS_PER_QUERY = 100;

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
    question?: unknown;
    credentials?: unknown;
  };

  const question =
    typeof payload.question === "string" ? payload.question.trim() : "";

  if (!question) {
    return NextResponse.json(
      { error: "Please enter a question to ask your meetings." },
      { status: 400 }
    );
  }

  if (question.length > MAX_QUESTION_CHARS) {
    return NextResponse.json(
      {
        error: `Question must be ${MAX_QUESTION_CHARS} characters or fewer.`,
      },
      { status: 400 }
    );
  }

  if (!Array.isArray(payload.credentials)) {
    return NextResponse.json(
      { error: "credentials must be an array of { id, ownerToken }." },
      { status: 400 }
    );
  }

  // Deduplicate and sanitize client-submitted credentials before validating server-side.
  const tokenByMeetingId = new Map<string, string>();
  for (const entry of payload.credentials.slice(0, MAX_OWNED_MEETINGS_PER_QUERY)) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const raw = entry as { id?: unknown; ownerToken?: unknown };
    const id = typeof raw.id === "string" ? raw.id.trim() : "";
    const ownerToken =
      typeof raw.ownerToken === "string" ? raw.ownerToken.trim() : "";
    if (!ObjectId.isValid(id) || !ownerToken || ownerToken.length > 200) {
      continue;
    }
    tokenByMeetingId.set(id, ownerToken);
  }

  if (tokenByMeetingId.size === 0) {
    return NextResponse.json({
      answer: NOT_FOUND_IN_MEETINGS_ANSWER,
      empty: true,
      citations: [],
    });
  }

  try {
    const collection = await getMeetingsCollection();
    const objectIds = Array.from(tokenByMeetingId.keys()).map(
      (id) => new ObjectId(id)
    );

    const docs = await collection
      .find(
        { _id: { $in: objectIds } },
        {
          projection: {
            _id: 1,
            title: 1,
            ownerToken: 1,
            transcript: 1,
            speakerMappings: 1,
            decisions: 1,
            actionItems: 1,
          },
        }
      )
      .toArray();

    // Verify ownerToken per document on the server before exposing content to retrieval or Gemini.
    const verifiedOwnedMeetings: OwnedMeetingSearchSource[] = [];
    for (const doc of docs) {
      const hexId = doc._id.toHexString();
      const providedToken = tokenByMeetingId.get(hexId);
      if (!providedToken || !doc.ownerToken) continue;
      if (!tokensMatch(doc.ownerToken, providedToken)) continue;

      verifiedOwnedMeetings.push({
        id: hexId,
        title: doc.title,
        transcript: Array.isArray(doc.transcript) ? doc.transcript : [],
        speakerMappings: doc.speakerMappings,
        decisions: Array.isArray(doc.decisions) ? doc.decisions : [],
        actionItems: Array.isArray(doc.actionItems) ? doc.actionItems : [],
      });
    }

    if (verifiedOwnedMeetings.length === 0) {
      return NextResponse.json({
        answer: NOT_FOUND_IN_MEETINGS_ANSWER,
        empty: true,
        citations: [],
      });
    }

    const evidence = retrieveEvidenceFromOwnedMeetings(
      question,
      verifiedOwnedMeetings
    );

    if (evidence.length === 0) {
      return NextResponse.json({
        answer: NOT_FOUND_IN_MEETINGS_ANSWER,
        empty: true,
        citations: [],
      });
    }

    const result = await answerQuestionFromEvidence(question, evidence);
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof MongoNotConfiguredError) {
      return NextResponse.json(
        { error: error.message, code: "MONGODB_URI_MISSING" },
        { status: 503 }
      );
    }

    if (error instanceof GeminiNotesError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }

    console.error("POST /api/meetings/ask failed cleanly.");
    return NextResponse.json(
      { error: "Unable to answer your question right now. Please retry." },
      { status: 500 }
    );
  }
}
