import type { Metadata } from "next";
import { ScheduleWorkspace } from "@/components/schedule/ScheduleWorkspace";
import { buildLocalizedRouteMetadata } from "@/lib/seo-route-meta";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return buildLocalizedRouteMetadata({
    locale,
    subPath: "/schedule",
    titleId: "Jadwal Belajar Dinamis",
    titleEn: "Dynamic Learning Schedule",
  });
}

export default function SchedulePage() {
  return (
    <div className="min-h-[calc(100vh-64px)] bg-background">
      <ScheduleWorkspace />
    </div>
  );
}
