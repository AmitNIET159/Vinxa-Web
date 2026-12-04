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
