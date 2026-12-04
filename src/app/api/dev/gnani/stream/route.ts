import { NextResponse, type NextRequest } from "next/server";
import { closeGnaniSession, startGnaniSession } from "@/lib/dev-gnani";

const SESSION_ID_PATTERN = /^[a-zA-Z0-9_-]{8,80}$/;

function isDevelopment(): boolean {
  return process.env.NODE_ENV === "development";
}

export async function GET(request: NextRequest) {
  if (!isDevelopment()) {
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

  if (!process.env.GNANI_API_KEY?.trim()) {
    return NextResponse.json(
      {
        error:
          "GNANI_API_KEY is not configured on the server. Add it to .env.local to enable comparison testing.",
      },
      { status: 503 }
    );
  }

  const encoder = new TextEncoder();
  let cleanupStarted = false;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const pushSse = (eventName: string, data: Record<string, unknown>) => {
        if (cleanupStarted) return;
        try {
          const line = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
          controller.enqueue(encoder.encode(line));
        } catch {
          // Stream closed by client.
        }
      };

      const started = startGnaniSession(sessionId, (eventName, payload) => {
        pushSse(eventName, payload);
        if (eventName === "closed") {
          cleanupStarted = true;
          try {
            controller.close();
          } catch {
            // Already closed.
          }
        }
      });

      if (!started.ok) {
        pushSse("provider_error", { message: started.error });
        cleanupStarted = true;
        controller.close();
        return;
      }

      const heartbeat = setInterval(() => {
        if (cleanupStarted) {
          clearInterval(heartbeat);
          return;
        }
        try {
          controller.enqueue(encoder.encode(": keepalive\n\n"));
        } catch {
          clearInterval(heartbeat);
        }
      }, 15000);

      const handleAbort = () => {
        if (cleanupStarted) return;
        cleanupStarted = true;
        clearInterval(heartbeat);
        closeGnaniSession(sessionId);
        try {
          controller.close();
        } catch {
          // Already closed.
        }
      };

      request.signal.addEventListener("abort", handleAbort, { once: true });
    },
    cancel() {
      cleanupStarted = true;
      closeGnaniSession(sessionId);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

export async function DELETE(request: NextRequest) {
  if (!isDevelopment()) {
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

  closeGnaniSession(sessionId);
  return NextResponse.json({ closed: true });
}
