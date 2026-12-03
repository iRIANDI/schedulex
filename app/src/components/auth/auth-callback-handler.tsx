"use client";

import { useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { notify } from "@/components/ui/toast";
import { useLocale, useTranslations } from "next-intl";

/**
 * Handles auth callback flows cleanly:
 * - ?auth=confirmed -> email confirmed toast
 * - ?auth=recovery OR Supabase `PASSWORD_RECOVERY` auth event -> reset password modal
 */
export function AuthCallbackHandler() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const t = useTranslations("auth");
  const isId = useLocale() === "id";
  const authType = searchParams.get("auth");
  const [showResetModal, setShowResetModal] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (authType === "confirmed") {
      notify.created(t("emailConfirmed"), { id: "email-confirmed" });
      const url = new URL(window.location.href);
      url.searchParams.delete("auth");
      router.replace(url.pathname + url.search, { scroll: false });
    } else if (authType === "recovery") {
      setShowResetModal(true);
    }
  }, [authType, t, router]);

  // Also catch hash-fragment / PKCE PASSWORD_RECOVERY events from Supabase Auth directly
  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return;
    const supabase = createClient();
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        setShowResetModal(true);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const closeAndCleanUrl = () => {
    setShowResetModal(false);
    const url = new URL(window.location.href);
    if (url.searchParams.has("auth")) {
      url.searchParams.delete("auth");
      router.replace(url.pathname + url.search, { scroll: false });
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError("");
    setMessage("");

    if (newPassword.length < 8) {
      setError(isId ? "Kata sandi minimal 8 karakter." : "Password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(isId ? "Konfirmasi kata sandi tidak cocok." : "Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const supabase = createClient();
      const { error: err } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (err) throw err;
      setMessage(t("passwordUpdated"));
      notify.updated(t("passwordUpdated"));
      setTimeout(() => closeAndCleanUrl(), 1400);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to update password";
      setError(msg);
      notify.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (!showResetModal) return null;

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-background/80 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeAndCleanUrl();
      }}
    >
      <div className="relative mx-4 w-full max-w-sm rounded-[14px] border border-[var(--node-border)] bg-[var(--node-surface)] p-6 shadow-2xl">
        <h2 className="mb-4 text-center text-lg font-semibold text-foreground">
          {t("resetPassword")}
        </h2>
        <form onSubmit={handleUpdatePassword} noValidate className="space-y-3">
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder={t("newPassword")}
            autoComplete="new-password"
            autoFocus
            className="w-full rounded-[8px] border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-[var(--phase-0-accent)] focus:ring-1 focus:ring-[var(--phase-0-accent)]"
          />
          <input
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder={isId ? "Ulangi kata sandi baru" : "Confirm new password"}
            autoComplete="new-password"
            className="w-full rounded-[8px] border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-[var(--phase-0-accent)] focus:ring-1 focus:ring-[var(--phase-0-accent)]"
          />
          {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
          {message && <p className="text-xs text-[var(--phase-2-accent)]">{message}</p>}
          <button
            type="submit"
            disabled={submitting || !!message}
            className="w-full cursor-pointer rounded-[8px] bg-[var(--phase-0-accent)] px-4 py-2 text-sm font-semibold text-[var(--phase-on-accent)] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {submitting ? t("submitting") : t("updatePassword")}
          </button>
        </form>
        <button
          type="button"
          onClick={closeAndCleanUrl}
          aria-label={isId ? "Tutup" : "Close"}
          className="absolute right-3 top-3 cursor-pointer text-muted-foreground hover:text-foreground"
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M18 6L6 18M6 6l12 12" />
          </svg>
        </button>
      </div>
    </div>
  );
}
