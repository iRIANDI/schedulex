import { buildLlmsTxtDocument, loadSeoGeoSettings } from "@/lib/seo-geo-store";

export const revalidate = 300;

export async function GET() {
  const settings = await loadSeoGeoSettings();
  const body = buildLlmsTxtDocument(settings);
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600",
      "X-Robots-Tag": "all",
    },
  });
}
