import type { MetadataRoute } from "next";
import { AI_CRAWLER_AGENTS, loadSeoGeoSettings } from "@/lib/seo-geo-store";

export const revalidate = 300;

export default async function robots(): Promise<MetadataRoute.Robots> {
  const seo = await loadSeoGeoSettings();
  const base = seo.canonicalUrl;

  if (!seo.robotsIndex) {
    return {
      rules: [{ userAgent: "*", disallow: "/" }],
      sitemap: `${base}/sitemap.xml`,
    };
  }

  const rules: MetadataRoute.Robots["rules"] = [
    {
      userAgent: "*",
      allow: ["/", "/id", "/en", "/llms.txt", "/sitemap.xml"],
      disallow: ["/api/", "/id/admin", "/en/admin"],
    },
  ];

  // Granular GEO AI Crawler policies controlled from /admin -> SEO & GEO Studio
  for (const bot of AI_CRAWLER_AGENTS) {
    const allowed = seo.aiCrawlers[bot.id] !== false;
    rules.push({
      userAgent: bot.id,
      allow: allowed ? ["/", "/llms.txt", "/id/skill/", "/en/skill/", "/id/tree", "/en/tree"] : undefined,
      disallow: allowed ? ["/api/", "/id/admin", "/en/admin"] : "/",
    });
  }

  return {
    rules,
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
