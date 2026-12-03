"use client";

import { Link } from "@/i18n/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowLeft,
  BookOpen,
  FileUp,
  FlaskConical,
  LayoutGrid,
  Presentation,
  Users,
} from "lucide-react";
import { Skill } from "@/types/skill";
import { PHASES } from "@/lib/constants";
import { Badge } from "@/components/ui/badge";

export function ChatHeader({
  skill,
  children,
  workspaceOpen,
  onToggleWorkspace,
  classroomMode,
  onToggleClassroom,
  onUploadDoc,
  onGenerateSlides,
  onGenerateSimulation,
}: {
  skill: Skill;
  children?: React.ReactNode;
  workspaceOpen?: boolean;
  onToggleWorkspace?: () => void;
  classroomMode?: boolean;
  onToggleClassroom?: () => void;
  onUploadDoc?: () => void;
  onGenerateSlides?: () => void;
  onGenerateSimulation?: () => void;
}) {
  const t = useTranslations("nav");
  const tTree = useTranslations("tree");
  const isId = useLocale() === "id";
  const phase = PHASES[skill.phase] || PHASES[0];

  return (
    <div className="relative z-20 border-b border-border bg-card/85 backdrop-blur-sm">
      {/* Row 1: Navigation + title */}
      <div className="flex items-center justify-between gap-2 px-3 pt-2.5 pb-1.5 sm:px-4">
        <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
          <Link
            href={`/skill/${skill.slug}`}
            aria-label={isId ? "Kembali ke detail skill" : "Back to skill detail"}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[7px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </Link>
          <span
            aria-hidden="true"
            className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-[7px] border sm:flex"
            style={{
              backgroundColor: phase.tintVar,
              borderColor: phase.borderVar,
              color: phase.accentVar,
            }}
          >
            <BookOpen className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-sm font-semibold text-foreground">
              {skill.title}
            </h1>
            <Badge
              variant="outline"
              className="mt-0.5 py-0 text-[10px]"
              style={{ borderColor: phase.borderVar, color: phase.accentVar }}
            >
              {tTree(`phase${skill.phase}`)}
            </Badge>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
          {onToggleClassroom && (
            <button
              type="button"
              onClick={onToggleClassroom}
              aria-label="Classroom Mode"
              title="Classroom Mode"
              className={`cursor-pointer rounded-[7px] p-1.5 transition-colors ${
                classroomMode
                  ? "bg-[var(--phase-3-tint)] text-[var(--phase-3-accent)]"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
            >
              <Users className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          {onUploadDoc && (
            <button
              type="button"
              onClick={onUploadDoc}
              aria-label="Upload Document"
              title="Upload Document"
              className="cursor-pointer rounded-[7px] p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <FileUp className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          {onGenerateSlides && (
            <button
              type="button"
              onClick={onGenerateSlides}
              aria-label="Generate Slides"
              title="Generate Slides"
              className="cursor-pointer rounded-[7px] p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <Presentation className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          {onGenerateSimulation && (
            <button
              type="button"
              onClick={onGenerateSimulation}
              aria-label="Interactive Simulation"
              title="Interactive Simulation"
              className="cursor-pointer rounded-[7px] p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <FlaskConical className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          {onToggleWorkspace && (
            <button
              type="button"
              onClick={onToggleWorkspace}
              aria-label="Workspace"
              title="Workspace"
              className={`cursor-pointer rounded-[7px] p-1.5 transition-colors ${
                workspaceOpen
                  ? "bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)]"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
            >
              <LayoutGrid className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          <Link
            href="/tree"
            className="ml-1 hidden whitespace-nowrap rounded-[7px] px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground sm:inline-flex"
          >
            {t("switchSkill")}
          </Link>
        </div>
      </div>

      {/* Row 2: Selectors toolbar */}
      {children && (
        <div className="flex flex-wrap items-center gap-1.5 px-3 pb-2.5 sm:gap-2 sm:px-4">
          {children}
        </div>
      )}
    </div>
  );
}
