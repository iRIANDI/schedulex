/**
 * Isomorphic Base64URL opaque keyset cursor encoder/decoder (works in Browser + Node).
 */

function toBase64Url(str: string): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(str, "utf-8").toString("base64url");
  }
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(b64url: string): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(b64url, "base64url").toString("utf-8");
  }
  const b64 = b64url.replace(/-/g, "+").replace(/_/g, "/");
  const pad = b64.length % 4 === 0 ? "" : "=".repeat(4 - (b64.length % 4));
  const bin = atob(b64 + pad);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export interface CatalogKeysetCursor {
  /** "id" for pure O(log N + K) IndexedDB keyset seek; "rank" for scored full-text keyset */
  m: "id" | "rank";
  s: number;
  id: string;
}

export function encodeCatalogCursor(cursor: CatalogKeysetCursor): string {
  return toBase64Url(JSON.stringify(cursor));
}

export function decodeCatalogCursor(raw: string | null | undefined): CatalogKeysetCursor | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(fromBase64Url(raw)) as Partial<CatalogKeysetCursor>;
    if (
      (parsed.m === "id" || parsed.m === "rank") &&
      typeof parsed.s === "number" &&
      typeof parsed.id === "string" &&
      parsed.id.length > 0
    ) {
      return { m: parsed.m, s: parsed.s, id: parsed.id };
    }
    // Backward compatibility with legacy { score, id } format
    const legacy = parsed as { score?: unknown; id?: unknown };
    if (typeof legacy.score === "number" && typeof legacy.id === "string" && legacy.id.length > 0) {
      return { m: "rank", s: legacy.score, id: legacy.id };
    }
    return null;
  } catch {
    return null;
  }
}

export interface TimestampKeysetCursor {
  ts: string;
  id: string;
}

export function encodeTimestampCursor(ts: string, id: string): string {
  return toBase64Url(JSON.stringify({ ts, id }));
}

export function decodeTimestampCursor(
  raw: string | null | undefined
): TimestampKeysetCursor | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(fromBase64Url(raw)) as Partial<TimestampKeysetCursor>;
    if (typeof parsed.ts === "string" && typeof parsed.id === "string" && parsed.id.length > 0) {
      return { ts: parsed.ts, id: parsed.id };
    }
    return null;
  } catch {
    return null;
  }
}
