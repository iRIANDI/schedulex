import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifyAdminRequest } from "@/lib/admin-auth";
import {
  BRAND_ICON_OPTIONS,
  loadBrandSettings,
  saveBrandSettings,
  type BrandIconKey,
} from "@/lib/brand-settings-store";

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
  const auth = await verifyAdminRequest("admin:branding", "Brand Admin access required");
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
