import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isMfaSatisfied, MFA_REQUIRED_ERROR } from "@/lib/supabase/mfa-guard";
import {
  listSecurityThreatEventsCursor,
  loadSecuritySettings,
  runSecuritySelfTest,
  saveSecuritySettings,
} from "@/lib/ai-security-guard";

function getAdminEmails(): string[] {
  return `${process.env.ADMIN_EMAILS ?? ""},${process.env.NEXT_PUBLIC_ADMIN_EMAILS ?? ""}`
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

async function verifySuperAdmin() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return { ok: false as const, status: 503, error: "Supabase not configured" };
  }
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false as const, status: 401, error: "Authentication required" };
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

const SaveSecuritySchema = z.object({
  enforcementMode: z.enum(["block", "sanitize", "monitor"]),
  promptInjectionShield: z.boolean(),
  indirectRagScanner: z.boolean(),
  xssMalwareFilter: z.boolean(),
  uploadMagicByteGuard: z.boolean(),
  ssrfWebhookGuard: z.boolean(),
  strictRateLimitEnabled: z.boolean(),
  maxRequestsPerMin: z.number().int().min(5).max(1000),
  maxUploadMb: z.number().int().min(1).max(50),
  blockedPatterns: z.array(z.string().max(120)).max(100).default([]),
  blockedIps: z.array(z.string().max(64)).max(200).default([]),
  allowedWebhookHosts: z.array(z.string().max(160)).max(50).default([]),
});

export async function GET(request: NextRequest) {
  const auth = await verifySuperAdmin();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const cursor = request.nextUrl.searchParams.get("cursor");
  const limit = Number(request.nextUrl.searchParams.get("limit") || 20);

  try {
    const [settings, events] = await Promise.all([
      loadSecuritySettings(true),
      listSecurityThreatEventsCursor({ cursor, limit }),
    ]);
    return NextResponse.json({ ok: true, settings, events });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed loading security panel" },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  const auth = await verifySuperAdmin();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const parsed = SaveSecuritySchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid security policy payload", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  try {
    const settings = await saveSecuritySettings(parsed.data, auth.user.email || "admin");
    return NextResponse.json({ ok: true, settings });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed saving security policy" },
      { status: 500 }
    );
  }
}

export async function POST() {
  const auth = await verifySuperAdmin();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  try {
    const settings = await loadSecuritySettings(true);
    const results = runSecuritySelfTest(settings);
    const passedCount = results.filter((r) => r.passed).length;
    return NextResponse.json({
      ok: passedCount === results.length,
      passedCount,
      totalCount: results.length,
      enforcementMode: settings.enforcementMode,
      results,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Security self-test failed" },
      { status: 500 }
    );
  }
}
