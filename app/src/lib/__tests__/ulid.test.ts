import { describe, expect, it } from "vitest";
import { deterministicUlid, generateUlid, isValidUlid } from "@/lib/ulid";

describe("ULID generator (distributed O(1) cursor keys)", () => {
  it("generates valid 26-char Crockford Base32 ULIDs strictly monotonic within the same millisecond", () => {
    const fixedTs = 1764760000000;
    const ids = Array.from({ length: 10 }, () => generateUlid(fixedTs));

    for (let i = 0; i < ids.length; i++) {
      expect(ids[i]).toHaveLength(26);
      expect(isValidUlid(ids[i])).toBe(true);
      if (i > 0) {
        expect(ids[i] > ids[i - 1]).toBe(true);
      }
    }
  });

  it("rejects malformed or non-ULID strings", () => {
    expect(isValidUlid("")).toBe(false);
    expect(isValidUlid("not-a-ulid")).toBe(false);
    expect(isValidUlid("9ZZZZZZZZZZZZZZZZZZZZZZZZZ")).toBe(false); // first char must be 0-7
  });

  it("produces stable deterministic ULIDs for seeded catalog keys", () => {
    const a = deterministicUlid("seed:math:01");
    const b = deterministicUlid("seed:math:01");
    const c = deterministicUlid("seed:music:01");
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(isValidUlid(a)).toBe(true);
  });
});
