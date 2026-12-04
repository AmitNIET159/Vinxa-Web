# Vinxa Live — Consent-First Real-Time AI Meeting Notetaker

> **Zero-bot, browser-native meeting intelligence:** Capture call tab audio and microphone input with explicit participant consent, stream live diarized transcripts (English, Hindi, Hinglish, and auto-detect), bookmark key moments mid-call, and synthesize grounded decisions and action items with Google Gemini.

**Live Deployments:** [Vercel Deployment](https://vinxaweb.vercel.app/) · [Render Deployment](https://vinxa-web.onrender.com) · **Repository:** [AmitNIET159/Vinxa-Web](https://github.com/AmitNIET159/Vinxa-Web)

---

## 1. Problem Statement

Modern distributed teams make critical product, engineering, and operational decisions inside video calls—yet meeting knowledge is routinely lost or fragmented because existing tools fail on three fronts:

1. **Intrusive Meeting Bots:** Traditional AI notetakers join calls as visible third-party bot participants, creating friction, privacy anxiety, and awkwardness in client or sensitive internal meetings.
2. **Unreliable Post-Call Recall & Hallucinated Summaries:** Manual note-taking splits a participant's attention, while generic LLM summarizers frequently hallucinate action items, invent owners, or fail on multilingual / code-switched speech (such as **Hinglish**).
3. **Lack of Auditable Grounding & Privacy Hygiene:** Teams struggle to trace *where* in a meeting a decision happened, raw audio is often uploaded and retained unnecessarily on third-party storage, and sharing recaps externally often requires account creation or exposes internal workspaces.

**Vinxa Live** solves this by moving capture directly into the user's browser, enforcing an upfront consent workflow, keeping raw audio strictly transient, and anchoring every AI-generated decision and action item to verified transcript timestamps.

---

## 2. Our Approach

Vinxa Live is built around five core engineering principles:

1. **Consent-First, Zero-Bot Capture:**
   Before a session begins, a mandatory **Participant Consent Gate** ([`consent-modal.tsx`](src/components/dashboard/consent-modal.tsx)) requires source selection (`tab_and_mic` or `mic_only`), language steering (`Auto-detect`, `Hinglish`, `English`, or `Hindi`), a one-click verbal/chat disclosure script, and explicit confirmation before creating a persisted session. No external bot joins the call.
2. **Browser-Native Dual-Stream Audio Mixing & Transient Media:**
   Using Web APIs (`navigator.mediaDevices.getDisplayMedia` + `getUserMedia` + `AudioContext`), [`useAudioCapture`](src/hooks/use-audio-capture.ts) mixes remote browser tab audio and local microphone input on the client, drives live frequency-bin waveforms, and runs a dedicated **AudioWorklet** ([`pcm16-processor.js`](public/worklets/pcm16-processor.js)) to downsample audio to **16 kHz mono PCM16** in **80 ms frames** (`1280 samples`). Raw `MediaRecorder` audio buffers are never uploaded to our backend or stored in MongoDB and are discarded immediately when capture stops.
3. **Real-Time Multilingual Diarization with Ephemeral Token Security:**
   The server never proxies audio streams. Instead, [`POST /api/stt/token`](src/app/api/stt/token/route.ts) exchanges the server-side `ASSEMBLYAI_API_KEY` for a short-lived (**60-second**) temporary streaming token. The browser streams audio directly over WebSockets to AssemblyAI Streaming v3 (`assemblyai-stt-3-7-realtime`) with speaker diarization (`Speaker A`–`Speaker D`). Word-level overlap and low-confidence turns (`< 0.55`) are explicitly flagged as uncertain (`UNKNOWN`) rather than misattributed ([`speakers.ts`](src/lib/speakers.ts)).
4. **Schema-Enforced, Grounded Gemini Synthesis:**
   On session finalization ([`POST /api/meetings/[id]/finalize`](src/app/api/meetings/%5Bid%5D/finalize/route.ts)), [`generateMeetingNotesFromTranscript`](src/lib/gemini-notes.ts) invokes Google Gemini (`@google/genai`, defaulting to `gemini-3.5-flash-lite`) with a strict JSON schema (`NOTES_RESPONSE_SCHEMA`), prompt-injection isolation (`SYSTEM_INSTRUCTION`), predominant-language preservation, and mandatory `sourceTranscriptId` references validated against persisted transcript lines before saving to MongoDB.
5. **Zero-Auth Friction with Cryptographic Ownership & Read-Only Sharing:**
   Instead of forcing heavy login flows during quick calls, session creation generates a 32-byte cryptographic `ownerToken` stored in browser `localStorage` and verified server-side with `crypto.timingSafeEqual` for transcript updates, finalization, speaker mapping, sharing, and deletion. Shared recaps use revocable 24-byte `base64url` tokens exposed via read-only [`/share/[token]`](src/app/share/%5Btoken%5D/page.tsx) routes that strip internal owner credentials.

---

## 3. System Architecture

```mermaid
flowchart LR
    subgraph Client["Browser Client (Next.js App + Web Audio API)"]
        UI["Dashboard / Live Room / Notes UI"]
        Mixer["Web Audio Mixer (Tab + Mic)"]
        Worklet["AudioWorklet (16 kHz Mono PCM16, 80 ms)"]
        WS["WebSocket Stream Client"]
        Storage["localStorage (ownerToken)"]
    end

    subgraph Server["Next.js 16 App Router Backend"]
        MeetingsAPI["/api/meetings and /api/meetings/:id"]
        TokenAPI["POST /api/stt/token"]
        FinalizeAPI["POST /api/meetings/:id/finalize"]
        ShareAPI["POST / DELETE /api/meetings/:id/share"]
    end

    subgraph External["Cloud Data & AI Services"]
        Mongo[("MongoDB Atlas - meetings")]
        AAI["AssemblyAI Streaming v3 (STT + Diarization)"]
        Gemini["Google Gemini (@google/genai)"]
    end

    UI -->|"Consent + Session Init"| MeetingsAPI
    UI -->|"Request 60s Ephemeral Token"| TokenAPI
    TokenAPI -->|"Mints Temporary Token"| AAI
    Mixer --> Worklet --> WS
    WS <-->|"16 kHz PCM16 / Diarized Turns"| AAI
    UI -->|"PATCH Transcript, Highlights, Mappings"| MeetingsAPI
    UI -->|"Trigger Note Synthesis"| FinalizeAPI
    UI -->|"Enable / Revoke Read-Only Link"| ShareAPI
    Storage -.->|"Owner Verification"| MeetingsAPI
    Storage -.->|"Owner Verification"| FinalizeAPI
    Storage -.->|"Owner Verification"| ShareAPI
    MeetingsAPI <--> Mongo
    FinalizeAPI <--> Mongo
    FinalizeAPI <-->|"Strict JSON Schema + Grounding"| Gemini
    ShareAPI <--> Mongo
```

---

## 4. End-to-End Processing Pipeline

```mermaid
flowchart TD
    S1["1. Consent Gate & Session Creation: POST /api/meetings creates record + 32-byte ownerToken"]
    S2["2. Dual-Stream Audio Capture: getDisplayMedia + getUserMedia mixed via Web Audio API"]
    S3["3. AudioWorklet Resampling: Linear interpolation downsamples to 16 kHz mono PCM16 (80 ms chunks)"]
    S4["4. Live Streaming STT & Diarization: Ephemeral token connects WebSocket to AssemblyAI v3"]
    S5["5. Mid-Call Bookmarks & Incremental Sync: 'H' shortcut bookmarks moments; PATCH persists turns"]
    S6["6. Grounded Note Synthesis: Gemini extracts summary, takeaways, decisions & actions via sourceTranscriptId"]
    S7["7. Post-Call Review & Distribution: Map Speaker A-D names, export Markdown/PDF, or share /share/token"]

    S1 --> S2 --> S3 --> S4 --> S5 --> S6 --> S7
```

### Pipeline Stages Explained
1. **Session Initialization & Consent:** [`StartRecordingButton`](src/components/dashboard/consent-modal.tsx) validates participant consent, title, audio source (`tab_and_mic` or `mic_only`), and language steering (`auto`, `hinglish`, `en`, `hi`), then creates a MongoDB document with status `recording` and returns `{ id, ownerToken }`.
2. **Browser Audio Mixing & Diagnostics:** [`useAudioCapture`](src/hooks/use-audio-capture.ts) acquires tab audio (checking that `"Share tab audio"` was enabled) and microphone input with echo cancellation, noise suppression, and auto-gain control, feeding both live `AnalyserNode` visualizers and a combined `AudioNode` bus.
3. **Real-Time AudioWorklet Downsampling:** [`Pcm16DownsampleProcessor`](public/worklets/pcm16-processor.js) mixes channels to mono, performs linear-interpolation resampling to 16 kHz, quantizes samples to `Int16Array`, and posts 1280-sample (`80 ms`) binary buffers to the main thread.
4. **Streaming Transcription & Speaker Confidence:** [`useLiveTranscription`](src/hooks/use-live-transcription.ts) fetches a 60-second ephemeral token from [`POST /api/stt/token`](src/app/api/stt/token/route.ts), streams PCM16 frames to AssemblyAI Streaming v3, displays live interim text, and normalizes finalized turns (`Speaker A`–`Speaker D` or `UNKNOWN` on overlaps / confidence `< 0.55`).
5. **Mid-Call Bookmarking & Persistence:** Pressing **`H`** (or clicking **Bookmark Moment**) records timestamped highlights (`PersistedHighlightItem`), while incremental `PATCH /api/meetings/[id]` calls persist finalized turns, highlights, and language updates cleanly to MongoDB.
6. **Grounded LLM Finalization:** Clicking **End & Summarize** flushes remaining audio frames, stops capture, and triggers [`POST /api/meetings/[id]/finalize`](src/app/api/meetings/%5Bid%5D/finalize/route.ts). Gemini validates and grounds every decision and action item to an existing `sourceTranscriptId`—rejecting ungrounded or unknown references—and reconciles mid-call bookmarks against finalized turns.
7. **Post-Meeting Editorial Workspace:** Inside [`/meetings/[id]`](src/app/meetings/%5Bid%5D/page.tsx), owners can rename diarized speakers (`Speaker A`–`D` → real names) and re-run note synthesis with updated speaker attribution, jump from any decision/action/bookmark directly to the exact transcript line, export clean **Markdown** or **PDF** (`window.print()`), or toggle a revocable read-only [`/share/[token]`](src/app/share/%5Btoken%5D/page.tsx) link.

---

## 5. Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Framework & UI** | Next.js `16.5.0` (App Router, Turbopack), React `19.3.1`, TypeScript `5`, Tailwind CSS `4.3.3`, shadcn/ui (`@base-ui/react`), Lucide Icons |
| **Audio Processing** | Web Audio API (`AudioContext`, `AnalyserNode`, `AudioWorkletNode`), `MediaDevices` (`getDisplayMedia`, `getUserMedia`) |
| **Real-Time STT & Diarization** | AssemblyAI Streaming v3 (`assemblyai-stt-3-7-realtime`) via ephemeral tokens & WebSockets |
| **AI Note Synthesis** | Google Gemini (`@google/genai` `3.7.0`, `gemini-3.5-flash-lite` default) with structured JSON schema validation |
| **Database** | MongoDB (`mongodb` `7.10.0` Node.js driver / MongoDB Atlas) |
| **Security & Auth** | `node:crypto` (`randomBytes`, `timingSafeEqual` owner verification, `base64url` share tokens) |

---

## 6. Key Implemented Features & Routes

- **Meeting Ledger Dashboard ([`/`](src/app/page.tsx)):** Searchable/filterable ledger of saved meetings with open-action metrics, shared badges, and automatic mock-data fallback in local dev mode when `MONGODB_URI` is unset.
- **Live Recording Room ([`/meetings/[id]/live`](src/app/meetings/%5Bid%5D/live/page.tsx)):** Sticky broadcast control bar, live audio waveform, real-time diarized transcript feed, mid-call bookmarking (`H`), language switcher, and clean session finalization.
- **Post-Meeting Notes Workspace ([`/meetings/[id]`](src/app/meetings/%5Bid%5D/page.tsx)):** Editorial 2-column layout featuring Executive Summary, Key Takeaways, Decisions, Action Items, Bookmarked Moments, Speaker Mapping (`Speaker A`–`D`), Transcript Jump-To-Timestamp, Markdown/PDF export, Share dialog, and owner-verified Delete.
- **Read-Only Shared View ([`/share/[token]`](src/app/share/%5Btoken%5D/page.tsx)):** Zero-login stakeholder recap link served via [`getSharedMeetingByToken`](src/lib/shared-meetings.ts) with editing and owner controls stripped.

---

## 7. Future Works

1. **Rich Decision Details (Owner, Reason & Quoted Evidence):**
   Extend the Gemini extraction schema and MongoDB `decisions` model so every recorded decision captures not only the decision statement and timestamp, but also the **Decision Owner** (who approved or drove the call), the **Reason / Rationale** (why alternatives were rejected or why the choice was made), and **Quoted Evidence** (a verbatim excerpt from the anchored `sourceTranscriptId` turn) for audit-ready decision logs.
2. **Topic-Based Bookmarking:**
   Evolve mid-call highlights from untyped timestamps into **Topic-Tagged Bookmarks** (e.g., *Architecture*, *Pricing*, *Risks*, *Release*, or user-defined custom tags) with AI-assisted auto-categorization, enabling teams to filter both single meetings and cross-meeting archives by topic.
3. **Live Read-Only Sharing of Transcripts:**
   Upgrade [`/share/[token]`](src/app/share/%5Btoken%5D/page.tsx) from a post-meeting snapshot (`status === "ready"`) to support **live spectator streaming** while a meeting is still in `recording` state—pushing real-time finalized speaker turns and mid-call bookmarks via WebSockets or Server-Sent Events (SSE) so remote stakeholders can follow along live without joining the call.
4. **Automatic Speaker Recognition from Stored Employee Audio Samples:**
   Introduce an optional, consented **Voice Profile Enrollment** store where employees record a short reference audio sample. During live or post-call processing, speaker embeddings extracted from diarized segments (`Speaker A`–`Speaker D`) will be matched via cosine similarity against enrolled employee voiceprints to automatically resolve real participant names without manual post-meeting speaker mapping.

---

## 8. Local Setup & Environment Configuration

### Prerequisites
- Node.js `20+` and `npm`
- MongoDB Atlas (or local MongoDB instance)
- [AssemblyAI API Key](https://www.assemblyai.com/) (for real-time streaming STT)
- [Google Gemini API Key](https://aistudio.google.com/) (for structured note generation)

### 1. Clone & Install
```bash
git clone https://github.com/AmitNIET159/Vinxa-Web.git
cd Vinxa-Web
npm install
```

### 2. Configure Environment Variables
Create a `.env.local` file in the project root (automatically ignored by `.gitignore`) based on [`.env.example`](.env.example):

```env
MONGODB_URI=your_mongodb_connection_string
ASSEMBLYAI_API_KEY=your_assemblyai_api_key
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-3.5-flash-lite
```

> **Note:** `GEMINI_MODEL` is optional and defaults to `gemini-3.5-flash-lite`. Never commit `.env` or `.env.local` to version control.

### 3. Run Locally
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in a Chromium browser (Chrome or Edge recommended for full `getDisplayMedia` tab-audio capture support).

### Production Deployment (Vercel / Render)
- **Build Command:** `npm ci && npm run build`
- **Start Command:** `npm run start`
- Add `MONGODB_URI`, `ASSEMBLYAI_API_KEY`, `GEMINI_API_KEY`, and `GEMINI_MODEL` in your hosting provider's environment settings, and ensure your hosting provider's outbound IPs (or `0.0.0.0/0`) are permitted in **MongoDB Atlas → Network Access**.
