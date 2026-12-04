"use client";

/**
 * Global 2-step verification gate.
 * When a signed-in user has an active authenticator factor but the session is still aal1
 * (password, Google or magic-link sign-in), this blocks the app until the 6-digit code is entered.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { KeyRound, LogOut, ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/components/auth/auth-provider";
import { ActionButton } from "@/components/ui/action-button";
import { notify } from "@/components/ui/toast";

export function MfaGate() {
  const isId = useLocale() === "id";
  const router = useRouter();
  const { user, signOut } = useAuth();
  const supabaseRef = useRef<ReturnType<typeof createClient> | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const getClient = () => {
    if (!supabaseRef.current) supabaseRef.current = createClient();
    return supabaseRef.current;
  };

  const check = useCallback(async () => {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return;
    try {
      const sb = getClient();
      const { data } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
      if (data && data.nextLevel === "aal2" && data.currentLevel !== "aal2") {
        const { data: factors } = await sb.auth.mfa.listFactors();
        const totp = factors?.totp?.find((f) => f.status === "verified");
        setFactorId(totp?.id ?? null);
      } else {
        setFactorId(null);
      }
    } catch {
      // Ignore transient AbortError / lock teardown during unmount or navigation
    }
  }, []);

  // Re-check whenever the signed-in user changes, and defer checks triggered by auth events
  // outside the GoTrue onAuthStateChange callback to prevent Navigator Web Lock re-entry deadlocks.
  useEffect(() => {
    if (!user) return;
    let active = true;
    let deferredTimer: number | null = null;
    const scheduleCheck = () => {
      if (!active) return;
      if (deferredTimer !== null) window.clearTimeout(deferredTimer);
      deferredTimer = window.setTimeout(() => {
        if (active) void check();
      }, 0);
    };

    scheduleCheck();
    const { data: sub } = getClient().auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "MFA_CHALLENGE_VERIFIED") {
        scheduleCheck();
      }
    });
    return () => {
      active = false;
      if (deferredTimer !== null) window.clearTimeout(deferredTimer);
      sub.subscription.unsubscribe();
    };
  }, [user, check]);

  const open = Boolean(user && factorId);

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const verify = async () => {
    if (!factorId || !/^\d{6}$/.test(code)) {
      setError(isId ? "Masukkan 6 digit angka." : "Enter the 6 digits.");
      return;
    }
    setBusy(true);
    setError("");
    const { error: err } = await getClient().auth.mfa.challengeAndVerify({ factorId, code });
    setBusy(false);
    if (err) {
      setError(
        isId
          ? "Kode salah atau sudah kedaluwarsa. Coba kode terbaru di aplikasi Anda."
          : "Wrong or expired code. Try the latest code in your app."
      );
      setCode("");
      return;
    }
    setCode("");
    setFactorId(null);
    notify.info(isId ? "Identitas terverifikasi" : "Identity verified");
    router.refresh();
  };

  if (!user) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="mfa-gate-title"
      onCancel={(e) => e.preventDefault()}
      className="m-auto w-[min(400px,calc(100vw-2rem))] rounded-[14px] border border-[var(--node-border)] bg-[var(--node-surface)] p-0 text-foreground shadow-2xl backdrop:bg-background/85 backdrop:backdrop-blur-sm"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void verify();
        }}
        className="space-y-4 p-5"
      >
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-[10px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] text-[var(--phase-2-accent)]">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 id="mfa-gate-title" className="text-base font-bold">
              {isId ? "Masukkan kode verifikasi" : "Enter verification code"}
            </h2>
            <p className="text-xs text-muted-foreground">
              {isId ? "Buka aplikasi authenticator di HP Anda." : "Open the authenticator app on your phone."}
            </p>
          </div>
        </div>

        <label className="block">
          <span className="sr-only">{isId ? "Kode 6 digit" : "6-digit code"}</span>
          <span className="relative block">
            <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              placeholder="123456"
              aria-invalid={Boolean(error)}
              className="w-full rounded-[8px] border border-border bg-background py-2.5 pl-10 pr-3 font-mono text-lg tracking-[0.4em] text-foreground outline-none focus:border-[var(--phase-0-accent)] focus:ring-1 focus:ring-[var(--phase-0-accent)]"
            />
          </span>
        </label>
        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}

        <ActionButton
          type="submit"
          loading={busy}
          disabled={code.length !== 6}
          className="inline-flex w-full items-center justify-center gap-2 rounded-[8px] bg-[var(--phase-0-accent)] px-4 py-2 text-sm font-semibold text-[var(--phase-on-accent)] transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {isId ? "Verifikasi" : "Verify"}
        </ActionButton>

        <button
          type="button"
          onClick={() => void signOut()}
          className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          {isId ? "Bukan Anda? Keluar" : "Not you? Sign out"}
        </button>
      </form>
    </dialog>
  );
}
