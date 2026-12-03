"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { Eye, EyeOff, KeyRound, Lock, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { ActionButton } from "@/components/ui/action-button";
import { notify } from "@/components/ui/toast";

export function ChangePasswordPanel({
  email,
  onClose,
}: {
  email: string;
  onClose: () => void;
}) {
  const isId = useLocale() === "id";
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const d = dialogRef.current;
    if (d && !d.open) d.showModal();
    const handleClose = () => onClose();
    d?.addEventListener("close", handleClose);
    return () => d?.removeEventListener("close", handleClose);
  }, [onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (newPassword.length < 8) {
      setError(isId ? "Kata sandi minimal 8 karakter." : "Password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(isId ? "Konfirmasi kata sandi tidak cocok." : "Passwords do not match.");
      return;
    }

    setBusy(true);
    try {
      const supabase = createClient();
      const { error: err } = await supabase.auth.updateUser({ password: newPassword });
      if (err) throw err;
      notify.updated(isId ? "Kata sandi diperbarui" : "Password updated", {
        description: email,
      });
      dialogRef.current?.close();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isId
            ? "Gagal memperbarui kata sandi."
            : "Failed to update password."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="change-pw-title"
      className="m-auto w-[min(420px,calc(100vw-2rem))] rounded-[14px] border border-[var(--node-border)] bg-[var(--node-surface)] p-0 text-foreground shadow-2xl backdrop:bg-background/70"
    >
      <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-[9px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)]">
            <KeyRound className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
          <div>
            <h2 id="change-pw-title" className="text-base font-bold">
              {isId ? "Ubah Kata Sandi" : "Change Password"}
            </h2>
            <p className="truncate font-mono text-[11px] text-muted-foreground">{email}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label={isId ? "Tutup" : "Close"}
          className="cursor-pointer rounded-[8px] p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3.5 px-5 py-4">
        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted-foreground">
            {isId ? "Kata sandi baru (min. 8 karakter)" : "New password (min. 8 chars)"}
          </span>
          <span className="relative block">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <input
              type={showPass ? "text" : "password"}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              minLength={8}
              required
              autoFocus
              autoComplete="new-password"
              className="w-full rounded-[8px] border border-border bg-background py-2 pl-9 pr-9 text-sm text-foreground outline-none focus:border-[var(--phase-0-accent)] focus:ring-1 focus:ring-[var(--phase-0-accent)]"
            />
            <button
              type="button"
              onClick={() => setShowPass((v) => !v)}
              aria-label={showPass ? (isId ? "Sembunyikan sandi" : "Hide password") : isId ? "Lihat sandi" : "Show password"}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer rounded p-1 text-muted-foreground hover:text-foreground"
            >
              {showPass ? <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Eye className="h-3.5 w-3.5" aria-hidden="true" />}
            </button>
          </span>
        </label>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted-foreground">
            {isId ? "Ulangi kata sandi baru" : "Confirm new password"}
          </span>
          <input
            type={showPass ? "text" : "password"}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            minLength={8}
            required
            autoComplete="new-password"
            className="w-full rounded-[8px] border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-[var(--phase-0-accent)] focus:ring-1 focus:ring-[var(--phase-0-accent)]"
          />
        </label>

        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="flex-1 cursor-pointer rounded-[8px] border border-border px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
          >
            {isId ? "Batal" : "Cancel"}
          </button>
          <ActionButton
            type="submit"
            loading={busy}
            loadingLabel={isId ? "Menyimpan…" : "Saving…"}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-[8px] bg-[var(--phase-0-accent)] px-4 py-2 text-xs font-semibold text-[var(--phase-on-accent)] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {isId ? "Simpan Kata Sandi" : "Save Password"}
          </ActionButton>
        </div>
      </form>
    </dialog>
  );
}
