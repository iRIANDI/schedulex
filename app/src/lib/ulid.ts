/**
 * Spec-compliant Crockford Base32 ULID generator (zero external dependencies).
 * Produces lexicographically sortable 26-character identifiers:
 *   - 10 chars: 48-bit UTC millisecond timestamp
 *   - 16 chars: 80-bit monotonic cryptographic randomness
 */

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const ULID_REGEX = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;

let lastTimeMs = -1;
const lastRandomBytes = new Uint8Array(10);

function fillRandomBytes(target: Uint8Array): void {
  if (
    typeof globalThis !== "undefined" &&
    globalThis.crypto &&
    typeof globalThis.crypto.getRandomValues === "function"
  ) {
    globalThis.crypto.getRandomValues(target);
    return;
  }
  for (let i = 0; i < target.length; i++) {
    target[i] = Math.floor(Math.random() * 256);
  }
}

function incrementBytes(bytes: Uint8Array): boolean {
  for (let i = bytes.length - 1; i >= 0; i--) {
    if (bytes[i] < 255) {
      bytes[i] += 1;
      return true;
    }
    bytes[i] = 0;
  }
  return false;
}

function encodeTime48(timeMs: number): string {
  let t = Math.max(0, Math.floor(timeMs));
  let out = "";
  for (let i = 0; i < 10; i++) {
    out = CROCKFORD[t % 32] + out;
    t = Math.floor(t / 32);
  }
  return out;
}

function encodeRandom80(bytes: Uint8Array): string {
  // Encode 10 bytes (80 bits) into 16 Crockford Base32 characters (5 bits each)
  let out = "";
  let buffer = 0;
  let bits = 0;
  for (let i = 0; i < 10; i++) {
    buffer = (buffer << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += CROCKFORD[(buffer >>> bits) & 31];
    }
  }
  return out;
}

/**
 * Generate a monotonic 26-char ULID safe for distributed databases & O(1) keyset cursors.
 */
export function generateUlid(timestampMs: number = Date.now()): string {
  const now = Math.max(0, Math.floor(timestampMs));
  if (now === lastTimeMs) {
    if (!incrementBytes(lastRandomBytes)) {
      fillRandomBytes(lastRandomBytes);
    }
  } else {
    lastTimeMs = now;
    fillRandomBytes(lastRandomBytes);
  }
  return encodeTime48(now) + encodeRandom80(lastRandomBytes);
}

/**
 * Generate a stable, deterministic 26-char ULID for built-in Skill Tree catalog entries
 * so re-running parse-skills never breaks existing schedule_blocks.catalog_object_id FKs.
 */
export function deterministicUlid(
  canonicalKey: string,
  orderBucketMs: number = 1700000000000
): string {
  // Derive 80 deterministic bits via 3 independent FNV-1a / Murmur-mixed 32-bit hashes
  const seeds = [0x811c9dc5, 0x9e3779b1, 0x85ebca77];
  const hashes = seeds.map((seed, sIdx) => {
    let h = seed >>> 0;
    const input = `${sIdx}:${canonicalKey}`;
    for (let i = 0; i < input.length; i++) {
      h ^= input.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    // Final avalanche mix
    h ^= h >>> 16;
    h = Math.imul(h, 0x85ebca6b) >>> 0;
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35) >>> 0;
    h ^= h >>> 16;
    return h >>> 0;
  });

  const bytes = new Uint8Array(10);
  bytes[0] = (hashes[0] >>> 24) & 0xff;
  bytes[1] = (hashes[0] >>> 16) & 0xff;
  bytes[2] = (hashes[0] >>> 8) & 0xff;
  bytes[3] = hashes[0] & 0xff;
  bytes[4] = (hashes[1] >>> 24) & 0xff;
  bytes[5] = (hashes[1] >>> 16) & 0xff;
  bytes[6] = (hashes[1] >>> 8) & 0xff;
  bytes[7] = hashes[1] & 0xff;
  bytes[8] = (hashes[2] >>> 24) & 0xff;
  bytes[9] = (hashes[2] >>> 16) & 0xff;

  return encodeTime48(orderBucketMs) + encodeRandom80(bytes);
}

export function isValidUlid(value: string): boolean {
  return ULID_REGEX.test(value);
}
