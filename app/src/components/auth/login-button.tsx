"use client";

import { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  Mail,
  Zap,
  ShieldCheck,
  X,
  CalendarDays,
  Network,
  Trophy,
  LogOut,
  ArrowRight,
  ChevronDown,
  Lock,
  KeyRound,
  Sparkles,
} from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { useAuth } from "./auth-provider";
import { createClient } from "@/lib/supabase/client";
import { useLocale, useTranslations } from "next-intl";
import { PricingModal } from "@/components/pricing-modal";
import { TwoFactorPanel } from "@/components/auth/two-factor-panel";
import { ChangePasswordPanel } from "@/components/auth/change-password-panel";
import { ActionButton } from "@/components/ui/action-button";
import {
  animateSurfaceEntrance,
  getMotionMode,
  setMotionMode,
  type MotionMode,
} from "@/lib/motion";
import { useRouteTransition } from "@/components/route-transition-loader";
import { notify } from "@/components/ui/toast";

export const OPEN_LOGIN_EVENT = "schedulex:open-login";

export function triggerLoginModal() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(OPEN_LOGIN_EVENT));
  }
}

export function LoginButton() {
  const { user, loading, isAdmin, planInfo, signOut } = useAuth();
  const [activeDialog, setActiveDialog] = useState<
    "none" | "account" | "pricing" | "twofa" | "password"
  >("none");
  const [showLoginModal, setShowLoginModal] = useState(false);
  const { brand } = useRouteTransition();
  const t = useTranslations("auth");

  // Global listener so Read-Only Guest buttons can open the Login Modal immediately
  useEffect(() => {
    const handler = () => setShowLoginModal(true);
    window.addEventListener(OPEN_LOGIN_EVENT, handler);
    return () => window.removeEventListener(OPEN_LOGIN_EVENT, handler);
  }, []);

  // Hide login button if Supabase is not configured
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return null;
  }

  if (loading) {
    return <div className="h-8 w-8 animate-pulse rounded-full bg-muted" />;
  }

  if (!user) {
    return (
      <>
        <ActionButton
          onClick={() => setShowLoginModal(true)}
          lockMs={140}
          icon={<Lock className="h-3.5 w-3.5" aria-hidden="true" />}
          className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] px-3 py-1.5 text-xs font-semibold text-[var(--phase-0-accent)] transition-colors hover:bg-accent sm:text-sm"
        >
          {t("login")}
        </ActionButton>
        {showLoginModal &&
          createPortal(
            <LoginModal onClose={() => setShowLoginModal(false)} />,
            document.body
          )}
      </>
    );
  }

  const avatar = user.user_metadata?.avatar_url;
  const name =
    user.user_metadata?.full_name ||
    user.user_metadata?.user_name ||
    user.email?.split("@")[0] ||
    "User";

  return (
    <>
      <button
        type="button"
        onClick={() => setActiveDialog("account")}
        aria-haspopup="dialog"
        className="inline-flex cursor-pointer items-center gap-2 rounded-[8px] border border-border bg-secondary/60 px-2 py-1 text-foreground transition-colors hover:bg-accent"
      >
        {avatar ? (
          /* eslint-disable-next-line @next/next/no-img-element -- external OAuth avatar URL */
          <img
            src={avatar}
            alt={name}
            width={26}
            height={26}
            className="h-6.5 w-6.5 rounded-full object-cover"
          />
        ) : (
          <div className="flex h-6.5 w-6.5 items-center justify-center rounded-full border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] text-xs font-semibold text-[var(--phase-0-accent)]">
            {name[0].toUpperCase()}
          </div>
        )}
        <span className="hidden max-w-[110px] truncate text-xs font-medium sm:inline">
          {name}
        </span>
        {isAdmin && (
          <ShieldCheck
            className="hidden h-3.5 w-3.5 text-[var(--phase-0-accent)] sm:inline"
            aria-hidden="true"
          />
        )}
        <ChevronDown className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
      </button>

      {activeDialog === "account" && (
        <AccountCommandDialog
          name={name}
          email={user.email || ""}
          avatar={avatar}
          isAdmin={isAdmin}
          planInfo={planInfo}
          onClose={() => setActiveDialog("none")}
          onOpenPricing={() => setActiveDialog("pricing")}
          onOpenSecurity={() => setActiveDialog("twofa")}
          onOpenChangePassword={() => setActiveDialog("password")}
          onSignOut={async () => {
            await signOut();
            setActiveDialog("none");
          }}
        />
      )}

      {activeDialog === "pricing" && (
        <PricingModal onClose={() => setActiveDialog("none")} />
      )}
      {activeDialog === "twofa" && (
        <TwoFactorPanel
          issuer={brand?.brandTitle}
          onClose={() => setActiveDialog("none")}
        />
      )}
      {activeDialog === "password" && (
        <ChangePasswordPanel
          email={user.email || ""}
          onClose={() => setActiveDialog("none")}
        />
      )}
    </>
  );
}

/**
 * Native <dialog> User Account Command Modal (Modern Web Guidance + Anime.js v4).
 * Conditionally exposes the Backend Admin Console entry ONLY to verified Admin members.
 */
function AccountCommandDialog({
  name,
  email,
  avatar,
  isAdmin,
  planInfo,
  onClose,
  onOpenPricing,
  onOpenSecurity,
  onOpenChangePassword,
  onSignOut,
}: {
  name: string;
  email: string;
  avatar?: string;
  isAdmin: boolean;
  planInfo: { plan: string; dailyLimit: number; todayUsed: number } | null;
  onClose: () => void;
  onOpenPricing: () => void;
  onOpenSecurity: () => void;
  onOpenChangePassword: () => void;
  onSignOut: () => Promise<void>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const pressedOutsideRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const router = useRouter();
  const { startRouteTransition } = useRouteTransition();
  const t = useTranslations("auth");
  const tNav = useTranslations("nav");
  const isIdLocale = useLocale() === "id";
  const [mfaEnabled, setMfaEnabled] = useState<boolean | null>(null);
  const [motionPref, setMotionPref] = useState<MotionMode>(() => getMotionMode());

  useEffect(() => {
    let active = true;
    createClient()
      .auth.mfa.listFactors()
      .then(({ data }) => {
        if (!active) return;
        const verified = Boolean(data?.totp?.some((f) => f.status === "verified"));
        setMfaEnabled(verified);
      })
      .catch(() => {
        if (active) setMfaEnabled(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const toggleMotionPref = () => {
    const next: MotionMode = motionPref === "dynamic" ? "calm" : "dynamic";
    setMotionMode(next);
    setMotionPref(next);
    notify.updated(
      next === "dynamic"
        ? isIdLocale ? "Animasi UI: Dinamis" : "UI Motion: Dynamic"
        : isIdLocale ? "Animasi UI: Tenang" : "UI Motion: Calm",
      { id: "motion-mode" }
    );
  };

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) {
      dialog.showModal();
    }
    animateSurfaceEntrance(surfaceRef.current);

    const handleClose = () => onCloseRef.current();
    dialog.addEventListener("close", handleClose);
    return () => {
      dialog.removeEventListener("close", handleClose);
      if (dialog.open) dialog.close();
    };
  }, []);

  const isPointerOutside = (e: React.PointerEvent<HTMLDialogElement>) => {
    const d = dialogRef.current;
    if (!d) return false;
    const r = d.getBoundingClientRect();
    return (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    );
  };

  const navigateAndClose = async (path: string) => {
    dialogRef.current?.close();
    startRouteTransition(path);
    router.push(path);
  };

  const usagePct =
    planInfo && planInfo.dailyLimit !== Infinity && planInfo.dailyLimit > 0
      ? Math.min(100, Math.round((planInfo.todayUsed / planInfo.dailyLimit) * 100))
      : 0;

  if (typeof document === "undefined") return null;

  return createPortal(
    <dialog
      ref={dialogRef}
      aria-labelledby="account-modal-title"
      onPointerDown={(e) => {
        pressedOutsideRef.current = isPointerOutside(e);
      }}
      onPointerUp={(e) => {
        if (pressedOutsideRef.current && isPointerOutside(e)) {
          dialogRef.current?.close();
        }
      }}
      className="m-auto w-[min(440px,calc(100vw-2rem))] overflow-visible rounded-[14px] border border-[var(--node-border)] bg-transparent p-0 shadow-2xl backdrop:bg-background/75 backdrop:backdrop-blur-sm"
    >
      <div
        ref={surfaceRef}
        className="overflow-hidden rounded-[14px] bg-[var(--node-surface)] text-foreground"
      >
        {/* Account Identity Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border bg-secondary/35 px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            {avatar ? (
              /* eslint-disable-next-line @next/next/no-img-element -- external OAuth avatar URL */
              <img
                src={avatar}
                alt={name}
                width={42}
                height={42}
                className="h-10.5 w-10.5 shrink-0 rounded-full border border-border object-cover"
              />
            ) : (
              <div className="flex h-10.5 w-10.5 shrink-0 items-center justify-center rounded-full border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] text-base font-bold text-[var(--phase-0-accent)]">
                {name[0].toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <h2
                id="account-modal-title"
                className="truncate text-base font-bold tracking-[-0.02em] text-foreground"
              >
                {name}
              </h2>
              <p className="truncate font-mono text-[11px] text-muted-foreground">{email}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                {isAdmin ? (
                  <span className="inline-flex items-center gap-1 rounded-[5px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--phase-0-accent)]">
                    <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                    {t("adminBadge")}
                  </span>
                ) : (
                  <span className="rounded-[5px] border border-[var(--phase-1-border)] bg-[var(--phase-1-tint)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--phase-1-accent)]">
                    {planInfo?.plan === "pro"
                      ? "Pro"
                      : planInfo?.plan === "basic"
                        ? "Basic"
                        : "Free"}
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label={t("closeModal")}
            className="cursor-pointer rounded-[8px] p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Non-admin quota meter */}
        {!isAdmin && planInfo && planInfo.dailyLimit !== Infinity && (
          <div className="border-b border-border px-5 py-3">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-muted-foreground">{t("todayUsage")}</span>
              <span className="font-mono font-semibold text-foreground tabular-nums">
                {planInfo.todayUsed}/{planInfo.dailyLimit}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-border">
              <div
                className="h-full rounded-full bg-[var(--phase-1-accent)] transition-[width] duration-300"
                style={{ width: `${usagePct}%` }}
              />
            </div>
          </div>
        )}

        {/* Workspace Navigation Menu */}
        <div className="space-y-2 p-4">
          <p className="px-1 text-[11px] font-medium text-muted-foreground">
            {t("accountMenuWorkspace")}
          </p>

          <div className="grid grid-cols-1 gap-1.5">
            <ActionButton
              onClick={() => navigateAndClose("/schedule")}
              icon={<CalendarDays className="h-4 w-4 shrink-0 text-[var(--phase-1-accent)]" aria-hidden="true" />}
              className="flex w-full items-center justify-between gap-2.5 rounded-[9px] border border-border bg-background px-3.5 py-2.5 text-left text-xs font-semibold text-foreground transition-colors hover:bg-accent"
            >
              <span className="flex-1">{tNav("schedule")}</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </ActionButton>

            <ActionButton
              onClick={() => navigateAndClose("/tree")}
              icon={<Network className="h-4 w-4 shrink-0 text-[var(--phase-0-accent)]" aria-hidden="true" />}
              className="flex w-full items-center justify-between gap-2.5 rounded-[9px] border border-border bg-background px-3.5 py-2.5 text-left text-xs font-semibold text-foreground transition-colors hover:bg-accent"
            >
              <span className="flex-1">{tNav("skillTree")}</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </ActionButton>

            <ActionButton
              onClick={() => navigateAndClose("/leaderboard")}
              icon={<Trophy className="h-4 w-4 shrink-0 text-[var(--phase-3-accent)]" aria-hidden="true" />}
              className="flex w-full items-center justify-between gap-2.5 rounded-[9px] border border-border bg-background px-3.5 py-2.5 text-left text-xs font-semibold text-foreground transition-colors hover:bg-accent"
            >
              <span className="flex-1">{tNav("leaderboard")}</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </ActionButton>
          </div>

          {/* Account security: Two-step verification, Change Password & Dynamic Motion */}
          <div className="space-y-1.5 pt-2">
            <ActionButton
              onClick={onOpenSecurity}
              icon={<ShieldCheck className="h-4 w-4 shrink-0 text-[var(--phase-2-accent)]" aria-hidden="true" />}
              className="flex w-full items-center justify-between gap-2.5 rounded-[9px] border border-border bg-background px-3.5 py-2.5 text-left text-xs font-semibold text-foreground transition-colors hover:bg-accent"
            >
              <span className="flex-1">
                {isIdLocale ? "Verifikasi 2 Langkah (2FA)" : "Two-step verification"}
              </span>
              {mfaEnabled !== null && (
                <span
                  className={`rounded-[5px] border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                    mfaEnabled
                      ? "border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] text-[var(--phase-2-accent)]"
                      : "border-border bg-secondary text-muted-foreground"
                  }`}
                >
                  {mfaEnabled
                    ? isIdLocale ? "Aktif" : "On"
                    : isIdLocale ? "Opsional" : "Optional"}
                </span>
              )}
              <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
            </ActionButton>

            <div className="grid grid-cols-2 gap-1.5">
              <ActionButton
                onClick={onOpenChangePassword}
                icon={<KeyRound className="h-3.5 w-3.5 text-[var(--phase-0-accent)]" aria-hidden="true" />}
                className="flex items-center justify-center gap-1.5 rounded-[9px] border border-border bg-background px-2.5 py-2 text-[11.5px] font-semibold text-foreground transition-colors hover:bg-accent"
              >
                <span className="truncate">
                  {isIdLocale ? "Ubah Sandi" : "Password"}
                </span>
              </ActionButton>

              <button
                type="button"
                onClick={toggleMotionPref}
                className="flex cursor-pointer items-center justify-center gap-1.5 rounded-[9px] border border-border bg-background px-2.5 py-2 text-[11.5px] font-semibold text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--phase-1-accent)]" aria-hidden="true" />
                <span className="truncate">
                  {motionPref === "dynamic"
                    ? isIdLocale ? "Animasi: Dinamis" : "Motion: Dynamic"
                    : isIdLocale ? "Animasi: Tenang" : "Motion: Calm"}
                </span>
              </button>
            </div>
          </div>

          {/* STRICT ADMIN-ONLY MENU: Completely absent from DOM when !isAdmin */}
          {isAdmin && (
            <div className="pt-2">
              <p className="mb-1.5 px-1 text-[11px] font-medium text-[var(--phase-0-accent)]">
                {t("adminZoneLabel")}
              </p>
              <ActionButton
                onClick={() => navigateAndClose("/admin")}
                icon={<ShieldCheck className="h-4.5 w-4.5 text-[var(--phase-0-accent)]" aria-hidden="true" />}
                className="flex w-full items-center gap-3 rounded-[10px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] px-3.5 py-3 text-left transition-opacity hover:opacity-90"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-[var(--phase-0-accent)]">
                    {t("backendAdmin")}
                  </div>
                  <div className="mt-0.5 text-[11px] font-normal text-muted-foreground">
                    {t("backendAdminDesc")}
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-[var(--phase-0-accent)]" aria-hidden="true" />
              </ActionButton>
            </div>
          )}

          {/* Non-Admin Upgrade CTA */}
          {!isAdmin && (
            <div className="pt-1">
              <ActionButton
                onClick={onOpenPricing}
                icon={<Zap className="h-4 w-4 shrink-0 text-[var(--phase-0-accent)]" aria-hidden="true" />}
                className="flex w-full items-center justify-between gap-2.5 rounded-[9px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] px-3.5 py-2.5 text-left text-xs font-semibold text-[var(--phase-0-accent)] transition-opacity hover:opacity-90"
              >
                <span className="flex-1">{t("upgrade")}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </ActionButton>
            </div>
          )}
        </div>

        {/* Footer Sign Out */}
        <div className="flex items-center justify-between border-t border-border bg-secondary/25 px-4 py-3">
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="cursor-pointer rounded-[7px] px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            {t("closeModal")}
          </button>
          <ActionButton
            onClick={onSignOut}
            icon={<LogOut className="h-3.5 w-3.5" aria-hidden="true" />}
            loadingLabel={t("signingOut")}
            className="inline-flex items-center gap-1.5 rounded-[7px] border border-destructive/35 bg-destructive/10 px-3.5 py-1.5 text-xs font-semibold text-destructive transition-colors hover:bg-destructive/20"
          >
            {t("logout")}
          </ActionButton>
        </div>
      </div>
    </dialog>,
    document.body
  );
}

type ModalView = "login" | "signup" | "forgot" | "resetSent" | "signupSent";

/** Maps raw Supabase auth messages to friendly, localized text. Unknown messages pass through. */
function friendlyAuthError(raw: string, isId: boolean): string {
  const m = raw.toLowerCase();
  if (m.includes("invalid login credentials"))
    return isId
      ? "Email atau kata sandi salah. Periksa lagi, atau pakai \"Lupa kata sandi?\" untuk membuat yang baru."
      : "Wrong email or password. Check again, or use \"Forgot password?\" to set a new one.";
  if (m.includes("email not confirmed"))
    return isId
      ? "Email belum dikonfirmasi. Buka tautan konfirmasi di kotak masuk Anda."
      : "Email not confirmed yet. Open the confirmation link in your inbox.";
  if (m.includes("user already registered"))
    return isId ? "Email ini sudah terdaftar. Silakan masuk." : "This email is already registered. Please log in.";
  if (m.includes("rate limit") || m.includes("too many"))
    return isId
      ? "Terlalu banyak percobaan. Tunggu beberapa menit lalu coba lagi."
      : "Too many attempts. Wait a few minutes and try again.";
  if (m.includes("password should be"))
    return isId ? "Kata sandi minimal 6 karakter." : "Password must be at least 6 characters.";
  if (m.includes("failed to fetch") || m.includes("network"))
    return isId ? "Koneksi terputus. Periksa internet Anda." : "Connection lost. Check your internet.";
  return raw;
}

function LoginModal({ onClose }: { onClose: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [view, setView] = useState<ModalView>("login");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [oauthBusy, setOauthBusy] = useState<"google" | "github" | null>(null);
  const [enabledOAuth, setEnabledOAuth] = useState<{
    google: boolean;
    github: boolean;
    loaded: boolean;
  }>({ google: false, github: false, loaded: false });
  const surfaceRef = useRef<HTMLDivElement>(null);
  const t = useTranslations("auth");
  const currentLocale = useLocale();
  const isIdLocale = currentLocale === "id";
  const supabase = createClient();

  useEffect(() => {
    animateSurfaceEntrance(surfaceRef.current);
  }, []);

  // Dynamically check which external OAuth providers are enabled on the connected Supabase project
  useEffect(() => {
    let active = true;
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) return;
    fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data?.external) return;
        setEnabledOAuth({
          google: Boolean(data.external.google),
          github: Boolean(data.external.github),
          loaded: true,
        });
      })
      .catch(() => {
        if (active) setEnabledOAuth({ google: false, github: false, loaded: true });
      });
    return () => {
      active = false;
    };
  }, []);

  const handleOAuth = async (provider: "google" | "github") => {
    if (oauthBusy || submitting) return;
    if (provider === "google" && !enabledOAuth.google) {
      setError(t("oauthNotEnabled"));
      return;
    }
    if (provider === "github" && !enabledOAuth.github) {
      setError(t("oauthNotEnabled"));
      return;
    }
    setError("");
    setOauthBusy(provider);
    try {
      const { error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: `${window.location.origin}/api/auth/callback?next=${window.location.pathname}`,
        },
      });
      if (oauthErr) {
        setError(oauthErr.message);
      }
    } finally {
      setOauthBusy(null);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError("");
    setMessage("");

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setError(isIdLocale ? "Masukkan alamat email yang valid." : "Please enter a valid email address.");
      return;
    }
    if (view !== "forgot" && password.length < 6) {
      setError(isIdLocale ? "Kata sandi minimal 6 karakter." : "Password must be at least 6 characters.");
      return;
    }

    setSubmitting(true);

    try {
      if (view === "signup") {
        const { error } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/api/auth/callback?next=/${currentLocale}`,
          },
        });
        if (error) throw error;
        setView("signupSent");
      } else if (view === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
          redirectTo: `${window.location.origin}/api/auth/callback?next=/${currentLocale}&type=recovery`,
        });
        if (error) throw error;
        notify.created(t("resetEmailSent"), { description: trimmedEmail });
        setView("resetSent");
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (error) throw error;
        onClose();
      }
    } catch (err: unknown) {
      const msg = friendlyAuthError(
        err instanceof Error ? err.message : isIdLocale ? "Autentikasi gagal" : "Authentication failed",
        isIdLocale
      );
      setError(msg);
      notify.error(msg, { id: "auth-error" });
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendConfirmation = async () => {
    if (submitting) return;
    setError("");
    setMessage("");
    setSubmitting(true);
    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email,
        options: {
          emailRedirectTo: `${window.location.origin}/api/auth/callback`,
        },
      });
      if (error) throw error;
      setMessage(t("resendSuccess"));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to resend");
    } finally {
      setSubmitting(false);
    }
  };

  const switchView = (v: ModalView) => {
    setView(v);
    setError("");
    setMessage("");
  };

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/55 backdrop-blur-sm"
      style={{ margin: 0, padding: 0 }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      role="dialog"
      aria-modal="true"
      aria-label={t("login")}
    >
      <div
        ref={surfaceRef}
        className="relative mx-4 max-h-[85vh] w-full max-w-sm overflow-y-auto rounded-[14px] border border-[var(--node-border)] bg-[var(--node-surface)] p-6 shadow-2xl"
        style={{ marginTop: 0 }}
      >
        <h2 className="mb-4 text-center text-lg font-bold tracking-[-0.02em] text-foreground">
          {view === "forgot" || view === "resetSent"
            ? t("resetPassword")
            : view === "signup" || view === "signupSent"
              ? t("signUp")
              : t("login")}
        </h2>

        {view === "signupSent" && (
          <div className="space-y-4 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] text-[var(--phase-2-accent)]">
              <Mail className="h-5 w-5" aria-hidden="true" />
            </div>
            <p className="text-sm text-foreground">{t("checkEmail")}</p>
            <p className="text-xs text-muted-foreground">{email}</p>
            {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
            {message && <p role="status" className="text-xs text-[var(--phase-2-accent)]">{message}</p>}
            <ActionButton
              onClick={handleResendConfirmation}
              loading={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-border px-4 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
            >
              {t("resendEmail")}
            </ActionButton>
            <button
              type="button"
              onClick={() => switchView("login")}
              className="cursor-pointer text-xs font-medium text-[var(--phase-0-accent)] hover:underline"
            >
              {t("login")}
            </button>
          </div>
        )}

        {view === "resetSent" && (
          <div className="space-y-4 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[var(--phase-1-border)] bg-[var(--phase-1-tint)] text-[var(--phase-1-accent)]">
              <Mail className="h-5 w-5" aria-hidden="true" />
            </div>
            <p className="text-sm text-foreground">{t("resetEmailSent")}</p>
            <p className="text-xs text-muted-foreground">{email}</p>
            <button
              type="button"
              onClick={() => switchView("login")}
              className="cursor-pointer text-xs font-medium text-[var(--phase-0-accent)] hover:underline"
            >
              {t("login")}
            </button>
          </div>
        )}

        {(view === "login" || view === "signup" || view === "forgot") && (
          <>
            <p className="mb-3 text-center text-xs leading-relaxed text-muted-foreground">
              {t("loginBenefit")}
            </p>

            <form onSubmit={handleEmailAuth} noValidate className="space-y-3">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t("emailPlaceholder")}
                required
                autoFocus
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-[var(--phase-0-accent)] focus:ring-1 focus:ring-[var(--phase-0-accent)]"
              />
              {view !== "forgot" && (
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t("passwordPlaceholder")}
                  required
                  minLength={6}
                  className="w-full rounded-[8px] border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-[var(--phase-0-accent)] focus:ring-1 focus:ring-[var(--phase-0-accent)]"
                />
              )}
              {error && <p role="alert" className="rounded-[8px] border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>}
              {message && <p role="status" className="text-xs text-[var(--phase-2-accent)]">{message}</p>}
              <ActionButton
                type="submit"
                loading={submitting}
                loadingLabel={t("submitting")}
                className="inline-flex w-full items-center justify-center gap-2 rounded-[8px] bg-[var(--phase-0-accent)] px-4 py-2 text-sm font-semibold text-[var(--phase-on-accent)] transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {view === "signup"
                  ? t("signUp")
                  : view === "forgot"
                    ? t("resetPassword")
                    : t("loginWithEmail")}
              </ActionButton>
            </form>

            {view !== "forgot" && (enabledOAuth.google || enabledOAuth.github) && (
              <>
                <div className="my-4 flex items-center gap-3">
                  <div className="h-px flex-1 bg-border" />
                  <span className="text-xs text-muted-foreground">{t("or")}</span>
                  <div className="h-px flex-1 bg-border" />
                </div>
                <div className="space-y-2">
                  {enabledOAuth.google && (
                    <ActionButton
                      onClick={() => handleOAuth("google")}
                      loading={oauthBusy === "google"}
                      disabled={submitting || oauthBusy !== null}
                      icon={
                        <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                          <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4" />
                          <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                          <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
                          <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
                        </svg>
                      }
                      className="flex w-full items-center justify-center gap-2 rounded-[8px] border border-border px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                    >
                      {t("continueWithGoogle")}
                    </ActionButton>
                  )}
                  {enabledOAuth.github && (
                    <ActionButton
                      onClick={() => handleOAuth("github")}
                      loading={oauthBusy === "github"}
                      disabled={submitting || oauthBusy !== null}
                      icon={
                        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                          <path d="M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z" />
                        </svg>
                      }
                      className="flex w-full items-center justify-center gap-2 rounded-[8px] border border-border px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                    >
                      {t("continueWithGitHub")}
                    </ActionButton>
                  )}
                </div>
              </>
            )}

            {view !== "forgot" &&
              enabledOAuth.loaded &&
              !enabledOAuth.google &&
              !enabledOAuth.github && (
                <p className="mt-3 rounded-[8px] border border-border bg-secondary/50 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
                  {t("oauthNotEnabled")}
                </p>
              )}

            {view === "login" && (
              <p className="mt-2 text-center">
                <button
                  type="button"
                  onClick={() => switchView("forgot")}
                  className="cursor-pointer text-xs text-muted-foreground hover:text-[var(--phase-0-accent)] hover:underline"
                >
                  {t("forgotPassword")}
                </button>
              </p>
            )}

            <p className="mt-3 text-center text-xs text-muted-foreground">
              {view === "forgot" ? (
                <button
                  type="button"
                  onClick={() => switchView("login")}
                  className="cursor-pointer font-medium text-[var(--phase-0-accent)] hover:underline"
                >
                  {t("login")}
                </button>
              ) : view === "signup" ? (
                <>
                  {t("haveAccount")}{" "}
                  <button
                    type="button"
                    onClick={() => switchView("login")}
                    className="cursor-pointer font-medium text-[var(--phase-0-accent)] hover:underline"
                  >
                    {t("login")}
                  </button>
                </>
              ) : (
                <>
                  {t("noAccount")}{" "}
                  <button
                    type="button"
                    onClick={() => switchView("signup")}
                    className="cursor-pointer font-medium text-[var(--phase-0-accent)] hover:underline"
                  >
                    {t("signUp")}
                  </button>
                </>
              )}
            </p>
          </>
        )}

        <button
          type="button"
          onClick={onClose}
          aria-label={t("closeModal")}
          className="absolute right-3 top-3 cursor-pointer rounded-[6px] p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
