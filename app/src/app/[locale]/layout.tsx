import type { Metadata } from "next";
import { NextIntlClientProvider, hasLocale } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { routing } from "@/i18n/routing";
import { NavLinks } from "@/components/nav-links";
import { BrandLogo } from "@/components/brand-logo";
import { SpotlightGuide } from "@/components/onboarding/spotlight-guide";
import { ToastProvider } from "@/components/ui/toast";
import { ProfileSetupDialog } from "@/components/auth/profile-setup-dialog";
import { AuthCallbackHandler } from "@/components/auth/auth-callback-handler";
import { CnTipBanner } from "@/components/cn-tip-banner";
import { RouteTransitionProvider } from "@/components/route-transition-loader";
import { HtmlLangSync } from "@/components/html-lang-sync";
import { MfaGate } from "@/components/auth/mfa-gate";
import { buildSiteJsonLdGraph, loadSeoGeoSettings } from "@/lib/seo-geo-store";
import { loadBrandSettings } from "@/lib/brand-settings-store";
import { Suspense } from "react";

type Props = {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
};

// Static HTML served from the CDN edge, refreshed in the background every 60s (brand + SEO data).
// Admin saves call revalidatePath for an instant refresh. All per-user data loads client-side.
export const revalidate = 60;

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const [seo, brand] = await Promise.all([loadSeoGeoSettings(), loadBrandSettings()]);
  const isId = locale === "id";
  const effectiveTitle = brand.brandTitle || seo.siteName;
  const description = isId ? seo.metaDescriptionId : seo.metaDescriptionEn;
  const keywords = isId ? seo.keywordsId : seo.keywordsEn;
  const base = seo.canonicalUrl;

  return {
    metadataBase: new URL(base),
    title: {
      default: effectiveTitle,
      template: seo.titleTemplate || `%s | ${effectiveTitle}`,
    },
    description,
    keywords,
    robots: {
      index: seo.robotsIndex,
      follow: seo.robotsFollow,
      googleBot: {
        index: seo.robotsIndex,
        follow: seo.robotsFollow,
        "max-snippet": -1,
        "max-image-preview": "large",
        "max-video-preview": -1,
      },
    },
    openGraph: {
      type: "website",
      locale: isId ? "id_ID" : "en_US",
      alternateLocale: isId ? ["en_US"] : ["id_ID"],
      url: `${base}/${locale}`,
      siteName: seo.siteName,
      title: seo.siteName,
      description,
      ...(seo.ogImageUrl ? { images: [{ url: seo.ogImageUrl, alt: seo.siteName }] } : {}),
    },
    twitter: {
      card: "summary_large_image",
      title: seo.siteName,
      description,
      ...(seo.twitterHandle ? { creator: seo.twitterHandle, site: seo.twitterHandle } : {}),
      ...(seo.ogImageUrl ? { images: [seo.ogImageUrl] } : {}),
    },
    verification: {
      ...(seo.googleVerification ? { google: seo.googleVerification } : {}),
      ...(seo.bingVerification
        ? { other: { "msvalidate.01": seo.bingVerification } }
        : {}),
    },
  };
}

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  setRequestLocale(locale);

  const [seo, brand] = await Promise.all([loadSeoGeoSettings(), loadBrandSettings()]);
  const jsonLd = buildSiteJsonLdGraph(
    { ...seo, siteName: brand.brandTitle || seo.siteName },
    locale
  );

  return (
    <NextIntlClientProvider>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <CnTipBanner />
      <HtmlLangSync locale={locale} />
      <RouteTransitionProvider initialBrand={brand}>
        <header className="sticky top-0 z-50">
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[300] focus:rounded-[8px] focus:bg-[var(--phase-0-accent)] focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-[var(--phase-on-accent)]"
          >
            {locale === "id" ? "Langsung ke konten utama" : "Skip to main content"}
          </a>
          <nav
            aria-label={locale === "id" ? "Navigasi utama" : "Primary navigation"}
            className="flex h-16 items-center justify-between gap-2 border-b border-border bg-background/85 px-3 backdrop-blur-xl sm:px-6"
          >
            <BrandLogo locale={locale} initialBrand={brand} />
            <NavLinks />
          </nav>
        </header>
        <main id="main-content" className="pb-20 md:pb-0">
          {children}
        </main>
        <SpotlightGuide />
        <ProfileSetupDialog />
        <MfaGate />
        <Suspense>
          <AuthCallbackHandler />
        </Suspense>
        <ToastProvider />
      </RouteTransitionProvider>
    </NextIntlClientProvider>
  );
}
