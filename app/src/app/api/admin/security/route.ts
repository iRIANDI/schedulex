import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifySuperAdmin } from "@/lib/admin-auth";
import {
  listSecurityThreatEventsCursor,
  loadSecuritySettings,
  runSecuritySelfTest,
  saveSecuritySettings,
} from "@/lib/ai-security-guard";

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
