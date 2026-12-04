import { NextResponse } from "next/server";

const ASSEMBLYAI_TOKEN_ENDPOINT = "https://token.assemblyai.com/v1/token";
const TOKEN_EXPIRY_SECONDS = 60;
const MAX_SESSION_DURATION_SECONDS = 3600;

export async function POST() {
  const apiKey = process.env.ASSEMBLYAI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "ASSEMBLYAI_API_KEY is not configured on the server. Add it to .env.local to enable live transcription.",
      },
      { status: 503 }
    );
  }

  try {
    const upstreamResponse = await fetch(ASSEMBLYAI_TOKEN_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        product: "streaming",
        expires_in_seconds: TOKEN_EXPIRY_SECONDS,
        max_session_duration_seconds: MAX_SESSION_DURATION_SECONDS,
      }),
      cache: "no-store",
    });

    const data = (await upstreamResponse.json().catch(() => null)) as {
      token?: unknown;
      error?: unknown;
    } | null;

    if (!upstreamResponse.ok || !data || typeof data.token !== "string") {
      const upstreamError =
        data && typeof data.error === "string"
          ? data.error
          : "AssemblyAI rejected the temporary streaming token request.";

      return NextResponse.json(
        { error: upstreamError },
        { status: upstreamResponse.status >= 400 ? 502 : 500 }
      );
    }

    return NextResponse.json({ token: data.token }, { status: 200 });
  } catch {
    return NextResponse.json(
      {
        error:
          "Unable to reach AssemblyAI token service. Check your network connection and retry.",
      },
      { status: 502 }
    );
  }
}
