import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isMfaSatisfied, MFA_REQUIRED_ERROR } from "@/lib/supabase/mfa-guard";
import {
  BRAND_ICON_OPTIONS,
  loadBrandSettings,
  saveBrandSettings,
  type BrandIconKey,
} from "@/lib/brand-settings-store";
import { hasPermission, normalizePlanTier, normalizeRbacRole } from "@/lib/rbac";

function getAdminEmails(): string[] {
  return `${process.env.ADMIN_EMAILS ?? ""},${process.env.NEXT_PUBLIC_ADMIN_EMAILS ?? ""}`
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

async function verifyBrandingAdmin() {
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
  const isEnvAdmin = getAdminEmails().includes(email);

  const { data: prof } = await supabase
    .from("profiles")
    .select("plan, rbac_role")
    .eq("id", user.id)
    .maybeSingle();

  const plan = normalizePlanTier(prof?.plan);
  const role = normalizeRbacRole(prof?.rbac_role, prof?.plan, isEnvAdmin);

  if (!hasPermission(role, plan, "admin:branding")) {
    return { ok: false as const, status: 403, error: "Brand Admin access required" };
  }
  return { ok: true as const, user };
}

const SaveBrandSchema = z.object({
  brandTitle: z.string().trim().min(2).max(80),
  brandTaglineId: z.string().trim().max(180).default(""),
  brandTaglineEn: z.string().trim().max(180).default(""),
  logoMode: z.enum(["icon", "image"]).default("icon"),
  logoIcon: z.string().default("network"),
  logoUrl: z.string().max(370_000).default(""),
});

export async function GET() {
  const settings = await loadBrandSettings(false);
  return NextResponse.json(
    { ok: true, settings },
    {
      headers: {
        "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120",
      },
    }
  );
}

export async function PUT(request: NextRequest) {
  const auth = await verifyBrandingAdmin();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const parsed = SaveBrandSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid branding payload", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const validIcon: BrandIconKey = BRAND_ICON_OPTIONS.some((o) => o.key === parsed.data.logoIcon)
    ? (parsed.data.logoIcon as BrandIconKey)
    : "network";

  try {
    const settings = await saveBrandSettings(
      {
        ...parsed.data,
        logoIcon: validIcon,
      },
      auth.user.email || "admin"
    );
    revalidatePath("/", "layout");
    revalidatePath("/api/og");
    return NextResponse.json({ ok: true, settings });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed saving brand settings" },
      { status: 500 }
    );
  }
}
