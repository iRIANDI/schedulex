"use client";

import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

export function StartLearningButton({ slug }: { slug: string }) {
  const t = useTranslations("skill");

  return (
    <Link href={`/chat/${slug}`} data-onboarding="start-learning">
      <Button
        size="lg"
        className="w-full bg-[var(--phase-0-accent)] text-[var(--phase-on-accent)] transition-opacity hover:opacity-90 sm:w-auto"
      >
        {t("startLearning")}
      </Button>
    </Link>
  );
}
