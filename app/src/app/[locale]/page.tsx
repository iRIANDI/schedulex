import type { Metadata } from "next";
import { AiScheduleLandingStudio } from "@/components/landing/AiScheduleLandingStudio";
import { buildLocalizedRouteMetadata } from "@/lib/seo-route-meta";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return buildLocalizedRouteMetadata({ locale, subPath: "" });
}

export default function HomePage() {
  return (
    <div className="min-h-[calc(100vh-64px)] bg-background">
      <AiScheduleLandingStudio />
    </div>
  );
}
