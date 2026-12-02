"use client";

import { useEffect, useState } from "react";
import { Trophy, Medal, Award, ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { useAuth } from "@/components/auth/auth-provider";

type LeaderboardEntry = {
  id: string;
  username: string;
  avatar_url: string;
  xp: number;
  level: number;
  current_streak: number;
  longest_streak: number;
};

export default function LeaderboardPage() {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const { user } = useAuth();
  const t = useTranslations("leaderboard");

  useEffect(() => {
    const fetchLeaderboard = async () => {
      try {
        const supabase = createClient();
        const result = await Promise.race([
          supabase.from("leaderboard").select("*").limit(100),
          new Promise<{ data: null }>((r) =>
            setTimeout(() => r({ data: null }), 5000)
          ),
        ]);
        setEntries((result as { data: LeaderboardEntry[] | null }).data ?? []);
      } catch {
        // Ignore offline/unconfigured error cleanly
      } finally {
        setLoading(false);
      }
    };

    fetchLeaderboard();
  }, []);

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <div className="mb-6 flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-[-0.02em] text-foreground">
            {t("title")}
          </h1>
          <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
        </div>
        <Link
          href="/tree"
          className="inline-flex items-center gap-1.5 rounded-[8px] border border-border bg-[var(--node-surface)] px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
        >
          <ArrowLeft className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
          {t("backToTree")}
        </Link>
      </div>

      {loading ? (
        <div className="flex justify-center py-20">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-[var(--phase-0-accent)] border-t-transparent" />
        </div>
      ) : entries.length === 0 ? (
        <div className="rounded-[11px] border border-[var(--node-border)] bg-[var(--node-surface)] p-8 text-center text-muted-foreground">
          <p className="text-base font-semibold text-foreground">{t("empty")}</p>
          <p className="mt-1 text-sm">{t("emptyHint")}</p>
        </div>
      ) : (
        <div className="space-y-2">
          {entries.map((entry, index) => {
            const isMe = user?.id === entry.id;

            return (
              <div
                key={entry.id}
                className={`flex items-center gap-3 rounded-[10px] border p-3 transition-colors ${
                  isMe
                    ? "border-[var(--phase-0-border)] bg-[var(--phase-0-tint)]"
                    : "border-[var(--node-border)] bg-[var(--node-surface)] hover:bg-accent/40"
                }`}
              >
                {/* Rank */}
                <div className="flex h-8 w-8 shrink-0 items-center justify-center font-mono text-sm font-bold text-muted-foreground">
                  {index === 0 ? (
                    <Trophy className="h-4 w-4 text-[var(--phase-3-accent)]" aria-label="#1" />
                  ) : index === 1 ? (
                    <Medal className="h-4 w-4 text-[var(--phase-1-accent)]" aria-label="#2" />
                  ) : index === 2 ? (
                    <Award className="h-4 w-4 text-[var(--phase-4-accent)]" aria-label="#3" />
                  ) : (
                    `#${index + 1}`
                  )}
                </div>

                {/* Avatar */}
                {entry.avatar_url ? (
                  <img
                    src={entry.avatar_url}
                    alt={entry.username}
                    className="h-9 w-9 shrink-0 rounded-full"
                  />
                ) : (
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] text-sm font-semibold text-[var(--phase-0-accent)]">
                    {(entry.username || "?")[0].toUpperCase()}
                  </div>
                )}

                {/* Info */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-semibold text-foreground">
                      {entry.username || "Anonymous"}
                    </span>
                    {isMe && (
                      <span className="rounded-[4px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--phase-0-accent)]">
                        {t("you")}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Lv.{entry.level} · {t("streak")} {entry.current_streak}
                    {t("days")}
                  </div>
                </div>

                {/* XP */}
                <div className="shrink-0 text-right">
                  <div className="font-mono text-sm font-bold text-[var(--phase-0-accent)] tabular-nums">
                    {entry.xp.toLocaleString()} XP
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
