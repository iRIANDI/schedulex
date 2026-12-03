import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { generateUlid, isValidUlid } from "@/lib/ulid";
import { createDefaultSchoolWindows } from "@/lib/schedule-defaults";
import {
  extractClientIp,
  loadSecuritySettings,
  recordSecurityThreatAsync,
  validateWebhookUrlSecurity,
} from "@/lib/ai-security-guard";
import type { LearnerProfile } from "@/types/schedule";

const SchoolWindowSchema = z.object({
  dayOfWeek: z.number().int().min(0).max(6),
  enabled: z.boolean(),
  startMin: z.number().int().min(0).max(1439),
  endMin: z.number().int().min(1).max(1440),
  label: z.string().max(80),
});

const ProfileUpsertSchema = z.object({
  id: z.string().optional(),
  displayName: z.string().trim().min(1).max(120),
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  avatarColor: z.string().max(32).optional(),
  gradeLabel: z.string().max(80).optional(),
  bio: z.string().max(400).optional(),
  longTermGoal: z.string().max(300).optional(),
  preferredAiStyle: z
    .enum(["socratic_mentor", "coach_direct", "playful_story"])
    .optional(),
  timezone: z.string().max(80).optional(),
  tzOffsetHours: z.number().min(-12).max(14).optional(),
  cityName: z.string().max(100).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  sabbathEnabled: z.boolean().optional(),
  sabbathStartDow: z.number().int().min(0).max(6).optional(),
  sabbathEndDow: z.number().int().min(0).max(6).optional(),
  sabbathBufferMin: z.number().int().min(0).max(120).optional(),
  targetSleepHours: z.number().min(5).max(14).optional(),
  googleSheetWebhookUrl: z.string().max(500).optional().nullable(),
  schoolWindows: z.array(SchoolWindowSchema).optional(),
  version: z.number().int().min(1).optional(),
});

function mapRowToProfile(r: Record<string, unknown>): LearnerProfile {
  return {
    id: String(r.id),
    displayName: String(r.display_name || "Learner"),
    birthDate: String(r.birth_date || "2017-04-06"),
    avatarColor: String(r.avatar_color || "#6d28d9"),
    gradeLabel: String(r.grade_label || ""),
    bio: String(r.bio || ""),
    longTermGoal: String(r.long_term_goal || ""),
    preferredAiStyle:
      (r.preferred_ai_style as LearnerProfile["preferredAiStyle"]) ||
      "socratic_mentor",
    timezone: String(r.timezone || "Asia/Makassar"),
    tzOffsetHours: Number(r.tz_offset_hours ?? 8),
    cityName: String(r.city_name || "Manado (WITA)"),
    latitude: Number(r.latitude ?? 1.4748),
    longitude: Number(r.longitude ?? 124.8421),
    sabbathEnabled: Boolean(r.sabbath_enabled ?? true),
    sabbathStartDow: Number(r.sabbath_start_dow ?? 4),
    sabbathEndDow: Number(r.sabbath_end_dow ?? 5),
    sabbathBufferMin: Number(r.sabbath_buffer_min ?? 30),
    targetSleepHours: Number(r.target_sleep_hours ?? 9),
    googleSheetWebhookUrl: r.google_sheet_webhook_url
      ? String(r.google_sheet_webhook_url)
      : "",
    schoolWindows:
      Array.isArray(r.school_windows) && r.school_windows.length > 0
        ? (r.school_windows as LearnerProfile["schoolWindows"])
        : createDefaultSchoolWindows(),
    version: Number(r.version ?? 1),
    updatedAt: String(r.updated_at || new Date().toISOString()),
  };
}

export async function GET(request: NextRequest) {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return NextResponse.json({
      profiles: [],
      hasMore: false,
      nextCursor: null,
      mode: "offline-only",
    });
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const cursorId = request.nextUrl.searchParams.get("cursor");
    const limit = Math.min(
      Math.max(Number(request.nextUrl.searchParams.get("limit") || 50), 1),
      100
    );

    // O(1) Keyset Cursor Pagination ordered by id asc (ZERO OFFSET!)
    let query = supabase
      .from("learner_profiles")
      .select("*")
      .eq("user_id", user.id)
      .order("id", { ascending: true })
      .limit(limit + 1);

    if (cursorId && isValidUlid(cursorId)) {
      query = query.gt("id", cursorId);
    }

    const { data, error } = await query;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const rows = (data ?? []) as Array<Record<string, unknown>>;
    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const profiles = pageRows.map(mapRowToProfile);

    return NextResponse.json({
      profiles,
      hasMore,
      nextCursor: hasMore ? profiles[profiles.length - 1]?.id ?? null : null,
      account: {
        id: user.id,
        email: user.email,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load profiles" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  return handleUpsert(request);
}

export async function PATCH(request: NextRequest) {
  return handleUpsert(request);
}

async function handleUpsert(request: NextRequest) {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return NextResponse.json({ ok: true, mode: "local-only" });
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const raw = await request.json();
    const parsed = ProfileUpsertSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid profile payload", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const p = parsed.data;
    if (p.googleSheetWebhookUrl) {
      const secSettings = await loadSecuritySettings();
      const urlVerdict = validateWebhookUrlSecurity(p.googleSheetWebhookUrl, secSettings);
      if (urlVerdict.action !== "allow") {
        recordSecurityThreatAsync({
          severity: urlVerdict.severity === "none" ? "high" : urlVerdict.severity,
          category: "ssrf_attempt",
          actionTaken: urlVerdict.action,
          route: "/api/schedule/profiles",
          ip: extractClientIp(request),
          snippet: p.googleSheetWebhookUrl,
          matchedRules: urlVerdict.matchedRules,
        });
        if (!urlVerdict.allowed) {
          return NextResponse.json(
            { error: urlVerdict.reason, shield: "ssrf-webhook-guard" },
            { status: 403 }
          );
        }
      }
    }

    const id = p.id && isValidUlid(p.id) ? p.id : generateUlid();
    const nowIso = new Date().toISOString();

    const row = {
      id,
      user_id: user.id,
      display_name: p.displayName,
      birth_date: p.birthDate,
      avatar_color: p.avatarColor || "#6d28d9",
      grade_label: p.gradeLabel || "",
      bio: p.bio || "",
      long_term_goal: p.longTermGoal || "",
      preferred_ai_style: p.preferredAiStyle || "socratic_mentor",
      timezone: p.timezone || "Asia/Makassar",
      tz_offset_hours: p.tzOffsetHours ?? 8,
      city_name: p.cityName || "Manado (WITA)",
      latitude: p.latitude ?? 1.4748,
      longitude: p.longitude ?? 124.8421,
      sabbath_enabled: p.sabbathEnabled ?? true,
      sabbath_start_dow: p.sabbathStartDow ?? 4,
      sabbath_end_dow: p.sabbathEndDow ?? 5,
      sabbath_buffer_min: p.sabbathBufferMin ?? 30,
      target_sleep_hours: p.targetSleepHours ?? 9,
      google_sheet_webhook_url: p.googleSheetWebhookUrl || null,
      school_windows: p.schoolWindows ?? createDefaultSchoolWindows(),
      version: p.version ?? 1,
      updated_at: nowIso,
    };

    const { data, error } = await supabase
      .from("learner_profiles")
      .upsert(row, { onConflict: "id" })
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      profile: mapRowToProfile(data as Record<string, unknown>),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save profile" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return NextResponse.json({ ok: true, mode: "local-only" });
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const id = request.nextUrl.searchParams.get("id");
    if (!id || !isValidUlid(id)) {
      return NextResponse.json({ error: "Valid ULID profile id required" }, { status: 400 });
    }

    const { error } = await supabase
      .from("learner_profiles")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, deletedId: id });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete profile" },
      { status: 500 }
    );
  }
}
