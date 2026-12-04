import { randomBytes } from "node:crypto";
import { ObjectId, type Collection } from "mongodb";
import { NextResponse, type NextRequest } from "next/server";
import {
  getMeetingsCollection,
  MongoNotConfiguredError,
  type MeetingDbDocument,
} from "@/lib/mongodb";
import { tokensMatch } from "@/lib/owner-token-server";
import type { MeetingStatus } from "@/types/meeting";

type AuthResult =
  | {
      ok: true;
      collection: Collection<MeetingDbDocument>;
      objectId: ObjectId;
      existing: {
        ownerToken: string;
        status: MeetingStatus;
        isShared: boolean;
        shareToken: string | null;
      };
    }
  | {
      ok: false;
      response: NextResponse;
    };

async function authenticateMeetingOwner(
  request: NextRequest,
  id: string
): Promise<AuthResult> {
  if (!ObjectId.isValid(id)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Invalid meeting ID." },
        { status: 400 }
      ),
    };
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Invalid JSON request body." },
        { status: 400 }
      ),
    };
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Request body must be a JSON object." },
        { status: 400 }
      ),
    };
  }

  const payload = body as { ownerToken?: unknown };
  const ownerToken =
    typeof payload.ownerToken === "string" ? payload.ownerToken.trim() : "";

  if (!ownerToken) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "ownerToken is required in the request body." },
        { status: 400 }
      ),
    };
  }

  const collection = await getMeetingsCollection();
  const objectId = new ObjectId(id);

  const existing = await collection.findOne(
    { _id: objectId },
    {
      projection: {
        ownerToken: 1,
        status: 1,
        isShared: 1,
        shareToken: 1,
      },
    }
  );

  if (!existing) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Meeting not found." },
        { status: 404 }
      ),
    };
  }

  if (!existing.ownerToken || !tokensMatch(existing.ownerToken, ownerToken)) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            "You can only manage sharing from the browser that created this meeting.",
        },
        { status: 403 }
      ),
    };
  }

  return {
    ok: true,
    collection,
    objectId,
    existing: {
      ownerToken: existing.ownerToken,
      status: existing.status,
      isShared: Boolean(existing.isShared),
      shareToken: existing.shareToken ?? null,
    },
  };
}

function buildPublicShareUrl(request: NextRequest, shareToken: string): string {
  const sharePath = `/share/${shareToken}`;
  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim();
  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();
  const host = forwardedHost || request.headers.get("host")?.trim();

  if (host) {
    const protocol =
      forwardedProto || request.nextUrl.protocol.replace(":", "") || "http";
    return `${protocol}://${host}${sharePath}`;
  }

  if (request.nextUrl.origin && request.nextUrl.origin !== "null") {
    return `${request.nextUrl.origin}${sharePath}`;
  }

  return sharePath;
}

export async function POST(
  request: NextRequest,
  ctx: RouteContext<"/api/meetings/[id]/share">
) {
  const { id } = await ctx.params;

  try {
    const auth = await authenticateMeetingOwner(request, id);
    if (!auth.ok) {
      return auth.response;
    }

    if (auth.existing.status !== "ready") {
      return NextResponse.json(
        {
          error: "Sharing is only available after meeting notes are ready.",
          code: "MEETING_NOT_READY",
        },
        { status: 409 }
      );
    }

    const existingToken = auth.existing.shareToken?.trim();
    const shareToken =
      existingToken && existingToken.length > 0
        ? existingToken
        : randomBytes(24).toString("base64url");

    const now = new Date();
    const updateResult = await auth.collection.updateOne(
      {
        _id: auth.objectId,
        ownerToken: auth.existing.ownerToken,
        status: "ready",
      },
      {
        $set: {
          isShared: true,
          shareToken,
          updatedAt: now,
        },
      }
    );

    if (updateResult.matchedCount === 0) {
      return NextResponse.json(
        { error: "Meeting could not be shared right now." },
        { status: 409 }
      );
    }

    return NextResponse.json({
      shareUrl: buildPublicShareUrl(request, shareToken),
      isShared: true,
    });
  } catch (error) {
    if (error instanceof MongoNotConfiguredError) {
      return NextResponse.json(
        { error: error.message, code: "MONGODB_URI_MISSING" },
        { status: 503 }
      );
    }

    console.error(`POST /api/meetings/${id}/share failed unexpectedly.`);
    return NextResponse.json(
      { error: "Failed to enable meeting share link." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  ctx: RouteContext<"/api/meetings/[id]/share">
) {
  const { id } = await ctx.params;

  try {
    const auth = await authenticateMeetingOwner(request, id);
    if (!auth.ok) {
      return auth.response;
    }

    const now = new Date();
    const updateResult = await auth.collection.updateOne(
      {
        _id: auth.objectId,
        ownerToken: auth.existing.ownerToken,
      },
      {
        $set: {
          isShared: false,
          shareToken: null,
          updatedAt: now,
        },
      }
    );

    if (updateResult.matchedCount === 0) {
      return NextResponse.json(
        { error: "Meeting not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      isShared: false,
    });
  } catch (error) {
    if (error instanceof MongoNotConfiguredError) {
      return NextResponse.json(
        { error: error.message, code: "MONGODB_URI_MISSING" },
        { status: 503 }
      );
    }

    console.error(`DELETE /api/meetings/${id}/share failed unexpectedly.`);
    return NextResponse.json(
      { error: "Failed to revoke meeting share link." },
      { status: 500 }
    );
  }
}
