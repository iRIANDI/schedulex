"use client";

import { HelpCircle } from "lucide-react";
import { useLocale } from "next-intl";
import { resetOnboarding } from "@/components/onboarding/spotlight-guide";

export function HelpButton() {
  const isId = useLocale() === "id";
  const label = isId ? "Ulangi panduan" : "Restart guide";

  return (
    <button
      type="button"
      onClick={resetOnboarding}
      aria-label={label}
      title={label}
      className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
    >
      <HelpCircle className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}
