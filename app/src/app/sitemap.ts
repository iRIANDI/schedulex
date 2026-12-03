import type { MetadataRoute } from "next";
import { getAllSlugs } from "@/lib/skills";
import { loadSeoGeoSettings } from "@/lib/seo-geo-store";

export const revalidate = 300;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const seo = await loadSeoGeoSettings();
  const base = seo.canonicalUrl;
  const now = new Date();
  const slugs = getAllSlugs();

  const coreRoutes = ["", "/schedule", "/tree", "/leaderboard", "/pricing"];
  const entries: MetadataRoute.Sitemap = [];

  for (const route of coreRoutes) {
    for (const locale of ["id", "en"] as const) {
      entries.push({
        url: `${base}/${locale}${route}`,
        lastModified: now,
        changeFrequency: route === "" || route === "/schedule" ? "daily" : "weekly",
        priority: route === "" ? 1.0 : route === "/schedule" || route === "/tree" ? 0.9 : 0.7,
        alternates: {
          languages: {
            id: `${base}/id${route}`,
            en: `${base}/en${route}`,
          },
        },
      });
    }
  }

  for (const slug of slugs) {
    for (const locale of ["id", "en"] as const) {
      entries.push({
        url: `${base}/${locale}/skill/${slug}`,
        lastModified: now,
        changeFrequency: "weekly",
        priority: 0.85,
        alternates: {
          languages: {
            id: `${base}/id/skill/${slug}`,
            en: `${base}/en/skill/${slug}`,
          },
        },
      });
    }
  }

  return entries;
}
