import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { generateUlid, isValidUlid } from "@/lib/ulid";
import type { ActivitySyllabusProgress, SyllabusModuleItem } from "@/types/schedule";

const CustomModuleSchema = z.object({
  id: z.string().min(1).max(80),
  title: z.string().min(1).max(160),
  objective: z.string().max(400),
  estimatedMin: z.number().int().min(5).max(300),
  kind: z.enum(["foundation", "core", "practice", "milestone", "custom"]),
});

const SyllabusUpsertSchema = z.object({
  id: z.string().optional(),
  profileId: z.string().min(1),
  blockId: z.string().min(1),
  skillSlug: z.string().nullable().optional(),
  checkedModuleIds: z.array(z.string()).default([]),
  customModules: z.array(CustomModuleSchema).default([]),
  targetMasteryWeeks: z.number().int().min(1).max(104).optional(),
  reminderEnabled: z.boolean().optional(),
  reminderMinutesBefore: z.number().int().min(0).max(120).optional(),
  notes: z.string().max(1000).optional(),
  version: z.number().int().min(1).optional(),
});

function mapRow(r: Record<string, unknown>): ActivitySyllabusProgress {
  return {
    id: String(r.id),
    profileId: String(r.profile_id),
    blockId: String(r.block_id),
    skillSlug: r.skill_slug ? String(r.skill_slug) : null,
    checkedModuleIds: Array.isArray(r.checked_module_ids)
      ? (r.checked_module_ids as string[])
      : [],
    customModules: Array.isArray(r.custom_modules)
      ? (r.custom_modules as SyllabusModuleItem[])
      : [],
    targetMasteryWeeks: Number(r.target_mastery_weeks ?? 8),
    reminderEnabled: Boolean(r.reminder_enabled ?? true),
    reminderMinutesBefore: Number(r.reminder_minutes_before ?? 15),
    notes: String(r.notes || ""),
    version: Number(r.version ?? 1),
    updatedAt: String(r.updated_at || new Date().toISOString()),
  };
}

export async function GET(request: NextRequest) {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return NextResponse.json({ items: [], hasMore: false, nextCursor: null });
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const profileId = request.nextUrl.searchParams.get("profileId");
    const cursorId = request.nextUrl.searchParams.get("cursor");
    const limit = Math.min(
      Math.max(Number(request.nextUrl.searchParams.get("limit") || 100), 1),
      200
    );

    let query = supabase
      .from("schedule_syllabus_progress")
      .select("*")
      .eq("user_id", user.id)
      .order("id", { ascending: true })
      .limit(limit + 1);

    if (profileId) query = query.eq("profile_id", profileId);
    if (cursorId && isValidUlid(cursorId)) query = query.gt("id", cursorId);

    const { data, error } = await query;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const rows = (data ?? []) as Array<Record<string, unknown>>;
    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const items = pageRows.map(mapRow);

    return NextResponse.json({
      items,
      hasMore,
      nextCursor: hasMore ? items[items.length - 1]?.id ?? null : null,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load syllabus progress" },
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

    const parsed = SyllabusUpsertSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid syllabus payload", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const s = parsed.data;
    const id = s.id && isValidUlid(s.id) ? s.id : generateUlid();

    const { data, error } = await supabase
      .from("schedule_syllabus_progress")
      .upsert(
        {
          id,
          user_id: user.id,
          profile_id: s.profileId,
          block_id: s.blockId,
          skill_slug: s.skillSlug ?? null,
          checked_module_ids: s.checkedModuleIds,
          custom_modules: s.customModules,
          target_mastery_weeks: s.targetMasteryWeeks ?? 8,
          reminder_enabled: s.reminderEnabled ?? true,
          reminder_minutes_before: s.reminderMinutesBefore ?? 15,
          notes: s.notes ?? "",
          version: s.version ?? 1,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,profile_id,block_id" }
      )
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      item: mapRow(data as Record<string, unknown>),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save syllabus progress" },
      { status: 500 }
    );
  }
}
