import { ImageResponse } from "next/og";
import { NextRequest } from "next/server";
import { loadBrandSettings } from "@/lib/brand-settings-store";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const brand = await loadBrandSettings();
  const title = (searchParams.get("title") || brand.brandTitle || "Human Skill Tree").slice(0, 90);
  const subtitle = (
    searchParams.get("subtitle") ||
    brand.brandTaglineId ||
    "37-Discipline Lifelong Learning OS · Dynamic Schedule · Multi-Model AI Mentor"
  ).slice(0, 150);
  const badge = (searchParams.get("badge") || "SEO & GEO · Offline-First PWA").slice(0, 48);

  return new ImageResponse(
    (
      <div
        style={{
          width: "1200px",
          height: "630px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          background: "linear-gradient(135deg, #070a10 0%, #0f172a 60%, #111827 100%)",
          color: "#f8fafc",
          fontFamily: "system-ui, -apple-system, Segoe UI, sans-serif",
          position: "relative",
        }}
      >
        {/* Top bar */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
            <div
              style={{
                width: "44px",
                height: "44px",
                borderRadius: "12px",
                background: "linear-gradient(135deg, #6366f1 0%, #14b8a6 100%)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "22px",
                fontWeight: 800,
                color: "#ffffff",
              }}
            >
              S
            </div>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: "20px", fontWeight: 700, letterSpacing: "-0.02em" }}>
                {brand.brandTitle || "Human Skill Tree"}
              </span>
              <span style={{ fontSize: "14px", color: "#94a3b8" }}>schedulex-seven.vercel.app</span>
            </div>
          </div>
          <div
            style={{
              padding: "8px 18px",
              borderRadius: "999px",
              border: "1px solid rgba(99, 102, 241, 0.45)",
              background: "rgba(99, 102, 241, 0.14)",
              color: "#c7d2fe",
              fontSize: "15px",
              fontWeight: 600,
            }}
          >
            {badge}
          </div>
        </div>

        {/* Main headline */}
        <div style={{ display: "flex", flexDirection: "column", gap: "20px", maxWidth: "1000px" }}>
          <div
            style={{
              fontSize: "60px",
              fontWeight: 800,
              lineHeight: 1.08,
              letterSpacing: "-0.03em",
              color: "#ffffff",
            }}
          >
            {title}
          </div>
          <div
            style={{
              fontSize: "24px",
              lineHeight: 1.4,
              color: "#cbd5e1",
              fontWeight: 400,
            }}
          >
            {subtitle}
          </div>
        </div>

        {/* Bottom metrics row */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            paddingTop: "24px",
            borderTop: "1px solid rgba(148, 163, 184, 0.22)",
            fontSize: "16px",
            color: "#94a3b8",
          }}
        >
          <div style={{ display: "flex", gap: "28px" }}>
            <span style={{ color: "#e2e8f0", fontWeight: 600 }}>37 Disiplin · Fase 0–6</span>
            <span>888+ Katalog ULID</span>
            <span>Multi-AI Failover</span>
          </div>
          <span style={{ color: "#2dd4bf", fontWeight: 600 }}>ID · EN · ZH · JA</span>
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      headers: {
        "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
      },
    }
  );
}
