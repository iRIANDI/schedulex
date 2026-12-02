import { NextRequest, NextResponse } from "next/server";
import { createClient as createSupabaseAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { decodeTimestampCursor, encodeTimestampCursor } from "@/lib/cursor";
import { deterministicUlid, generateUlid, isValidUlid } from "@/lib/ulid";

function isAuthorizedWebhook(request: NextRequest): boolean {
  const secret = process.env.SCHEDULE_SYNC_SECRET;
  if (!secret) return false;
  const headerToken = request.headers.get("x-sync-token");
  return Boolean(headerToken && headerToken === secret);
}

function getWebhookAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createSupabaseAdminClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function normalizeUlid(raw: unknown, fallbackSeed?: string): string {
  const s = typeof raw === "string" ? raw.trim() : "";
  if (isValidUlid(s)) return s;
  if (s && fallbackSeed) return deterministicUlid(`${fallbackSeed}:${s}`);
  if (s) return deterministicUlid(`legacy:${s}`);
  return generateUlid();
}

export async function GET(request: NextRequest) {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return NextResponse.json(
      {
        blocks: [],
        hasMore: false,
        nextCursor: null,
        mode: "offline-only",
        message: "Supabase env not configured",
      },
      { status: 200 }
    );
  }

  try {
    const webhookOk = isAuthorizedWebhook(request);
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user && !webhookOk) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Use service-role admin client for verified Google Sheets webhook calls
    const dbClient = user ? supabase : getWebhookAdminClient();
    const targetUserId =
      user?.id ||
      request.headers.get("x-user-id") ||
      process.env.SCHEDULE_SYNC_USER_ID ||
      null;

    if (!dbClient || !targetUserId) {
      return NextResponse.json(
        {
          error:
            "Webhook sync requires SUPABASE_SERVICE_ROLE_KEY and SCHEDULE_SYNC_USER_ID (or authenticated user session).",
        },
        { status: 400 }
      );
    }

    const since = request.nextUrl.searchParams.get("since");
    const profileIdFilter = request.nextUrl.searchParams.get("profileId");
    const cursor = decodeTimestampCursor(request.nextUrl.searchParams.get("cursor"));
    const limit = Math.min(
      Math.max(Number(request.nextUrl.searchParams.get("limit") || 200), 1),
      500
    );

    // Strict O(1) keyset cursor pagination ordered by (updated_at asc, id asc) — ZERO OFFSET
    let query = dbClient
      .from("schedule_blocks")
      .select("*")
      .eq("user_id", targetUserId)
      .order("updated_at", { ascending: true })
      .order("id", { ascending: true })
      .limit(limit + 1);

    if (profileIdFilter && isValidUlid(profileIdFilter)) {
      query = query.eq("profile_id", profileIdFilter);
    }
    if (since) {
      query = query.gte("updated_at", since);
    }
    if (cursor) {
      query = query.or(
        `updated_at.gt.${cursor.ts},and(updated_at.eq.${cursor.ts},id.gt.${cursor.id})`
      );
    }

    const { data, error } = await query;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const rawRows = (data ?? []) as Array<Record<string, unknown>>;
    const hasMore = rawRows.length > limit;
    const pageRows = hasMore ? rawRows.slice(0, limit) : rawRows;

    const blocks = pageRows.map((b) => ({
      id: String(b.id),
      profileId: String(b.profile_id),
      catalogObjectId: b.catalog_object_id ? String(b.catalog_object_id) : null,
      skillSlug: b.skill_slug ? String(b.skill_slug) : null,
      objectTitle: String(b.object_title),
      category: String(b.category),
      recurrenceType: String(b.recurrence_type || "weekly"),
      dayOfWeek: Number(b.day_of_week ?? 0),
      specificDate: b.specific_date ? String(b.specific_date) : null,
      startMin: Number(b.start_min ?? 0),
      endMin: Number(b.end_min ?? 30),
      modePreset: String(b.mode_preset || "normal"),
      isLocked: Boolean(b.is_locked),
      sabbathPolicy: String(b.sabbath_policy || "protect"),
      notes: String(b.notes || ""),
      targetAgeBand: String(b.target_age_band || "all"),
      completedDates: Array.isArray(b.completed_dates) ? b.completed_dates : [],
      version: Number(b.version || 1),
      deletedAt: b.deleted_at ? String(b.deleted_at) : null,
      updatedAt: String(b.updated_at || new Date().toISOString()),
    }));

    const last = blocks[blocks.length - 1];
    const nextCursor =
      hasMore && last ? encodeTimestampCursor(last.updatedAt, last.id) : null;

    return NextResponse.json({
      blocks,
      hasMore,
      nextCursor,
      syncedAt: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Sync failed" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return NextResponse.json({ ok: true, mode: "local-only" });
  }

  try {
    const webhookOk = isAuthorizedWebhook(request);
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user && !webhookOk) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const dbClient = user ? supabase : getWebhookAdminClient();
    const targetUserId =
      user?.id ||
      request.headers.get("x-user-id") ||
      process.env.SCHEDULE_SYNC_USER_ID ||
      null;

    if (!dbClient || !targetUserId) {
      return NextResponse.json(
        {
          error:
            "Webhook write requires SUPABASE_SERVICE_ROLE_KEY and SCHEDULE_SYNC_USER_ID (or authenticated user session).",
        },
        { status: 400 }
      );
    }

    const body = (await request.json()) as {
      blocks?: Array<Record<string, unknown>>;
      profileId?: string;
    };
    const blocks = Array.isArray(body.blocks) ? body.blocks : [];

    // Resolve default ULID profileId if incoming rows omit one (e.g. from Google Sheets)
    const fallbackProfileId = normalizeUlid(
      body.profileId || "profile:default-learner",
      "profile"
    );

    if (blocks.length > 0) {
      const nowIso = new Date().toISOString();
      const sliced = blocks.slice(0, 500);

      // Verify referenced catalog_object_ids exist in schedule_catalog_objects so a local custom
      // or unsynced catalog reference NEVER causes a 23503 FK failure that drops the whole batch!
      const candidateCatalogIds = Array.from(
        new Set(
          sliced
            .map((b) => (b.catalogObjectId ? String(b.catalogObjectId) : ""))
            .filter((id) => isValidUlid(id))
        )
      );
      const validCatalogIds = new Set<string>();
      if (candidateCatalogIds.length > 0) {
        const { data: existingCats } = await dbClient
          .from("schedule_catalog_objects")
          .select("id")
          .in("id", candidateCatalogIds);
        for (const row of existingCats ?? []) {
          validCatalogIds.add(String((row as { id: string }).id));
        }
      }

      const rows = sliced.map((b) => {
        const startMin = Math.max(0, Math.min(1438, Number(b.startMin ?? 480)));
        const rawEnd = Number(b.endMin ?? startMin + 30);
        const endMin = Math.max(startMin + 1, Math.min(1440, rawEnd));
        const rawCatId = b.catalogObjectId ? String(b.catalogObjectId) : "";

        return {
          id: normalizeUlid(b.id, "block"),
          user_id: targetUserId,
          profile_id: normalizeUlid(b.profileId || fallbackProfileId, "profile"),
          catalog_object_id:
            rawCatId && validCatalogIds.has(rawCatId) ? rawCatId : null,
          skill_slug: b.skillSlug ? String(b.skillSlug) : null,
          object_title: String(b.objectTitle || "Untitled Activity"),
          category: String(b.category || "learning_meta"),
          recurrence_type: String(b.recurrenceType || "weekly"),
          day_of_week: Math.max(0, Math.min(6, Number(b.dayOfWeek ?? 0))),
          specific_date: b.specificDate ? String(b.specificDate) : null,
          start_min: startMin,
          end_min: endMin,
          mode_preset: String(b.modePreset || "normal"),
          is_locked: Boolean(b.isLocked),
          sabbath_policy: String(b.sabbathPolicy || "protect"),
          notes: String(b.notes || ""),
          target_age_band: String(b.targetAgeBand || "all"),
          completed_dates: Array.isArray(b.completedDates) ? b.completedDates : [],
          version: Number(b.version || 1),
          deleted_at: b.deletedAt ? String(b.deletedAt) : null,
          updated_at: String(b.updatedAt || nowIso),
        };
      });

      const { error } = await dbClient
        .from("schedule_blocks")
        .upsert(rows, { onConflict: "id" });

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
    }

    return NextResponse.json({
      ok: true,
      upserted: Math.min(blocks.length, 500),
      syncedAt: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Sync failed" },
      { status: 500 }
    );
  }
}
