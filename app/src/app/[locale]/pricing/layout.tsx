import type { Metadata } from "next";
import { buildLocalizedRouteMetadata } from "@/lib/seo-route-meta";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return buildLocalizedRouteMetadata({
    locale,
    subPath: "/pricing",
    titleId: "Paket & Harga Pro (QRIS)",
    titleEn: "Plans & Pro Pricing",
    descriptionId:
      "Bandingkan paket Explorer Gratis, Scholar Basic, dan Master Pro dengan Bank Soal adaptif, Tutor AI, Liga Kompetisi, dan pembayaran QRIS.",
    descriptionEn:
      "Compare Free Explorer, Scholar Basic, and Master Pro plans with adaptive quiz banks, AI Tutor, competitive leagues, and instant checkout.",
  });
}

export default function PricingLayout({ children }: { children: React.ReactNode }) {
  return children;
}
