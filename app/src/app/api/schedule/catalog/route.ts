import { NextRequest, NextResponse } from "next/server";
import type {
  CatalogObjectKind,
  CatalogSearchPage,
  ScheduleCatalogObject,
  ScheduleCategory,
} from "@/types/schedule";
import { matchesAgeFilter } from "@/lib/age-progression";
import { decodeCatalogCursor, encodeCatalogCursor } from "@/lib/cursor";
import { scheduleCatalogSeed } from "@/lib/schedule-catalog-seed";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const query = (searchParams.get("q") || "").trim();
  const ageRaw = searchParams.get("age");
  const age = ageRaw !== null && ageRaw !== "" ? Number(ageRaw) : null;
  const includeAllAges = searchParams.get("allAges") === "1";
  const phaseRaw = searchParams.get("phase");
  const phase = phaseRaw !== null && phaseRaw !== "" ? Number(phaseRaw) : null;
  const kind = (searchParams.get("kind") || "all") as CatalogObjectKind | "all";
  const category = (searchParams.get("category") || "all") as ScheduleCategory | "all";
  const limit = Math.min(Math.max(Number(searchParams.get("limit") || 30), 1), 100);
  const cursorObj = decodeCatalogCursor(searchParams.get("cursor"));

  // 1. Try Supabase O(1) keyset-paginated RPC first when configured
  if (
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    try {
      const supabase = await createClient();
      const { data, error } = await supabase.rpc("search_schedule_catalog", {
        p_query: query,
        p_age: age !== null && !Number.isNaN(age) ? age : null,
        p_include_all_ages: includeAllAges,
        p_phase: phase !== null && !Number.isNaN(phase) ? phase : null,
        p_object_kind: kind,
        p_category: category,
        p_cursor_score: cursorObj?.s ?? null,
        p_cursor_id: cursorObj?.id ?? null,
        p_limit: limit + 1, // Request 1 extra row for exact O(1) hasMore detection
      });

      if (!error && Array.isArray(data) && data.length > 0) {
        const hasMore = data.length > limit;
        const pageRows = hasMore ? data.slice(0, limit) : data;
        const mapped: ScheduleCatalogObject[] = pageRows.map(
          (r: Record<string, unknown>) => ({
            id: String(r.id),
            catalogKey: r.catalog_key ? String(r.catalog_key) : undefined,
            slug: String(r.slug),
            parentSkillSlug: String(r.parent_skill_slug),
            phase: Number(r.phase),
            objectKind: r.object_kind as CatalogObjectKind,
            title: String(r.title),
            summary: String(r.summary || ""),
            category: r.category as ScheduleCategory,
            minAge: Number(r.min_age),
            maxAge: Number(r.max_age),
            ageBandKey: (r.age_band_key as ScheduleCatalogObject["ageBandKey"]) || "all",
            defaultDurationMin: Number(r.default_duration_min || 30),
            sabbathAllowed: Boolean(r.sabbath_allowed),
            tags: Array.isArray(r.tags) ? (r.tags as string[]) : [],
            searchKeywords: r.search_keywords ? String(r.search_keywords) : "",
            tokens: [],
            ageGuidance:
              (r.age_guidance as ScheduleCatalogObject["ageGuidance"]) || undefined,
            version: Number(r.version || 1),
            updatedAt: String(r.updated_at || new Date().toISOString()),
          })
        );

        const last = pageRows[pageRows.length - 1] as Record<string, unknown>;
        const nextCursor =
          hasMore && last
            ? encodeCatalogCursor({
                m: query ? "rank" : "id",
                s: Number(last.rank_score ?? 1),
                id: String(last.id),
              })
            : null;

        const resp: CatalogSearchPage = {
          items: mapped,
          hasMore,
          nextCursor,
          totalMatchedEstimate: hasMore ? mapped.length + 1 : mapped.length,
          source: "supabase",
        };
        const hasAuthCookie = request.cookies
          .getAll()
          .some((c) => c.name.startsWith("sb-"));
        return NextResponse.json(resp, {
          headers: hasAuthCookie
            ? { "Cache-Control": "private, max-age=15" }
            : { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" },
        });
      }
    } catch {
      // Fall through cleanly to keyset-paginated dynamic seed index
    }
  }

  // 2. O(1) Keyset-paginated fallback over dynamic Skill Tree seed (ZERO OFFSET!)
  const qLower = query.toLowerCase();
  const terms = qLower
    .replace(/[^a-z0-9\u4e00-\u9fff\u3040-\u30ff]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  const filtered = scheduleCatalogSeed.filter((item) => {
    if (phase !== null && !Number.isNaN(phase) && item.phase !== phase) return false;
    if (kind !== "all" && item.objectKind !== kind) return false;
    if (category !== "all" && item.category !== category) return false;
    if (!matchesAgeFilter(item, age, includeAllAges)) return false;
    if (terms.length > 0) {
      const hay = `${item.title} ${item.summary} ${item.parentSkillSlug} ${item.searchKeywords ?? ""} ${item.tags.join(" ")}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    }
    return true;
  });

  if (!qLower) {
    const sorted = [...filtered].sort((a, b) => a.id.localeCompare(b.id));
    const after = cursorObj ? sorted.filter((x) => x.id > cursorObj.id) : sorted;
    const hasMore = after.length > limit;
    const pageSlice = after.slice(0, limit);
    const lastEntry = pageSlice[pageSlice.length - 1];
    const response: CatalogSearchPage = {
      items: pageSlice,
      hasMore,
      nextCursor:
        hasMore && lastEntry
          ? encodeCatalogCursor({ m: "id", s: 1, id: lastEntry.id })
          : null,
      totalMatchedEstimate: sorted.length,
      source: "memory",
    };
    return NextResponse.json(response);
  }

  const scored = filtered
    .map((item) => {
      let score = 1;
      const lowTitle = item.title.toLowerCase();
      if (lowTitle === qLower) score += 10;
      else if (lowTitle.startsWith(qLower)) score += 6;
      else if (lowTitle.includes(qLower)) score += 4;
      else if ((item.searchKeywords ?? "").toLowerCase().includes(qLower)) score += 3;
      if (item.objectKind === "skill") score += 2;
      else if (item.objectKind === "age_milestone") score += 1.5;
      return { item, score };
    })
    .sort((a, b) => b.score - a.score || a.item.id.localeCompare(b.item.id));

  const afterCursor = cursorObj
    ? scored.filter(
        (x) =>
          x.score < cursorObj.s ||
          (x.score === cursorObj.s && x.item.id > cursorObj.id)
      )
    : scored;

  const hasMore = afterCursor.length > limit;
  const pageSlice = afterCursor.slice(0, limit);
  const lastEntry = pageSlice[pageSlice.length - 1];
  const nextCursor =
    hasMore && lastEntry
      ? encodeCatalogCursor({ m: "rank", s: lastEntry.score, id: lastEntry.item.id })
      : null;

  const response: CatalogSearchPage = {
    items: pageSlice.map((p) => p.item),
    hasMore,
    nextCursor,
    totalMatchedEstimate: scored.length,
    source: "memory",
  };
  return NextResponse.json(response);
}
