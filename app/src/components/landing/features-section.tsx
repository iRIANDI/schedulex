"use client";

import { useTranslations } from "next-intl";
import {
  MessageSquare,
  FlaskConical,
  Target,
  Globe,
  RefreshCw,
  Users,
} from "lucide-react";
import { PHASES } from "@/lib/constants";

const featureKeys = [
  { key: "Socratic", phaseIdx: 0, icon: MessageSquare },
  { key: "Evidence", phaseIdx: 1, icon: FlaskConical },
  { key: "Personalized", phaseIdx: 5, icon: Target },
  { key: "Lifecycle", phaseIdx: 2, icon: Globe },
  { key: "Agnostic", phaseIdx: 4, icon: RefreshCw },
  { key: "OpenSource", phaseIdx: 6, icon: Users },
];

export function FeaturesSection() {
  const t = useTranslations("landing");

  return (
    <section className="mx-auto max-w-5xl px-4 py-14">
      <div className="mb-10 text-center">
        <h2 className="text-2xl font-bold tracking-[-0.02em] text-foreground">
          {t("whyTitle")}
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {t("whySubtitle")}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {featureKeys.map((f) => {
          const phase = PHASES[f.phaseIdx] || PHASES[0];
          const Icon = f.icon;
          return (
            <div
              key={f.key}
              className="group rounded-[11px] border border-[var(--node-border)] bg-[var(--node-surface)] p-5 transition-[transform,border-color] duration-150 hover:-translate-y-0.5 hover:border-foreground/25"
            >
              <div
                aria-hidden="true"
                className="flex h-9 w-9 items-center justify-center rounded-[8px] border"
                style={{
                  backgroundColor: phase.tintVar,
                  borderColor: phase.borderVar,
                  color: phase.accentVar,
                }}
              >
                <Icon className="h-4 w-4" strokeWidth={1.8} />
              </div>
              <h3 className="mt-4 text-sm font-semibold text-foreground">
                {t(`feature${f.key}`)}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                {t(`feature${f.key}Desc`)}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
