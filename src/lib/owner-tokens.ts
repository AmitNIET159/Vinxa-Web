"use client";

const OWNER_TOKEN_PREFIX = "vinxa:ownerToken:";

export function saveOwnerToken(meetingId: string, ownerToken: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${OWNER_TOKEN_PREFIX}${meetingId}`, ownerToken);
  } catch {
    // Ignore storage quota or private-browsing errors.
  }
}

export function getOwnerToken(meetingId: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(`${OWNER_TOKEN_PREFIX}${meetingId}`);
  } catch {
    return null;
  }
}

export function removeOwnerToken(meetingId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(`${OWNER_TOKEN_PREFIX}${meetingId}`);
  } catch {
    // Ignore storage access errors.
  }
}

export interface OwnedMeetingCredential {
  id: string;
  ownerToken: string;
}

export function getAllOwnedMeetingCredentials(): OwnedMeetingCredential[] {
  if (typeof window === "undefined") return [];
  const results: OwnedMeetingCredential[] = [];
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key || !key.startsWith(OWNER_TOKEN_PREFIX)) continue;
      const id = key.slice(OWNER_TOKEN_PREFIX.length).trim();
      const ownerToken = window.localStorage.getItem(key)?.trim() ?? "";
      if (id && ownerToken) {
        results.push({ id, ownerToken });
      }
    }
  } catch {
    return [];
  }
  return results;
}
