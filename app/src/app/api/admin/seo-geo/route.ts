import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifySuperAdmin } from "@/lib/admin-auth";
import {
  computeSeoGeoReadinessScore,
  loadSeoGeoSettings,
  saveSeoGeoSettings,
} from "@/lib/seo-geo-store";

const FaqSchema = z.object({
  qId: z.string().trim().min(2).max(240),
  aId: z.string().trim().min(2).max(800),
  qEn: z.string().trim().min(2).max(240),
  aEn: z.string().trim().min(2).max(800),
});

const SaveSeoGeoSchema = z.object({
  siteName: z.string().trim().min(2).max(120),
  titleTemplate: z.string().trim().min(2).max(120),
  canonicalUrl: z.string().trim().url().max(240),
  metaDescriptionId: z.string().trim().min(10).max(320),
  metaDescriptionEn: z.string().trim().min(10).max(320),
  keywordsId: z.array(z.string().max(80)).max(40).default([]),
  keywordsEn: z.array(z.string().max(80)).max(40).default([]),
  ogImageUrl: z.string().trim().max(300).default("/api/og"),
  twitterHandle: z.string().trim().max(60).default(""),
  googleVerification: z.string().trim().max(160).default(""),
  bingVerification: z.string().trim().max(160).default(""),
  robotsIndex: z.boolean().default(true),
  robotsFollow: z.boolean().default(true),
  aiCrawlers: z.record(z.string(), z.boolean()).default({}),
  geoBrandSummaryId: z.string().trim().max(1200).default(""),
  geoBrandSummaryEn: z.string().trim().max(1200).default(""),
  geoKeyFacts: z.array(z.string().max(300)).max(20).default([]),
  geoFaqs: z.array(FaqSchema).max(20).default([]),
  orgSameAs: z.array(z.string().max(300)).max(20).default([]),
  llmsTxtExtra: z.string().max(4000).default(""),
});

export async function GET() {
  const auth = await verifySuperAdmin();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  try {
    const settings = await loadSeoGeoSettings(true);
    const readiness = computeSeoGeoReadinessScore(settings);
    return NextResponse.json({ ok: true, settings, readiness });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed loading SEO & GEO settings" },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  const auth = await verifySuperAdmin();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const parsed = SaveSeoGeoSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid SEO & GEO payload", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  try {
    const settings = await saveSeoGeoSettings(parsed.data, auth.user.email || "admin");
    revalidatePath("/llms.txt");
    revalidatePath("/robots.txt");
    revalidatePath("/sitemap.xml");
    revalidatePath("/", "layout");
    const readiness = computeSeoGeoReadinessScore(settings);
    return NextResponse.json({ ok: true, settings, readiness });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed saving SEO & GEO settings" },
      { status: 500 }
    );
  }
}
