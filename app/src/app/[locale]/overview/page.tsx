import type { Metadata } from "next";
import { HeroSection } from "@/components/landing/hero-section";
import { StatsSection } from "@/components/landing/stats-section";
import { FeaturesSection } from "@/components/landing/features-section";
import { Footer } from "@/components/landing/footer";
import { buildLocalizedRouteMetadata } from "@/lib/seo-route-meta";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return buildLocalizedRouteMetadata({
    locale,
    subPath: "/overview",
    titleId: "Ikhtisar Platform",
    titleEn: "Platform Overview",
  });
}

export default function OverviewPage() {
  return (
    <div className="relative min-h-[calc(100vh-64px)] bg-background">
      <div className="relative z-10">
        <HeroSection />
        <StatsSection />
        <FeaturesSection />
        <Footer />
      </div>
    </div>
  );
}
