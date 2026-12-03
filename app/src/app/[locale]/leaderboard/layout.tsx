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
    subPath: "/leaderboard",
    titleId: "Liga Mingguan & Papan Peringkat",
    titleEn: "Weekly Leagues & Leaderboard",
    descriptionId:
      "Pantau peringkat XP mingguan, divisi kompetisi, dan streak belajar pelajar di seluruh disiplin.",
    descriptionEn:
      "Track weekly XP standings, competitive league divisions, and learning streaks across all disciplines.",
  });
}

export default function LeaderboardLayout({ children }: { children: React.ReactNode }) {
  return children;
}
