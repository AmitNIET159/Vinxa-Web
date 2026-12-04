import { timingSafeEqual } from "node:crypto";
import { ObjectId } from "mongodb";
import { NextResponse, type NextRequest } from "next/server";
import { toMeetingDetailDTO } from "@/lib/meeting-serializers";
import {
  getMeetingsCollection,
  MongoNotConfiguredError,
} from "@/lib/mongodb";

function tokensMatch(expected: string, provided: string): boolean {
  const expectedBuf = Buffer.from(expected, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return timingSafeEqual(expectedBuf, providedBuf);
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
