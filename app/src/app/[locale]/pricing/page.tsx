"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import {
  Check,
  CreditCard,
  Landmark,
  QrCode,
  ShieldCheck,
  Sparkles,
  Trophy,
  Brain,
  Users,
  ChevronDown,
  ArrowRight,
  Loader2,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import { useAuth } from "@/components/auth/auth-provider";
import { triggerLoginModal } from "@/components/auth/login-button";
import { SAAS_TIERS, formatIdr } from "@/lib/rbac";
import {
  getCheckoutButtonLabel,
  PaymentMethodSelector,
  QrisCheckoutView,
} from "@/components/pricing-modal";
import { ActionButton } from "@/components/ui/action-button";
import { animateSurfaceEntrance, shouldReduceMotion, useStaggerEntrance } from "@/lib/motion";
import { notify } from "@/components/ui/toast";
import { useTranslations } from "next-intl";
import type { PaymentMethodPreference } from "@/lib/payment-sync";

export default function PricingPage() {
  const locale = useLocale();
  const isId = locale === "id";
  const tt = useTranslations("toast");
  const { user, planInfo, refreshPlan } = useAuth();
  const pageRef = useRef<HTMLDivElement>(null);
  const plansSectionRef = useRef<HTMLElement>(null);
  const checkoutSectionRef = useRef<HTMLElement>(null);

  const [cycle, setCycle] = useState<"monthly" | "annual">("annual");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodPreference>("all");
  const [merchantName, setMerchantName] = useState("Neriah Pro");
  const [prices, setPrices] = useState({
    basicMonthlyIdr: 49000,
    basicAnnualIdr: 470000,
    proMonthlyIdr: 129000,
    proAnnualIdr: 1190000,
  });
  const [busyTier, setBusyTier] = useState<"basic" | "pro" | null>(null);
  const [activeOrder, setActiveOrder] = useState<Parameters<typeof QrisCheckoutView>[0]["order"] | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useStaggerEntrance(pageRef, "[data-reveal]", [], { staggerMs: 55, duration: 480, y: 14 });

  useEffect(() => {
    fetch("/api/payments/plans")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.prices) setPrices(j.prices);
        if (j?.merchantDisplayName) setMerchantName(j.merchantDisplayName);
      })
      .catch(() => {});
  }, []);

  // Smoothly animate & scroll down to Neriah Pro Checkout Panel positioned BELOW the plan cards
  const activeOrderCode = activeOrder?.orderCode ?? null;
  useEffect(() => {
    if (!activeOrderCode) return;
    const raf = window.requestAnimationFrame(() => {
      const target = checkoutSectionRef.current;
      if (!target) return;
      animateSurfaceEntrance(target);
      target.scrollIntoView({
        behavior: shouldReduceMotion() ? "auto" : "smooth",
        block: "start",
      });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [activeOrderCode]);

  const handleCheckout = async (tier: "basic" | "pro", forceNew = false) => {
    if (!user) {
      triggerLoginModal();
      return;
    }
    // 0ms smooth re-scroll if the buyer clicks the already-selected pending plan card
    if (
      !forceNew &&
      activeOrder &&
      activeOrder.connected &&
      activeOrder.status === "pending" &&
      activeOrder.planTier === tier &&
      activeOrder.billingCycle === cycle &&
      (activeOrder.paymentMethod ?? "all") === paymentMethod
    ) {
      checkoutSectionRef.current?.scrollIntoView({
        behavior: shouldReduceMotion() ? "auto" : "smooth",
        block: "start",
      });
      return;
    }
    setBusyTier(tier);
    setErrMsg(null);
    try {
      const res = await fetch("/api/payments/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planTier: tier,
          billingCycle: cycle,
          paymentMethod,
          locale: isId ? "id" : "en",
          forceNew,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        const msg = json.error || tt("saveFailed");
        setErrMsg(msg);
        notify.error(msg, { onRetry: () => handleCheckout(tier, forceNew) });
        return;
      }
      setActiveOrder(json);
      if (json.connected) {
        notify.created(tt("checkoutReady"), {
          id: `pay-${json.orderCode}`,
          description: tt("checkoutReadyDesc", { code: json.orderCode, merchant: json.merchantDisplayName }),
        });
      } else {
        notify.error(
          isId ? "Koneksi QRIS Neriah Pro gagal" : "Neriah Pro QRIS gateway error",
          {
            id: `pay-err-${json.orderCode}`,
            description: json.warning || undefined,
          }
        );
      }
    } catch {
      setErrMsg(tt("networkError"));
      notify.error(tt("networkError"), { onRetry: () => handleCheckout(tier, forceNew) });
    } finally {
      setBusyTier(null);
    }
  };

  const scrollBackToPlans = () => {
    setActiveOrder(null);
    plansSectionRef.current?.scrollIntoView({
      behavior: shouldReduceMotion() ? "auto" : "smooth",
      block: "start",
    });
  };

  const offerJsonLd = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Human Skill Tree · ScheduleX",
    applicationCategory: "EducationalApplication",
    operatingSystem: "Web, PWA, iOS, Android",
    offers: [
      { "@type": "Offer", name: "Explorer (Free)", price: "0", priceCurrency: "IDR" },
      { "@type": "Offer", name: "Scholar Monthly", price: String(prices.basicMonthlyIdr), priceCurrency: "IDR" },
      { "@type": "Offer", name: "Mastery Pro Monthly", price: String(prices.proMonthlyIdr), priceCurrency: "IDR" },
    ],
  };

  const faqs = isId
    ? [
        {
          q: "Siapa saja yang paling cocok menggunakan paket ini?",
          a: "Dirancang khusus untuk 3 segmen era AI: (1) Anak-anak usia 5–12 tahun bersama orang tua (jadwal sekolah, Sabat, musik, olahraga, soal kurikulum TK–SD), (2) Remaja SMP–SMA yang mengejar prestasi olimpiade & kebiasaan fokus, serta (3) Mahasiswa & profesional muda (19–35 tahun) yang ingin menguasai AI, finansial, dan disiplin kerja.",
        },
        {
          q: "Kenapa nama merchant di QRIS bertuliskan Neriah Pro?",
          a: `Transaksi pembayaran QRIS diproses secara resmi melalui gerbang produksi Midtrans milik ${merchantName}, sedangkan pencatatan paket dan aktivasi akun Anda langsung sinkron real-time di sistem ini.`,
        },
        {
          q: "Apakah saya tetap bisa pakai secara gratis tanpa kartu kredit?",
          a: "Ya! Paket Explorer 100% gratis selamanya untuk 1 profil, jadwal dinamis offline PWA, Pohon Skill 37 disiplin, serta Bank Soal Level 1–2 di mode Arena Kompetisi maupun Latihan Mandiri.",
        },
        {
          q: "Bagaimana jika saya ingin naik level Bank Soal ke Level 3–10?",
          a: "Level 1–2 selalu gratis. Level 3–5 terbuka otomatis di paket Scholar, dan seluruh Level 1–10 (hingga tingkat Universitas, Karier & Mastery Era AI) terbuka penuh di paket Mastery Pro.",
        },
      ]
    : [
        {
          q: "Who are these SaaS plans built for?",
          a: "Built specifically for Kids (5–12) with parents, Teens (13–18) mastering school & olympiads, and Young Adults (19–35) upgrading AI-era skills, schedules, and deep work habits.",
        },
        {
          q: "Why does the QRIS merchant show Neriah Pro?",
          a: `QRIS settlement runs through ${merchantName}'s official Midtrans Production merchant account while your subscription and order ledger sync automatically here.`,
        },
        {
          q: "Can I stay on the Free tier forever?",
          a: "Yes. Explorer is free forever with 1 learner profile, full offline PWA schedule, 37-discipline Skill Tree, and Levels 1–2 of the Question Bank & League Arena.",
        },
      ];

  const comparisonRows = [
    {
      label: isId ? "Profil Pembelajar" : "Learner Profiles",
      free: "1",
      basic: "3",
      pro: isId ? "Tanpa Batas" : "Unlimited",
    },
    {
      label: isId ? "Bank Soal Pohon Skill (TK → Kerja)" : "Skill Tree Question Bank",
      free: "Level 1–2",
      basic: "Level 1–5",
      pro: isId ? "Semua Level 1–10" : "All Levels 1–10",
    },
    {
      label: isId ? "Mode Arena Countdown & Liga Mingguan" : "Countdown Arena & Weekly Leagues",
      free: isId ? "Perunggu – Perak" : "Bronze – Silver",
      basic: isId ? "Hingga Berlian" : "Up to Diamond",
      pro: "Master & Grandmaster",
    },
    {
      label: isId ? "Pesan AI Mentor & Auto-CRUD Jadwal" : "AI Mentor & Schedule CRUD",
      free: isId ? "15 / hari" : "15 / day",
      basic: isId ? "120 / hari" : "120 / day",
      pro: isId ? "Tanpa Batas" : "Unlimited",
    },
    {
      label: isId ? "AI Generator Soal On-Demand" : "On-Demand AI Quiz Generator",
      free: isId ? "2 set / hari" : "2 sets / day",
      basic: isId ? "15 set / hari" : "15 sets / day",
      pro: isId ? "Prioritas Unlimited" : "Unlimited Priority",
    },
    {
      label: isId ? "Ekspor PDF Desainer & Google Sheets 2-Arah" : "Designer PDF & 2-Way Google Sheets",
      free: "JSON / CSV",
      basic: isId ? "Penuh" : "Full",
      pro: isId ? "Penuh + Prioritas Sync" : "Full + Priority Sync",
    },
  ];

  return (
    <div ref={pageRef} className="mx-auto max-w-6xl space-y-12 px-4 py-8 sm:px-6 sm:py-12">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(offerJsonLd) }}
      />

      {/* Hero Section */}
      <section data-reveal className="mx-auto max-w-3xl text-center">
        <h1 className="text-3xl font-extrabold tracking-[-0.03em] text-foreground sm:text-5xl">
          {isId
            ? "Sistem Upgrade Skill & Jadwal Era AI untuk Anak, Remaja & Dewasa Muda"
            : "The AI-Era Skill & Schedule OS for Kids, Teens & Young Adults"}
        </h1>
        <p className="mt-4 text-sm leading-relaxed text-muted-foreground sm:text-base">
          {isId
            ? `Mulai gratis hari ini. Naik kelas kapan pun dengan Bank Soal adaptif kurikulum TK hingga Kerja, Liga Kompetisi mingguan, dan AI Mentor multi-model. Mendukung Kartu Kredit/Debit (Visa, Mastercard, JCB), QRIS, E-Wallet & Virtual Account via ${merchantName}.`
            : `Start free today. Unlock curriculum-aligned Question Banks (Pre-K to Career), weekly Competitive Leagues, and multi-model AI Mentoring — pay via Credit/Debit Card (Visa, Mastercard, JCB), QRIS, E-Wallet & Bank Virtual Account via ${merchantName}.`}
        </p>

        {/* Audience Proof Strip */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--phase-1-border)] bg-[var(--phase-1-tint)] px-3 py-1 font-semibold text-[var(--phase-1-accent)]">
            <Users className="h-3.5 w-3.5" />
            {isId ? "Anak 5–12 thn & Orang Tua" : "Kids 5–12 & Parents"}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] px-3 py-1 font-semibold text-[var(--phase-0-accent)]">
            <Trophy className="h-3.5 w-3.5" />
            {isId ? "Remaja SMP–SMA · Liga & Fokus" : "Teens · Leagues & Focus"}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] px-3 py-1 font-semibold text-[var(--phase-2-accent)]">
            <Brain className="h-3.5 w-3.5" />
            {isId ? "Mahasiswa & Dewasa Muda · AI Mastery" : "Young Adults · AI Mastery"}
          </span>
        </div>

        {/* Billing Switch */}
        <div className="mt-7 inline-flex rounded-[11px] border border-border bg-secondary/60 p-1">
          <button
            type="button"
            onClick={() => setCycle("monthly")}
            className={`cursor-pointer rounded-[8px] px-4 py-2 text-xs font-semibold transition-colors ${
              cycle === "monthly"
                ? "bg-[var(--node-surface)] text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {isId ? "Bayar Bulanan" : "Monthly"}
          </button>
          <button
            type="button"
            onClick={() => setCycle("annual")}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] px-4 py-2 text-xs font-semibold transition-colors ${
              cycle === "annual"
                ? "bg-[var(--node-surface)] text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {isId ? "Bayar Tahunan" : "Annual"}
            <span className="rounded-full bg-[var(--phase-2-tint)] px-2 py-0.5 text-[10px] font-bold text-[var(--phase-2-accent)]">
              {isId ? "Hemat hingga 23%" : "Save up to 23%"}
            </span>
          </button>
        </div>

        {/* Multi-Method Payment Selector (Card, QRIS, Bank VA) */}
        <div className="mx-auto mt-6 max-w-3xl">
          <PaymentMethodSelector
            value={paymentMethod}
            onChange={setPaymentMethod}
            isId={isId}
          />
        </div>
      </section>

      {errMsg && (
        <div className="mx-auto max-w-2xl rounded-[10px] border border-destructive/40 bg-destructive/10 px-4 py-3 text-center text-xs text-destructive">
          {errMsg}
        </div>
      )}

      {/* Good-Better-Best Pricing Cards */}
      <section
        ref={plansSectionRef}
        data-reveal
        data-pricing-cards
        className="scroll-mt-24 grid grid-cols-1 gap-5 md:grid-cols-3"
      >
        {SAAS_TIERS.map((tier) => {
          const isCurrent = (planInfo?.plan || "free") === tier.id;
          const isSelectedCheckout =
            activeOrder?.planTier === tier.id && activeOrder.status === "pending";
          const monthlyEq =
            tier.id === "free"
              ? 0
              : tier.id === "basic"
                ? cycle === "annual"
                  ? Math.round(prices.basicAnnualIdr / 12)
                  : prices.basicMonthlyIdr
                : cycle === "annual"
                  ? Math.round(prices.proAnnualIdr / 12)
                  : prices.proMonthlyIdr;
          const annualTotal = tier.id === "basic" ? prices.basicAnnualIdr : prices.proAnnualIdr;

          return (
            <div
              key={tier.id}
              className={`flex flex-col justify-between rounded-[14px] border p-6 transition-transform duration-200 ease-out hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0 ${
                isSelectedCheckout
                  ? "border-2 border-[var(--phase-2-accent)] bg-[var(--phase-2-tint)]/25 shadow-lg"
                  : tier.popular
                    ? "border-2 border-[var(--phase-0-accent)] bg-[var(--node-surface)] shadow-lg"
                    : "border-[var(--node-border)] bg-[var(--node-surface)]"
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-bold text-foreground">
                    {isId ? tier.nameId : tier.nameEn}
                  </h2>
                  {isSelectedCheckout ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--phase-2-accent)] px-2.5 py-0.5 text-[10px] font-semibold text-[var(--phase-on-accent)]">
                      {isId ? "Dipilih" : "Selected"}
                    </span>
                  ) : tier.popular ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--phase-0-accent)] px-2.5 py-0.5 text-[10px] font-semibold text-[var(--phase-on-accent)]">
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                      {isId ? "Rekomendasi" : "Best value"}
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 text-xs font-semibold text-[var(--phase-1-accent)]">
                  {isId ? tier.audienceId : tier.audienceEn}
                </p>

                <div className="mt-4 flex items-baseline gap-1">
                  <span className="font-mono text-3xl font-extrabold text-foreground tabular-nums">
                    {formatIdr(monthlyEq)}
                  </span>
                  <span className="text-xs text-muted-foreground">/{isId ? "bulan" : "month"}</span>
                </div>
                {tier.id !== "free" && cycle === "annual" && (
                  <p className="mt-1 text-xs text-[var(--phase-2-accent)]">
                    {isId ? `Total ${formatIdr(annualTotal)} / tahun` : `Billed ${formatIdr(annualTotal)} / year`}
                  </p>
                )}

                <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                  {isId ? tier.taglineId : tier.taglineEn}
                </p>

                <ul className="mt-5 space-y-2.5 text-xs text-foreground">
                  {(isId ? tier.featuresId : tier.featuresEn).map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-[var(--phase-2-accent)]" aria-hidden="true" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-6">
                {tier.id === "free" ? (
                  <Link
                    href="/schedule"
                    className="flex w-full items-center justify-center gap-1.5 rounded-[10px] border border-border bg-secondary px-4 py-2.5 text-xs font-bold text-foreground transition-colors hover:bg-accent"
                  >
                    {isId ? "Mulai Gratis Sekarang" : "Start Free Now"}
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                ) : (
                  <ActionButton
                    loading={busyTier === tier.id}
                    disabled={isCurrent}
                    onClick={() => handleCheckout(tier.id as "basic" | "pro")}
                    icon={
                      busyTier === tier.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : paymentMethod === "credit_card" ? (
                        <CreditCard className="h-4 w-4" />
                      ) : paymentMethod === "bank_transfer" ? (
                        <Landmark className="h-4 w-4" />
                      ) : (
                        <QrCode className="h-4 w-4" />
                      )
                    }
                    className={`flex w-full items-center justify-center gap-2 rounded-[10px] px-4 py-2.5 text-xs font-bold transition-opacity hover:opacity-90 disabled:opacity-50 ${
                      tier.popular
                        ? "bg-[var(--phase-0-accent)] text-[var(--phase-on-accent)]"
                        : "bg-primary text-primary-foreground"
                    }`}
                  >
                    {isCurrent
                      ? isId
                        ? "Paket Aktif Anda"
                        : "Current Active Plan"
                      : isSelectedCheckout
                        ? isId
                          ? "Lihat Pembayaran di Bawah"
                          : "View Checkout Below"
                        : getCheckoutButtonLabel({ paymentMethod, merchantName, isId })}
                  </ActionButton>
                )}
              </div>
            </div>
          );
        })}
      </section>

      {/* Active Neriah Pro Checkout Box — positioned BELOW the pricing cards with smooth scroll */}
      {activeOrder && (
        <section
          ref={checkoutSectionRef}
          id="neriahpro-checkout-panel"
          data-checkout-panel
          className="mx-auto max-w-2xl scroll-mt-24 rounded-[14px] border border-[var(--phase-2-border)] bg-[var(--node-surface)] p-5 shadow-lg"
        >
          <QrisCheckoutView
            key={activeOrder.orderCode}
            order={activeOrder}
            isId={isId}
            onPaid={() => void refreshPlan()}
            onBack={scrollBackToPlans}
            onRetry={() => void handleCheckout(activeOrder.planTier, true)}
          />
        </section>
      )}

      {/* Transparent Comparison Table */}
      <section data-reveal className="rounded-[14px] border border-[var(--node-border)] bg-[var(--node-surface)] p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-foreground">
            {isId ? "Perbandingan Lengkap Fitur & Batasan Paket" : "Full Plan & Entitlement Comparison"}
          </h2>
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <ShieldCheck className="h-4 w-4 text-[var(--phase-2-accent)]" />
            {isId ? `Transaksi Aman Midtrans · Merchant ${merchantName}` : `Secured by Midtrans · ${merchantName}`}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-xs">
            <thead className="border-b border-border text-muted-foreground">
              <tr>
                <th className="py-3 pr-4 font-semibold">{isId ? "Fitur / Batasan" : "Feature / Limit"}</th>
                <th className="py-3 px-3 font-semibold">Explorer (Gratis)</th>
                <th className="py-3 px-3 font-semibold text-[var(--phase-1-accent)]">Scholar</th>
                <th className="py-3 pl-3 font-semibold text-[var(--phase-0-accent)]">Mastery Pro</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {comparisonRows.map((row) => (
                <tr key={row.label} className="hover:bg-accent/30">
                  <td className="py-3 pr-4 font-medium text-foreground">{row.label}</td>
                  <td className="py-3 px-3 text-muted-foreground">{row.free}</td>
                  <td className="py-3 px-3 font-medium text-foreground">{row.basic}</td>
                  <td className="py-3 pl-3 font-bold text-[var(--phase-0-accent)]">{row.pro}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* FAQ Section */}
      <section data-reveal className="mx-auto max-w-3xl space-y-3">
        <h2 className="text-center text-lg font-bold text-foreground">
          {isId ? "Pertanyaan yang Sering Diajukan" : "Frequently Asked Questions"}
        </h2>
        <div className="space-y-2">
          {faqs.map((item, i) => {
            const open = openFaq === i;
            return (
              <div
                key={item.q}
                className="rounded-[11px] border border-[var(--node-border)] bg-[var(--node-surface)]"
              >
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpenFaq(open ? null : i)}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3.5 text-left text-sm font-semibold text-foreground"
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 ${
                      open ? "rotate-180" : ""
                    }`}
                  />
                </button>
                {open && (
                  <p className="border-t border-border px-4 py-3 text-xs leading-relaxed text-muted-foreground">
                    {item.a}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
