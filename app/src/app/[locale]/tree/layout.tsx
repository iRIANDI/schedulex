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
    subPath: "/tree",
    titleId: "Pohon Skill Interaktif (37 Disiplin)",
    titleEn: "Interactive Human Skill Tree (37 Disciplines)",
    descriptionId:
      "Jelajahi peta 37 disiplin ilmu dari fondasi K-12, pemrograman, AI, sains, hingga kemandirian hidup dengan Tutor AI interaktif.",
    descriptionEn:
      "Explore 37 interconnected learning disciplines from K-12 foundations, software, AI, and sciences to lifelong mastery.",
  });
}

export default function TreeLayout({ children }: { children: React.ReactNode }) {
  return children;
}
