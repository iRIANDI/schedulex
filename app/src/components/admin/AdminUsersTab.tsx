"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { ActionButton } from "@/components/ui/action-button";
import type { ToastKind } from "@/components/ui/toast";
import { ROLE_DEFINITIONS, SAAS_TIERS, formatIdr, type RbacRole } from "@/lib/rbac";
import type { AdminOverviewQueryOpts, AdminUserRow } from "./admin-types";

interface AdminUsersTabProps {
  isId: boolean;
  users: AdminUserRow[];
  setUsers: React.Dispatch<React.SetStateAction<AdminUserRow[]>>;
  usersHasMore: boolean;
  usersNextCursor: string | null;
  busy: boolean;
  onLoadMore: (opts: AdminOverviewQueryOpts) => Promise<void>;
  onError: (msg: string) => void;
  onNotice: (msg: string, kind?: ToastKind) => void;
}

export function AdminUsersTab({
  isId,
  users,
  setUsers,
  usersHasMore,
  usersNextCursor,
  busy,
  onLoadMore,
  onError,
  onNotice,
}: AdminUsersTabProps) {
  const t = useTranslations("admin");
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);

  const handleUserAccessChange = async (
    userId: string,
    patch: { plan?: string; rbacRole?: RbacRole }
  ) => {
    if (updatingUserId === userId) return;
    setUpdatingUserId(userId);
    onError("");
    try {
      const res = await fetch("/api/admin/overview", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, ...patch }),
      });
      if (res.ok) {
        const json = (await res.json()) as { plan?: string; rbacRole?: RbacRole };
        setUsers((prev) =>
          prev.map((u) =>
            u.id === userId
              ? {
                  ...u,
                  plan: json.plan ?? patch.plan ?? u.plan,
                  rbac_role: json.rbacRole ?? patch.rbacRole ?? u.rbac_role,
                }
              : u
          )
        );
        onNotice(t("planUpdated"));
      } else {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        onError(err.error || "Failed updating user access");
      }
    } finally {
      setUpdatingUserId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* RBAC & SaaS Tier Policy Summary */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="space-y-2.5 rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-4">
          <h3 className="text-xs font-bold text-foreground">
            {isId ? "Matriks Role RBAC Sistem" : "System RBAC Roles"}
          </h3>
          <div className="space-y-2">
            {Object.values(ROLE_DEFINITIONS).map((r) => (
              <div
                key={r.role}
                className="rounded-[8px] border border-border bg-background p-2.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold" style={{ color: r.badgeColor }}>
                    {isId ? r.labelId : r.labelEn}
                  </span>
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {r.permissions.length} {isId ? "izin" : "perms"}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {isId ? r.descriptionId : r.descriptionEn}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-2.5 rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-4">
          <h3 className="text-xs font-bold text-foreground">
            {isId ? "Batasan Paket SaaS (Anak, Remaja, Dewasa Muda)" : "SaaS Package Limits"}
          </h3>
          <div className="space-y-2">
            {SAAS_TIERS.map((tier) => (
              <div
                key={tier.id}
                className="rounded-[8px] border border-border bg-background p-2.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-foreground">
                    {isId ? tier.nameId : tier.nameEn}
                  </span>
                  <span className="font-mono text-[11px] font-semibold tabular-nums text-[var(--phase-2-accent)]">
                    {formatIdr(tier.defaultMonthlyIdr)}/bln
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Profil: <strong>{tier.maxProfiles >= 99 ? "Unlimited" : tier.maxProfiles}</strong>,
                  AI/hari:{" "}
                  <strong>{tier.dailyAiMessages === Infinity ? "Unlimited" : tier.dailyAiMessages}</strong>,
                  Bank Soal: <strong>Lv.1–{tier.maxQuizLevel}</strong>,
                  Liga: <strong>{isId ? tier.maxLeagueDivisionId : tier.maxLeagueDivisionEn}</strong>
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Cursor-Paginated Accounts Table */}
      <section className="overflow-hidden rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)]">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border bg-secondary/40 text-muted-foreground">
                <th className="px-4 py-3 font-semibold">{t("colEmail")}</th>
                <th className="px-4 py-3 font-semibold">{t("colUsername")}</th>
                <th className="px-4 py-3 font-semibold">{isId ? "Paket SaaS" : "SaaS Plan"}</th>
                <th className="px-4 py-3 font-semibold">{isId ? "Role RBAC" : "RBAC Role"}</th>
                <th className="px-4 py-3 font-semibold">{t("colCreated")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {users.map((u) => {
                const rowBusy = updatingUserId === u.id;
                const currentRole: RbacRole =
                  u.rbac_role || (u.plan === "admin" ? "super_admin" : "member");
                return (
                  <tr key={u.id} className="hover:bg-accent/30">
                    <td className="px-4 py-2.5 font-medium text-foreground">{u.email || "—"}</td>
                    <td className="px-4 py-2.5 text-muted-foreground">{u.username || "—"}</td>
                    <td className="px-4 py-2.5">
                      <select
                        aria-label={`Plan for ${u.email || u.id}`}
                        value={u.plan}
                        disabled={rowBusy}
                        onChange={(e) => void handleUserAccessChange(u.id, { plan: e.target.value })}
                        className="rounded-[6px] border border-border bg-background px-2 py-1 font-mono text-[11px] text-foreground disabled:opacity-50"
                      >
                        <option value="free">free (Explorer)</option>
                        <option value="basic">basic (Scholar)</option>
                        <option value="pro">pro (Mastery Pro)</option>
                        <option value="admin">admin (Full)</option>
                      </select>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="inline-flex items-center gap-1.5">
                        <select
                          aria-label={`Role for ${u.email || u.id}`}
                          value={currentRole}
                          disabled={rowBusy}
                          onChange={(e) =>
                            void handleUserAccessChange(u.id, {
                              rbacRole: e.target.value as RbacRole,
                            })
                          }
                          className="rounded-[6px] border border-border bg-background px-2 py-1 font-mono text-[11px] text-foreground disabled:opacity-50"
                        >
                          <option value="member">member</option>
                          <option value="mentor">mentor</option>
                          <option value="moderator">moderator</option>
                          <option value="super_admin">super_admin</option>
                        </select>
                        {rowBusy && (
                          <Loader2
                            className="h-3.5 w-3.5 animate-spin text-[var(--phase-0-accent)]"
                            aria-hidden="true"
                          />
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] tabular-nums text-muted-foreground">
                      {u.created_at?.slice(0, 10)}
                    </td>
                  </tr>
                );
              })}
              {users.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-muted-foreground">
                    {t("noRows")}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {usersHasMore && usersNextCursor && (
          <div className="border-t border-border p-3 text-center">
            <ActionButton
              loading={busy}
              onClick={() => onLoadMore({ userCursor: usersNextCursor, append: true })}
              className="inline-flex items-center gap-1.5 rounded-[7px] border border-border bg-secondary px-4 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
            >
              {t("loadMoreCursor")}
            </ActionButton>
          </div>
        )}
      </section>
    </div>
  );
}
