"use client";

/**
 * Two-step verification (TOTP authenticator app) settings.
 * Enable: enroll -> scan QR / type key -> confirm 6-digit code (challengeAndVerify).
 * Disable: always re-confirm with a current code first, then unenroll.
 * Uses Supabase Auth MFA; secrets never touch our own database.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocale } from "next-intl";
import { Copy, KeyRound, Loader2, ShieldCheck, ShieldOff, Smartphone, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { ActionButton } from "@/components/ui/action-button";
import { notify } from "@/components/ui/toast";

type Factor = { id: string; friendly_name?: string; factor_type: string; status: string; created_at: string };

type Mode =
  | { kind: "idle" }
  | { kind: "enrolling"; factorId: string; qr: string; secret: string }
  | { kind: "disabling"; factorId: string };

function toQrSrc(qr: string): string {
  if (qr.startsWith("data:")) return qr;
  return `data:image/svg+xml;utf8,${encodeURIComponent(qr)}`;
}

function friendlyMfaError(raw: string, isId: boolean): string {
  const m = raw.toLowerCase();
  if (m.includes("invalid") && (m.includes("code") || m.includes("totp")))
    return isId ? "Kode salah atau sudah kedaluwarsa. Coba kode terbaru di aplikasi Anda." : "Wrong or expired code. Try the latest code in your app.";
  if (m.includes("not enabled") || m.includes("disabled"))
    return isId
      ? "Fitur MFA TOTP belum aktif di proyek Supabase (Authentication → Multi-Factor)."
      : "TOTP MFA is not enabled in the Supabase project (Authentication → Multi-Factor).";
  if (m.includes("aal2") || m.includes("assurance"))
    return isId ? "Verifikasi kode Anda dulu sebelum mengubah pengaturan ini." : "Verify your code first before changing this setting.";
  if (m.includes("rate") || m.includes("too many"))
    return isId ? "Terlalu banyak percobaan. Tunggu sebentar." : "Too many attempts. Please wait a moment.";
  return raw;
}

export function TwoFactorPanel({ onClose, issuer }: { onClose: () => void; issuer?: string }) {
  const isId = useLocale() === "id";
  const supabaseRef = useRef(createClient());
  const dialogRef = useRef<HTMLDialogElement>(null);
  const onCloseRef = useRef(onClose);
  const [factors, setFactors] = useState<Factor[] | null>(null);
  const [mode, setMode] = useState<Mode>({ kind: "idle" });
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const refresh = useCallback(async () => {
    const { data, error: err } = await supabaseRef.current.auth.mfa.listFactors();
    if (err) {
      setError(friendlyMfaError(err.message, isId));
      setFactors([]);
      return;
    }
    setFactors((data?.totp ?? []) as Factor[]);
  }, [isId]);

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (!d.open) d.showModal();
    const onCloseEvt = () => onCloseRef.current();
    d.addEventListener("close", onCloseEvt);
    void refresh();
    return () => {
      d.removeEventListener("close", onCloseEvt);
      if (d.open) d.close();
    };
  }, [refresh]);

  const startEnroll = async () => {
    setError("");
    setCode("");
    const sb = supabaseRef.current;
    // Remove abandoned, never-verified factors so the new one can be created cleanly
    const { data: list } = await sb.auth.mfa.listFactors();
    for (const f of (list?.all ?? []) as Factor[]) {
      if (f.factor_type === "totp" && f.status === "unverified") {
        await sb.auth.mfa.unenroll({ factorId: f.id });
      }
    }
    const { data, error: err } = await sb.auth.mfa.enroll({
      factorType: "totp",
      friendlyName: `Authenticator ${new Date().toISOString().slice(0, 16).replace("T", " ")}`,
      issuer: issuer || "Human Skill Tree",
    });
    if (err || !data) {
      setError(friendlyMfaError(err?.message || "Enroll failed", isId));
      return;
    }
    setMode({ kind: "enrolling", factorId: data.id, qr: toQrSrc(data.totp.qr_code), secret: data.totp.secret });
  };

  const cancelEnroll = async () => {
    if (mode.kind === "enrolling") {
      await supabaseRef.current.auth.mfa.unenroll({ factorId: mode.factorId });
    }
    setMode({ kind: "idle" });
    setCode("");
    setError("");
  };

  const confirmCode = async () => {
    if (mode.kind === "idle") return;
    if (!/^\d{6}$/.test(code)) {
      setError(isId ? "Masukkan 6 digit angka dari aplikasi authenticator." : "Enter the 6-digit code from your authenticator app.");
      return;
    }
    setBusy(true);
    setError("");
    const sb = supabaseRef.current;
    try {
      const { error: vErr } = await sb.auth.mfa.challengeAndVerify({ factorId: mode.factorId, code });
      if (vErr) throw vErr;

      if (mode.kind === "enrolling") {
        notify.created(isId ? "Verifikasi 2 langkah aktif" : "Two-step verification on", {
          description: isId
            ? "Mulai sekarang, login meminta kode dari aplikasi authenticator Anda."
            : "From now on, sign-in asks for a code from your authenticator app.",
        });
      } else {
        const { error: uErr } = await sb.auth.mfa.unenroll({ factorId: mode.factorId });
        if (uErr) throw uErr;
        await sb.auth.refreshSession();
        notify.deleted(isId ? "Verifikasi 2 langkah dimatikan" : "Two-step verification off", {
          description: isId ? "Login kembali hanya memakai email dan kata sandi." : "Sign-in uses email and password only again.",
        });
      }
      setMode({ kind: "idle" });
      setCode("");
      await refresh();
    } catch (err) {
      setError(friendlyMfaError(err instanceof Error ? err.message : String(err), isId));
    } finally {
      setBusy(false);
    }
  };

  const active = factors?.find((f) => f.status === "verified");

  if (typeof document === "undefined") return null;

  return createPortal(
    <dialog
      ref={dialogRef}
      aria-labelledby="twofa-title"
      onCancel={(e) => {
        if (mode.kind === "enrolling") {
          e.preventDefault();
          void cancelEnroll();
        }
      }}
      className="m-auto w-[min(440px,calc(100vw-2rem))] rounded-[14px] border border-[var(--node-border)] bg-[var(--node-surface)] p-0 text-foreground shadow-2xl backdrop:bg-background/70"
    >
      <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-[9px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] text-[var(--phase-2-accent)]">
            <ShieldCheck className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
          <div>
            <h2 id="twofa-title" className="text-base font-bold">
              {isId ? "Verifikasi 2 Langkah" : "Two-step verification"}
            </h2>
            <p className="text-xs text-muted-foreground">
              {isId ? "Kode 6 digit dari aplikasi authenticator di HP Anda." : "A 6-digit code from an authenticator app on your phone."}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => (mode.kind === "enrolling" ? void cancelEnroll().then(() => dialogRef.current?.close()) : dialogRef.current?.close())}
          aria-label={isId ? "Tutup" : "Close"}
          className="cursor-pointer rounded-[8px] p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="space-y-4 px-5 py-4 text-sm">
        {factors === null ? (
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            {isId ? "Memeriksa status keamanan…" : "Checking security status…"}
          </p>
        ) : mode.kind === "idle" ? (
          <>
            <div
              className={`flex items-center gap-3 rounded-[10px] border px-3.5 py-3 ${
                active
                  ? "border-[var(--phase-2-border)] bg-[var(--phase-2-tint)]"
                  : "border-border bg-secondary/40"
              }`}
            >
              {active ? (
                <ShieldCheck className="h-5 w-5 shrink-0 text-[var(--phase-2-accent)]" aria-hidden="true" />
              ) : (
                <ShieldOff className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              )}
              <div className="min-w-0">
                <p className="text-sm font-semibold">
                  {active ? (isId ? "Aktif" : "On") : isId ? "Belum aktif" : "Off"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {active
                    ? isId
                      ? `Terhubung sejak ${new Date(active.created_at).toLocaleDateString("id-ID")}.`
                      : `Linked since ${new Date(active.created_at).toLocaleDateString("en-US")}.`
                    : isId
                      ? "Tambahkan lapisan kedua: walau kata sandi bocor, akun tetap aman."
                      : "Add a second layer: your account stays safe even if your password leaks."}
                </p>
              </div>
            </div>

            {active ? (
              <ActionButton
                onClick={() => {
                  setError("");
                  setCode("");
                  setMode({ kind: "disabling", factorId: active.id });
                }}
                icon={<ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />}
                className="inline-flex w-full items-center justify-center gap-2 rounded-[8px] border border-destructive/35 bg-destructive/10 px-4 py-2 text-xs font-semibold text-destructive transition-colors hover:bg-destructive/20"
              >
                {isId ? "Matikan verifikasi 2 langkah" : "Turn off two-step verification"}
              </ActionButton>
            ) : (
              <ActionButton
                onClick={startEnroll}
                icon={<Smartphone className="h-3.5 w-3.5" aria-hidden="true" />}
                loadingLabel={isId ? "Menyiapkan…" : "Preparing…"}
                className="inline-flex w-full items-center justify-center gap-2 rounded-[8px] bg-[var(--phase-0-accent)] px-4 py-2 text-xs font-semibold text-[var(--phase-on-accent)] transition-opacity hover:opacity-90"
              >
                {isId ? "Aktifkan verifikasi 2 langkah" : "Turn on two-step verification"}
              </ActionButton>
            )}
          </>
        ) : (
          <>
            {mode.kind === "enrolling" && (
              <ol className="space-y-3 text-xs leading-relaxed text-muted-foreground">
                <li>
                  <span className="font-semibold text-foreground">1. </span>
                  {isId
                    ? "Buka Google Authenticator, Microsoft Authenticator, Authy, atau 1Password, lalu pindai kode QR ini."
                    : "Open Google Authenticator, Microsoft Authenticator, Authy or 1Password and scan this QR code."}
                  <span className="mt-2 flex justify-center rounded-[10px] border border-border bg-white p-3">
                    {/* eslint-disable-next-line @next/next/no-img-element -- SVG data URL from Supabase Auth */}
                    <img src={mode.qr} alt={isId ? "Kode QR authenticator" : "Authenticator QR code"} width={176} height={176} />
                  </span>
                </li>
                <li>
                  <span className="font-semibold text-foreground">{isId ? "Tidak bisa memindai? " : "Can't scan? "}</span>
                  {isId ? "Ketik kunci ini secara manual:" : "Type this key manually:"}
                  <span className="mt-1.5 flex items-center gap-2 rounded-[8px] border border-border bg-background px-2.5 py-1.5">
                    <code className="min-w-0 flex-1 break-all font-mono text-[11px] text-foreground">{mode.secret}</code>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(mode.secret);
                        notify.info(isId ? "Kunci disalin" : "Key copied");
                      }}
                      aria-label={isId ? "Salin kunci" : "Copy key"}
                      className="cursor-pointer rounded-[6px] p-1 text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </span>
                </li>
                <li>
                  <span className="font-semibold text-foreground">2. </span>
                  {isId ? "Masukkan kode 6 digit yang muncul di aplikasi:" : "Enter the 6-digit code shown in the app:"}
                </li>
              </ol>
            )}
            {mode.kind === "disabling" && (
              <p className="text-xs leading-relaxed text-muted-foreground">
                {isId
                  ? "Untuk keamanan, konfirmasi dengan kode 6 digit terbaru dari aplikasi authenticator Anda."
                  : "For your safety, confirm with the latest 6-digit code from your authenticator app."}
              </p>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void confirmCode();
              }}
              className="space-y-3"
            >
              <label className="block">
                <span className="sr-only">{isId ? "Kode verifikasi" : "Verification code"}</span>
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
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void cancelEnroll()}
                  className="flex-1 cursor-pointer rounded-[8px] border border-border px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                >
                  {isId ? "Batal" : "Cancel"}
                </button>
                <ActionButton
                  type="submit"
                  loading={busy}
                  disabled={code.length !== 6}
                  className={`inline-flex flex-1 items-center justify-center gap-2 rounded-[8px] px-4 py-2 text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-50 ${
                    mode.kind === "disabling"
                      ? "bg-destructive text-[var(--phase-on-accent)]"
                      : "bg-[var(--phase-0-accent)] text-[var(--phase-on-accent)]"
                  }`}
                >
                  {mode.kind === "disabling" ? (isId ? "Konfirmasi & matikan" : "Confirm & turn off") : isId ? "Verifikasi & aktifkan" : "Verify & turn on"}
                </ActionButton>
              </div>
            </form>
          </>
        )}

        {mode.kind === "idle" && error && (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}
      </div>
    </dialog>,
    document.body
  );
}
