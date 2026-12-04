import { timingSafeEqual } from "node:crypto";

/**
 * Constant-time comparison between a stored meeting owner token and a caller-supplied token.
 */
export function tokensMatch(expected: string, provided: string): boolean {
  const expectedBuf = Buffer.from(expected, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return timingSafeEqual(expectedBuf, providedBuf);
}
