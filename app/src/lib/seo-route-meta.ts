import type { Metadata } from "next";
import { loadSeoGeoSettings } from "@/lib/seo-geo-store";

/**
 * Generates accurate self-referencing `rel="canonical"` and `hreflang` alternates
 * for a localized route so subpages never inherit the homepage canonical.
 */
export async function buildLocalizedRouteMetadata({
  locale,
  subPath = "",
  titleId,
  titleEn,
  descriptionId,
  descriptionEn,
  noIndex = false,
}: {
  locale: string;
  subPath?: string;
  titleId?: string;
  titleEn?: string;
  descriptionId?: string;
  descriptionEn?: string;
  noIndex?: boolean;
}): Promise<Metadata> {
  const seo = await loadSeoGeoSettings();
  const base = seo.canonicalUrl.replace(/\/+$/, "");
  const cleanSub = subPath ? (subPath.startsWith("/") ? subPath : `/${subPath}`) : "";
  const isId = locale === "id";
  const title = isId ? titleId : titleEn;
  const description = isId ? descriptionId : descriptionEn;

  return {
    ...(title ? { title } : {}),
    ...(description ? { description } : {}),
    ...(noIndex
      ? {
          robots: { index: false, follow: false },
        }
      : {
          alternates: {
            canonical: `${base}/${locale}${cleanSub}`,
            languages: {
              id: `${base}/id${cleanSub}`,
              en: `${base}/en${cleanSub}`,
              "x-default": `${base}/id${cleanSub}`,
            },
          },
          openGraph: {
            url: `${base}/${locale}${cleanSub}`,
            ...(title ? { title: `${title} — ${seo.siteName}` } : {}),
            ...(description ? { description } : {}),
          },
        }),
  };
}
