import * as dns from "node:dns";
import { MongoClient, type Collection, type ObjectId } from "mongodb";
import type { MeetingLanguageMode } from "@/lib/languages";
import type {
  AudioSourceMode,
  MeetingStatus,
  PersistedActionItem,
  PersistedDecisionItem,
  PersistedHighlightItem,
  PersistedTranscriptItem,
} from "@/types/meeting";

export class MongoNotConfiguredError extends Error {
  constructor() {
    super(
      "MONGODB_URI is not configured. Add your MongoDB connection string to .env.local."
    );
    this.name = "MongoNotConfiguredError";
  }
}

export interface MeetingDbDocument {
  _id: ObjectId;
  title: string;
  sourceMode: AudioSourceMode;
  languageMode?: MeetingLanguageMode;
  detectedLanguage?: string | null;
  consentConfirmedAt: Date;
  status: MeetingStatus;
  createdAt: Date;
  updatedAt: Date;
  transcript: PersistedTranscriptItem[];
  highlights?: PersistedHighlightItem[];
  speakerMappings?: Record<string, string>;
  summary: string | null;
  keyTakeaways?: string[];
  decisions: PersistedDecisionItem[];
  actionItems: PersistedActionItem[];
  isShared: boolean;
  shareToken: string | null;
  ownerToken: string;
}

declare global {
  var _vinxaMongoClientPromise: Promise<MongoClient> | undefined;
  var _vinxaMongoUri: string | undefined;
}

export function isMongoConfigured(): boolean {
  return Boolean(process.env.MONGODB_URI?.trim());
}

function resolveDbName(uri: string): string {
  try {
    const parsed = new URL(uri);
    const pathDb = parsed.pathname.replace(/^\/+/, "").trim();
    return pathDb.length > 0 ? pathDb : "vinxa_live";
  } catch {
    return "vinxa_live";
  }
}

function ensureSrvDnsServers(uri: string): void {
  if (!uri.startsWith("mongodb+srv://")) return;

  try {
    const servers = dns.getServers();
    const onlyLoopback =
      servers.length === 0 ||
      servers.every((addr) => addr === "127.0.0.1" || addr === "::1");
    if (onlyLoopback) {
      dns.setServers(["1.1.1.1", "8.8.8.8"]);
    }
  } catch {
    // Ignore if dns.setServers is unsupported in a restricted runtime.
  }
}

/**
 * Returns a cached MongoClient promise reused across hot reloads in Next.js server routes.
 */
export async function getMongoClient(): Promise<MongoClient> {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    throw new MongoNotConfiguredError();
  }

  if (
    !globalThis._vinxaMongoClientPromise ||
    globalThis._vinxaMongoUri !== uri
  ) {
    ensureSrvDnsServers(uri);
    const client = new MongoClient(uri, {
      serverSelectionTimeoutMS: 8000,
    });

    globalThis._vinxaMongoUri = uri;
    globalThis._vinxaMongoClientPromise = client.connect().catch(async (err) => {
      const message = err instanceof Error ? err.message : String(err);
      if (uri.startsWith("mongodb+srv://") && message.includes("querySrv")) {
        try {
          dns.setServers(["1.1.1.1", "8.8.8.8"]);
          const retryClient = new MongoClient(uri, {
            serverSelectionTimeoutMS: 8000,
          });
          return await retryClient.connect();
        } catch (retryErr) {
          globalThis._vinxaMongoClientPromise = undefined;
          throw retryErr;
        }
      }
      globalThis._vinxaMongoClientPromise = undefined;
      throw err;
    });
  }

  return globalThis._vinxaMongoClientPromise;
}

/**
 * Returns the typed `meetings` collection from MongoDB.
 */
export async function getMeetingsCollection(): Promise<
  Collection<MeetingDbDocument>
> {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    throw new MongoNotConfiguredError();
  }
  const client = await getMongoClient();
  const db = client.db(resolveDbName(uri));
  return db.collection<MeetingDbDocument>("meetings");
}
