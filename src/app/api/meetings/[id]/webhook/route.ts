import { ObjectId } from "mongodb";
import { NextResponse, type NextRequest } from "next/server";
import {
  ActionWebhookError,
  buildActionWebhookPayload,
  deliverActionWebhookPayload,
  isActionWebhookConfigured,
} from "@/lib/action-webhook";
import {
  getMeetingsCollection,
  MongoNotConfiguredError,
} from "@/lib/mongodb";
import { tokensMatch } from "@/lib/owner-token-server";

function resolvePublicOrigin(request: NextRequest): string | null {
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
    return `${protocol}://${host}`;
  }

  if (request.nextUrl.origin && request.nextUrl.origin !== "null") {
    return request.nextUrl.origin;
  }

  return null;
}

export async function GET(
  _request: NextRequest,
  ctx: RouteContext<"/api/meetings/[id]/webhook">
) {
  const { id } = await ctx.params;
  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Invalid meeting ID." }, { status: 400 });
  }

  // Expose ONLY boolean availability — never the configured URL or any secrets.
  return NextResponse.json(
    { configured: isActionWebhookConfigured() },
    { status: 200 }
  );
}

export async function POST(
  request: NextRequest,
  ctx: RouteContext<"/api/meetings/[id]/webhook">
) {
  const { id } = await ctx.params;

  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Invalid meeting ID." }, { status: 400 });
  }

  if (!isActionWebhookConfigured()) {
    return NextResponse.json(
      {
        error: "Action webhook delivery is not configured on the server.",
        code: "ACTION_WEBHOOK_NOT_CONFIGURED",
      },
      { status: 503 }
    );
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

  const rawPayload = body as { ownerToken?: unknown };
  const ownerToken =
    typeof rawPayload.ownerToken === "string"
      ? rawPayload.ownerToken.trim()
      : "";

  if (!ownerToken) {
    return NextResponse.json(
      { error: "ownerToken is required in the request body." },
      { status: 400 }
    );
  }

  try {
    const collection = await getMeetingsCollection();
    const objectId = new ObjectId(id);

    const doc = await collection.findOne(
      { _id: objectId },
      {
        projection: {
          title: 1,
          createdAt: 1,
          status: 1,
          isShared: 1,
          shareToken: 1,
          ownerToken: 1,
          actionItems: 1,
          speakerMappings: 1,
        },
      }
    );

    if (!doc) {
      return NextResponse.json(
        { error: "Meeting not found." },
        { status: 404 }
      );
    }

    if (!doc.ownerToken || !tokensMatch(doc.ownerToken, ownerToken)) {
      return NextResponse.json(
        {
          error:
            "You can only send action items from the browser that created this meeting.",
        },
        { status: 403 }
      );
    }

    if (doc.status !== "ready") {
      return NextResponse.json(
        {
          error:
            "Action items can only be sent after meeting notes have finished generating.",
          code: "MEETING_NOT_READY",
        },
        { status: 409 }
      );
    }

    if (!Array.isArray(doc.actionItems) || doc.actionItems.length === 0) {
      return NextResponse.json(
        {
          error: "This meeting has no action items to send.",
          code: "NO_ACTION_ITEMS",
        },
        { status: 400 }
      );
    }

    const webhookPayload = buildActionWebhookPayload(
      doc,
      resolvePublicOrigin(request)
    );
    const result = await deliverActionWebhookPayload(webhookPayload);

    return NextResponse.json({
      delivered: true,
      sentCount: result.sentCount,
    });
  } catch (error) {
    if (error instanceof MongoNotConfiguredError) {
      return NextResponse.json(
        { error: error.message, code: "MONGODB_URI_MISSING" },
        { status: 503 }
      );
    }

    if (error instanceof ActionWebhookError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }

    console.error(`POST /api/meetings/${id}/webhook failed.`);
    return NextResponse.json(
      { error: "Failed to deliver action items to webhook." },
      { status: 500 }
    );
  }
}
