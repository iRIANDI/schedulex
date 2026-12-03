"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { notify } from "@/components/ui/toast";
import { useLocale, useTranslations } from "next-intl";
import {
  AlertTriangle,
  KeyRound,
  Loader2,
  Play,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { ActionButton } from "@/components/ui/action-button";
import { TwoFactorPanel } from "@/components/auth/two-factor-panel";
import { createClient } from "@/lib/supabase/client";
import { animateSurfaceEntrance } from "@/lib/motion";
import type {
  SecurityEnforcementMode,
  SecuritySystemSettings,
  SecurityThreatEvent,
} from "@/lib/ai-security-guard";

interface SelfTestResult {
  ok: boolean;
  passedCount: number;
  totalCount: number;
  enforcementMode: SecurityEnforcementMode;
  results: Array<{
    vector: string;
    passed: boolean;
    action: string;
    matchedRules: string[];
  }>;
}

export function SecurityControlPanel() {
  const t = useTranslations("admin");
  const isId = useLocale() === "id";
  const uid = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [mfaEnabled, setMfaEnabled] = useState<boolean | null>(null);
  const [showTwoFactorModal, setShowTwoFactorModal] = useState(false);

  const refreshMfaStatus = useCallback(async () => {
    try {
      const { data } = await createClient().auth.mfa.listFactors();
      setMfaEnabled(Boolean(data?.totp?.some((f) => f.status === "verified")));
    } catch {
      setMfaEnabled(false);
    }
  }, []);

  useEffect(() => {
    void refreshMfaStatus();
  }, [refreshMfaStatus]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const [enforcementMode, setEnforcementMode] = useState<SecurityEnforcementMode>("block");
  const [promptInjectionShield, setPromptInjectionShield] = useState(true);
  const [indirectRagScanner, setIndirectRagScanner] = useState(true);
  const [xssMalwareFilter, setXssMalwareFilter] = useState(true);
  const [uploadMagicByteGuard, setUploadMagicByteGuard] = useState(true);
  const [ssrfWebhookGuard, setSsrfWebhookGuard] = useState(true);
  const [strictRateLimitEnabled, setStrictRateLimitEnabled] = useState(true);
  const [maxRequestsPerMin, setMaxRequestsPerMin] = useState(30);
  const [maxUploadMb, setMaxUploadMb] = useState(10);
  const [blockedPatternsText, setBlockedPatternsText] = useState("");
  const [blockedIpsText, setBlockedIpsText] = useState("");
  const [allowedWebhookHostsText, setAllowedWebhookHostsText] = useState(
    "script.google.com, script.googleusercontent.com"
  );
  const [storageSource, setStorageSource] = useState<"supabase" | "default">("default");

  const [events, setEvents] = useState<SecurityThreatEvent[]>([]);
  const [eventsCursor, setEventsCursor] = useState<string | null>(null);
  const [eventsHasMore, setEventsHasMore] = useState(false);
  const [totalThreats, setTotalThreats] = useState(0);

  const [selfTest, setSelfTest] = useState<SelfTestResult | null>(null);
  // Success lines become Ledger Toasts; errors stay inline (near the form) and are also announced as toasts
  const setNotice = useCallback((msg: string) => {
    if (msg) notify.updated(msg, { id: "security-notice" });
  }, []);
  const [errorMsg, setErrorMsgState] = useState("");
  const setErrorMsg = useCallback((msg: string) => {
    setErrorMsgState(msg);
    if (msg) notify.error(msg, { id: "security-error" });
  }, []);

  const hydrateSettings = useCallback((s: SecuritySystemSettings) => {
    setEnforcementMode(s.enforcementMode);
    setPromptInjectionShield(s.promptInjectionShield);
    setIndirectRagScanner(s.indirectRagScanner);
    setXssMalwareFilter(s.xssMalwareFilter);
    setUploadMagicByteGuard(s.uploadMagicByteGuard);
    setSsrfWebhookGuard(s.ssrfWebhookGuard);
    setStrictRateLimitEnabled(s.strictRateLimitEnabled);
    setMaxRequestsPerMin(s.maxRequestsPerMin);
    setMaxUploadMb(s.maxUploadMb);
    setBlockedPatternsText(s.blockedPatterns.join(", "));
    setBlockedIpsText(s.blockedIps.join(", "));
    setAllowedWebhookHostsText(s.allowedWebhookHosts.join(", "));
    setStorageSource(s.storageSource);
  }, []);

  const loadPanel = useCallback(
    async (cursor?: string | null, append = false) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setErrorMsg("");
      try {
        const qs = new URLSearchParams({ limit: "20" });
        if (cursor) qs.set("cursor", cursor);
        const res = await fetch(`/api/admin/security?${qs.toString()}`);
        const json = (await res.json()) as {
          ok?: boolean;
          settings?: SecuritySystemSettings;
          events?: {
            items: SecurityThreatEvent[];
            hasMore: boolean;
            nextCursor: string | null;
            totalCount: number;
          };
          error?: string;
        };
        if (!res.ok || !json.settings || !json.events) {
          setErrorMsg(json.error || `HTTP ${res.status}`);
          return;
        }
        if (!append) hydrateSettings(json.settings);
        setEvents((prev) => (append ? [...prev, ...json.events!.items] : json.events!.items));
        setEventsCursor(json.events.nextCursor);
        setEventsHasMore(json.events.hasMore);
        setTotalThreats(json.events.totalCount);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Failed loading security panel");
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [hydrateSettings, setErrorMsg]
  );

  useEffect(() => {
    void loadPanel();
  }, [loadPanel]);

  useEffect(() => {
    if (!loading) animateSurfaceEntrance(rootRef.current);
  }, [loading]);

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (saving) return;
    setSaving(true);
    setErrorMsg("");
    setNotice("");
    try {
      const splitCsv = (v: string) =>
        v
          .split(/[,\n]+/)
          .map((s) => s.trim())
          .filter(Boolean);

      const res = await fetch("/api/admin/security", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enforcementMode,
          promptInjectionShield,
          indirectRagScanner,
          xssMalwareFilter,
          uploadMagicByteGuard,
          ssrfWebhookGuard,
          strictRateLimitEnabled,
          maxRequestsPerMin: Number(maxRequestsPerMin) || 30,
          maxUploadMb: Number(maxUploadMb) || 10,
          blockedPatterns: splitCsv(blockedPatternsText),
          blockedIps: splitCsv(blockedIpsText),
          allowedWebhookHosts: splitCsv(allowedWebhookHostsText),
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        settings?: SecuritySystemSettings;
        error?: string;
      };
      if (!res.ok || !json.settings) {
        setErrorMsg(json.error || `Save HTTP ${res.status}`);
        return;
      }
      hydrateSettings(json.settings);
      setNotice(t("secSavedSuccess"));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed saving security settings");
    } finally {
      setSaving(false);
    }
  };

  const handleSelfTest = async () => {
    if (testing) return;
    setTesting(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/admin/security", { method: "POST" });
      const json = (await res.json()) as SelfTestResult & { error?: string };
      if (!res.ok) {
        setErrorMsg(json.error || `Self-test HTTP ${res.status}`);
        return;
      }
      setSelfTest(json);
    } finally {
      setTesting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-10 text-xs text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        <span>{t("secLoading")}</span>
      </div>
    );
  }

  const activeShields = [
    promptInjectionShield,
    indirectRagScanner,
    xssMalwareFilter,
    uploadMagicByteGuard,
    ssrfWebhookGuard,
    strictRateLimitEnabled,
  ].filter(Boolean).length;

  return (
    <div ref={rootRef} className="space-y-5">
      <div role="status" aria-live="polite" className="space-y-2">
        {errorMsg && (
          <div className="flex items-center gap-2 rounded-[9px] border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-xs text-destructive">
            <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            {errorMsg}
          </div>
        )}
      </div>

      {/* Header Banner */}
      <section className="rounded-[12px] border border-[var(--phase-2-border)] bg-[var(--node-surface)] p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] text-[var(--phase-2-accent)]">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-foreground">{t("secTitle")}</h2>
              <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-muted-foreground">
                {t("secDesc")}
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                <span className="rounded-[6px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] px-2 py-0.5 font-semibold text-[var(--phase-2-accent)]">
                  {activeShields}/6 Shields Active · Mode: {enforcementMode.toUpperCase()}
                </span>
                <span className="rounded-[6px] border border-border bg-secondary px-2 py-0.5 text-foreground tabular-nums">
                  Logged Events: {totalThreats}
                </span>
                <span className="rounded-[6px] border border-border bg-secondary px-2 py-0.5 text-muted-foreground">
                  {storageSource === "supabase" ? "Supabase ULID RLS" : "Active Defaults"}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <ActionButton
              type="button"
              loading={testing}
              onClick={handleSelfTest}
              icon={<Play className="h-3.5 w-3.5" aria-hidden="true" />}
              className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--phase-3-border)] bg-[var(--phase-3-tint)] px-3.5 py-2 text-xs font-semibold text-[var(--phase-3-accent)] transition-opacity hover:opacity-90"
            >
              {t("secRunSelfTestBtn")}
            </ActionButton>
            <ActionButton
              type="button"
              loading={saving}
              onClick={() => handleSave()}
              icon={<Save className="h-3.5 w-3.5" aria-hidden="true" />}
              className="inline-flex items-center gap-1.5 rounded-[8px] bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
            >
              {t("secSaveBtn")}
            </ActionButton>
            <ActionButton
              type="button"
              loading={loading}
              onClick={() => loadPanel()}
              icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
              aria-label={t("refresh")}
              className="inline-flex items-center rounded-[8px] border border-border bg-secondary px-2.5 py-2 text-xs text-foreground hover:bg-accent"
            >
              <span className="sr-only">{t("refresh")}</span>
            </ActionButton>
          </div>
        </div>

        {/* Live 5-Vector Attack Simulation Result */}
        {selfTest && (
          <div className="mt-4 rounded-[10px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] p-3.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-[var(--phase-2-accent)]">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                {t("secSelfTestSummary", {
                  passed: selfTest.passedCount,
                  total: selfTest.totalCount,
                })}
              </span>
              <span className="font-mono text-[11px]">Mode: {selfTest.enforcementMode.toUpperCase()}</span>
            </div>
            <ul className="mt-2.5 space-y-1.5">
              {selfTest.results.map((r) => (
                <li
                  key={r.vector}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[7px] border border-border/70 bg-background/90 px-2.5 py-1.5 text-[11px]"
                >
                  <span className="font-medium text-foreground">{r.vector}</span>
                  <span className="flex items-center gap-2 font-mono">
                    <span className="text-[10px] text-muted-foreground">{r.matchedRules.join(", ")}</span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                        r.passed
                          ? "bg-[var(--phase-2-tint)] text-[var(--phase-2-accent)]"
                          : "bg-destructive/15 text-destructive"
                      }`}
                    >
                      {r.passed ? r.action : "MISSED"}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Policy Form */}
      <form onSubmit={handleSave} className="space-y-5">
        {/* Two-Step Verification (2FA TOTP) Control Card */}
        <section className="rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] text-[var(--phase-2-accent)]">
                <KeyRound className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-foreground">
                    {isId ? "Verifikasi 2 Langkah (2FA TOTP Authenticator)" : "Two-Step Verification (2FA TOTP)"}
                  </h3>
                  {mfaEnabled !== null && (
                    <span
                      className={`rounded-[5px] border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                        mfaEnabled
                          ? "border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] text-[var(--phase-2-accent)]"
                          : "border-border bg-secondary text-muted-foreground"
                      }`}
                    >
                      {mfaEnabled
                        ? isId ? "Aktif (AAL2 Terkunci)" : "Active (AAL2 Locked)"
                        : isId ? "Opsional · Belum Aktif" : "Optional · Off"}
                    </span>
                  )}
                </div>
                <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-foreground">
                  {isId
                    ? "Setiap akun (User maupun Admin) dapat mengaktifkan kode 6 digit Authenticator dari Menu Akun. Bila akun Admin mengaktifkan 2FA, seluruh API Backend Admin otomatis mewajibkan sesi AAL2 terverifikasi."
                    : "Any user or admin can turn on 6-digit TOTP verification in Account Settings. When an admin enables 2FA, all Admin API routes enforce an AAL2 verified session."}
                </p>
              </div>
            </div>

            <ActionButton
              type="button"
              onClick={() => setShowTwoFactorModal(true)}
              icon={<KeyRound className="h-3.5 w-3.5" aria-hidden="true" />}
              className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] px-3.5 py-2 text-xs font-semibold text-[var(--phase-2-accent)] transition-opacity hover:opacity-90"
            >
              {isId
                ? mfaEnabled ? "Kelola 2FA Akun Ini" : "Aktifkan 2FA Akun Ini"
                : mfaEnabled ? "Manage 2FA" : "Enable 2FA"}
            </ActionButton>
          </div>
        </section>

        <section className="rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-foreground">{t("secShieldMatrixTitle")}</h3>
              <p className="text-xs text-muted-foreground">{t("secShieldMatrixDesc")}</p>
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor={`${uid}-mode`} className="text-xs font-semibold text-foreground">
                {t("secEnforcementLabel")}:
              </label>
              <select
                id={`${uid}-mode`}
                name="enforcementMode"
                value={enforcementMode}
                onChange={(e) => setEnforcementMode(e.target.value as SecurityEnforcementMode)}
                className="rounded-[8px] border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
              >
                <option value="block">BLOCK (Strict Zero-Trust)</option>
                <option value="sanitize">SANITIZE (Auto-Strip &amp; Continue)</option>
                <option value="monitor">MONITOR (Audit Log Only)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {[
              {
                id: "prompt-inj",
                title: t("secShieldPromptTitle"),
                desc: t("secShieldPromptDesc"),
                checked: promptInjectionShield,
                set: setPromptInjectionShield,
              },
              {
                id: "indirect-rag",
                title: t("secShieldRagTitle"),
                desc: t("secShieldRagDesc"),
                checked: indirectRagScanner,
                set: setIndirectRagScanner,
              },
              {
                id: "xss-malware",
                title: t("secShieldXssTitle"),
                desc: t("secShieldXssDesc"),
                checked: xssMalwareFilter,
                set: setXssMalwareFilter,
              },
              {
                id: "upload-guard",
                title: t("secShieldUploadTitle"),
                desc: t("secShieldUploadDesc"),
                checked: uploadMagicByteGuard,
                set: setUploadMagicByteGuard,
              },
              {
                id: "ssrf-guard",
                title: t("secShieldSsrfTitle"),
                desc: t("secShieldSsrfDesc"),
                checked: ssrfWebhookGuard,
                set: setSsrfWebhookGuard,
              },
              {
                id: "rate-limit",
                title: t("secShieldRateTitle"),
                desc: t("secShieldRateDesc"),
                checked: strictRateLimitEnabled,
                set: setStrictRateLimitEnabled,
              },
            ].map((item) => (
              <label
                key={item.id}
                htmlFor={`${uid}-${item.id}`}
                className={`flex cursor-pointer items-start justify-between gap-3 rounded-[10px] border p-3.5 transition-colors ${
                  item.checked
                    ? "border-[var(--phase-2-border)] bg-[var(--phase-2-tint)]/55"
                    : "border-border bg-background"
                }`}
              >
                <div className="space-y-1">
                  <div className="text-xs font-bold text-foreground">{item.title}</div>
                  <p className="text-[11px] leading-relaxed text-muted-foreground">{item.desc}</p>
                </div>
                <input
                  id={`${uid}-${item.id}`}
                  type="checkbox"
                  checked={item.checked}
                  onChange={(e) => item.set(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--phase-2-accent)]"
                />
              </label>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 border-t border-border pt-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label htmlFor={`${uid}-rpm`} className="mb-1 block text-xs font-semibold text-foreground">
                {t("secRateLimitLabel")}
              </label>
              <input
                id={`${uid}-rpm`}
                type="number"
                min={5}
                max={1000}
                value={maxRequestsPerMin}
                onChange={(e) => setMaxRequestsPerMin(Number(e.target.value) || 30)}
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-xs tabular-nums text-foreground"
              />
            </div>
            <div>
              <label htmlFor={`${uid}-uploadmb`} className="mb-1 block text-xs font-semibold text-foreground">
                {t("secMaxUploadLabel")}
              </label>
              <input
                id={`${uid}-uploadmb`}
                type="number"
                min={1}
                max={50}
                value={maxUploadMb}
                onChange={(e) => setMaxUploadMb(Number(e.target.value) || 10)}
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-xs tabular-nums text-foreground"
              />
            </div>
            <div>
              <label htmlFor={`${uid}-patterns`} className="mb-1 block text-xs font-semibold text-foreground">
                {t("secBlockedPatternsLabel")}
              </label>
              <input
                id={`${uid}-patterns`}
                type="text"
                value={blockedPatternsText}
                onChange={(e) => setBlockedPatternsText(e.target.value)}
                placeholder="exfil, jailbreak, custom-term"
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-xs text-foreground"
              />
            </div>
            <div>
              <label htmlFor={`${uid}-ips`} className="mb-1 block text-xs font-semibold text-foreground">
                {t("secBlockedIpsLabel")}
              </label>
              <input
                id={`${uid}-ips`}
                type="text"
                value={blockedIpsText}
                onChange={(e) => setBlockedIpsText(e.target.value)}
                placeholder="198.51.100.42"
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-xs text-foreground"
              />
            </div>
          </div>

          <div>
            <label htmlFor={`${uid}-webhooks`} className="mb-1 block text-xs font-semibold text-foreground">
              {t("secAllowedWebhookLabel")}
            </label>
            <input
              id={`${uid}-webhooks`}
              type="text"
              value={allowedWebhookHostsText}
              onChange={(e) => setAllowedWebhookHostsText(e.target.value)}
              className="w-full rounded-[8px] border border-border bg-background px-3 py-2 font-mono text-xs text-foreground"
            />
          </div>
        </section>
      </form>

      {/* O(1) Keyset-Paginated Threat Audit Log */}
      <section className="overflow-hidden rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-4">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-[var(--phase-3-accent)]" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-semibold text-foreground">{t("secAuditLogTitle")}</h3>
              <p className="text-xs text-muted-foreground">{t("secAuditLogDesc")}</p>
            </div>
          </div>
          <span className="rounded-[6px] border border-border bg-secondary px-2.5 py-1 font-mono text-[11px] tabular-nums text-foreground">
            {events.length} / {totalThreats} ULID
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border bg-secondary/40 text-muted-foreground">
                <th className="px-4 py-2.5 font-semibold">Severity</th>
                <th className="px-4 py-2.5 font-semibold">Category</th>
                <th className="px-4 py-2.5 font-semibold">Route</th>
                <th className="px-4 py-2.5 font-semibold">Rules / Snippet</th>
                <th className="px-4 py-2.5 font-semibold">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {events.map((ev) => (
                <tr key={ev.id} className="hover:bg-accent/30">
                  <td className="px-4 py-2.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                        ev.severity === "critical" || ev.severity === "high"
                          ? "bg-destructive/15 text-destructive"
                          : "bg-[var(--phase-3-tint)] text-[var(--phase-3-accent)]"
                      }`}
                    >
                      <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
                      {ev.severity}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-foreground">
                    {ev.category} ({ev.actionTaken})
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-muted-foreground">{ev.route}</td>
                  <td className="max-w-xs px-4 py-2.5">
                    <div className="font-mono text-[10px] text-[var(--phase-0-accent)]">
                      {ev.matchedRules.join(", ")}
                    </div>
                    <p className="mt-0.5 line-clamp-1 text-[11px] text-muted-foreground">{ev.snippet}</p>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[10px] tabular-nums text-muted-foreground">
                    {ev.createdAt.slice(0, 19).replace("T", " ")}
                  </td>
                </tr>
              ))}
              {events.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-muted-foreground">
                    {t("secNoThreatsYet")}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {eventsHasMore && eventsCursor && (
          <div className="border-t border-border p-3 text-center">
            <ActionButton
              loading={loadingMore}
              onClick={() => loadPanel(eventsCursor, true)}
              className="inline-flex items-center gap-1.5 rounded-[7px] border border-border bg-secondary px-4 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
            >
              {t("loadMoreCursor")}
            </ActionButton>
          </div>
        )}
      </section>
      {showTwoFactorModal && (
        <TwoFactorPanel
          onClose={() => {
            setShowTwoFactorModal(false);
            void refreshMfaStatus();
          }}
        />
      )}
    </div>
  );
}
