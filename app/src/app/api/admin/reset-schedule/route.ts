import { NextRequest, NextResponse } from "next/server";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isMfaSatisfied, MFA_REQUIRED_ERROR } from "@/lib/supabase/mfa-guard";

function getAdminEmails(): string[] {
  return `${process.env.ADMIN_EMAILS ?? ""},${process.env.NEXT_PUBLIC_ADMIN_EMAILS ?? ""}`
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createSupabaseAdmin(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function verifySuperAdmin() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return { ok: false as const, status: 503, error: "Supabase not configured" };
  }
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false as const, status: 401, error: "Authentication required" };
  }
  if (!(await isMfaSatisfied(supabase, user))) {
    return { ok: false as const, status: 403, error: MFA_REQUIRED_ERROR };
  }
  const email = (user.email || "").toLowerCase();
  const isListedAdmin = getAdminEmails().includes(email);

  let isDbAdmin = false;
  if (!isListedAdmin) {
    const { data: prof } = await supabase
      .from("profiles")
      .select("plan")
      .eq("id", user.id)
      .maybeSingle();
    isDbAdmin = prof?.plan === "admin";
  }

  if (!isListedAdmin && !isDbAdmin) {
    return { ok: false as const, status: 403, error: "Superadmin access required" };
  }
  return { ok: true as const, user };
}

const ResetScheduleSchema = z.object({
  mode: z.enum(["blocks_only", "full_reset"]),
  userId: z.union([z.literal("all"), z.string().uuid()]).default("all"),
  confirmText: z.string().trim(),
});

/**
 * Superadmin Schedule Reset & Wipe Endpoint.
 * - mode: "blocks_only" -> wipes schedule_blocks, schedule_activity_logs, schedule_syllabus_progress,
 *   schedule_ai_sessions, sync_outbox_receipts (preserves learner_profiles, user accounts, & 888 ULID global catalog).
 * - mode: "full_reset" -> also wipes learner_profiles so the target user(s) start clean from the Onboarding Wizard.
 * NEVER touches user accounts (`profiles`) or global ULID catalog (`schedule_catalog_objects` where owner_user_id is null).
 */
export async function POST(request: NextRequest) {
  const auth = await verifySuperAdmin();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const adminDb = getServiceClient();
  if (!adminDb) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY is missing on server" },
      { status: 500 }
    );
  }

  const parsed = ResetScheduleSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid reset payload" }, { status: 400 });
  }

  const { mode, userId, confirmText } = parsed.data;
  if (confirmText.toUpperCase() !== "RESET") {
    return NextResponse.json(
      { error: 'Confirmation required: type "RESET" to execute schedule wipe.' },
      { status: 400 }
    );
  }

  const deleteFromTable = async (table: string): Promise<number> => {
    let query = adminDb.from(table).delete({ count: "exact" });
    if (userId === "all") {
      query = query.not("id", "is", null);
    } else {
      query = query.eq("user_id", userId);
    }
    const { count, error } = await query;
    if (error) {
      throw new Error(`${table}: ${error.message}`);
    }
    return count ?? 0;
  };

  try {
    // Delete in strict FK-safe order (children -> parents)
    const deletedLogs = await deleteFromTable("schedule_activity_logs");
    const deletedSyllabus = await deleteFromTable("schedule_syllabus_progress");
    const deletedAiSessions = await deleteFromTable("schedule_ai_sessions");
    const deletedBlocks = await deleteFromTable("schedule_blocks");
    const deletedOutbox = await deleteFromTable("sync_outbox_receipts");

    let deletedProfiles = 0;
    if (mode === "full_reset") {
      deletedProfiles = await deleteFromTable("learner_profiles");
    }

    return NextResponse.json({
      ok: true,
      mode,
      userId,
      deleted: {
        blocks: deletedBlocks,
        activityLogs: deletedLogs,
        syllabusProgress: deletedSyllabus,
        aiSessions: deletedAiSessions,
        outboxReceipts: deletedOutbox,
        learnerProfiles: deletedProfiles,
      },
      resetAt: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Schedule reset failed" },
      { status: 500 }
    );
  }
}
