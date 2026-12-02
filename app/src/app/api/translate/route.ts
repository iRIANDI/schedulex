import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { instantLocalTranslate } from "@/lib/bilingual-translate";

const TranslateSchema = z.object({
  text: z.string().trim().min(1).max(240),
  from: z.enum(["id", "en"]),
  to: z.enum(["id", "en"]),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = TranslateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid translate payload" }, { status: 400 });
    }

    const { text, from, to } = parsed.data;
    if (from === to) {
      return NextResponse.json({ translated: text, engine: "passthrough" });
    }

    // Layer 1: Instant curated local dictionary for common lessons & courses
    const localHit = instantLocalTranslate(text, from, to, true);
    if (localHit) {
      return NextResponse.json({ translated: localHit, engine: "curated-dictionary" });
    }

    // Layer 2: Free Google Translate server-side endpoint (no API key needed, zero CORS)
    try {
      const endpoint = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
        from
      )}&tl=${encodeURIComponent(to)}&dt=t&q=${encodeURIComponent(text)}`;
      const res = await fetch(endpoint, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; ScheduleX/1.0)",
        },
        signal: AbortSignal.timeout(4500),
      });
      if (res.ok) {
        const raw = (await res.json()) as unknown;
        if (Array.isArray(raw) && Array.isArray(raw[0])) {
          const joined = (raw[0] as unknown[])
            .map((seg) => (Array.isArray(seg) && typeof seg[0] === "string" ? seg[0] : ""))
            .join("")
            .trim();
          if (joined) {
            return NextResponse.json({ translated: joined, engine: "google-translate" });
          }
        }
      }
    } catch {
      // Fall through to Layer 3 heuristic
    }

    // Layer 3: Smart offline heuristic fallback
    const heuristic = instantLocalTranslate(text, from, to, false) || text;
    return NextResponse.json({ translated: heuristic, engine: "offline-heuristic" });
  } catch {
    return NextResponse.json({ error: "Translation error" }, { status: 500 });
  }
}
