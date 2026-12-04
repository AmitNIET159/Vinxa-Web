import { NextResponse, type NextRequest } from "next/server";
import { sendGnaniAudioChunk } from "@/lib/dev-gnani";

const SESSION_ID_PATTERN = /^[a-zA-Z0-9_-]{8,80}$/;
const MAX_PCM_CHUNK_BYTES = 65536;

export async function POST(request: NextRequest) {
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.json(
      { error: "Gnani comparison endpoint is available in development only." },
      { status: 404 }
    );
  }

  const sessionId =
    request.nextUrl.searchParams.get("sessionId")?.trim() ?? "";
  if (!SESSION_ID_PATTERN.test(sessionId)) {
    return NextResponse.json(
      { error: "Invalid Gnani sessionId." },
      { status: 400 }
    );
  }

  let body: ArrayBuffer;
  try {
    body = await request.arrayBuffer();
  } catch {
    return NextResponse.json(
      { error: "Unable to read PCM audio payload." },
      { status: 400 }
    );
  }

  if (
    body.byteLength === 0 ||
    body.byteLength > MAX_PCM_CHUNK_BYTES ||
    body.byteLength % 2 !== 0
  ) {
    return NextResponse.json(
      { error: "Invalid 16-bit PCM audio frame size." },
      { status: 400 }
    );
  }

  const result = sendGnaniAudioChunk(sessionId, Buffer.from(body));
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({ ok: true });
}
