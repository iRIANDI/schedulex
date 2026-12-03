import type { Metadata } from "next";
import { NextIntlClientProvider, hasLocale } from "next-intl";
import { notFound } from "next/navigation";
import Link from "next/link";
import { routing } from "@/i18n/routing";
import { NavLinks } from "@/components/nav-links";
import { SpotlightGuide } from "@/components/onboarding/spotlight-guide";
import { ToastProvider } from "@/components/ui/toast";
import { ProfileSetupDialog } from "@/components/auth/profile-setup-dialog";
import { AuthCallbackHandler } from "@/components/auth/auth-callback-handler";
import { CnTipBanner } from "@/components/cn-tip-banner";
import { buildSiteJsonLdGraph, loadSeoGeoSettings } from "@/lib/seo-geo-store";
import { Suspense } from "react";
import { Network } from "lucide-react";

type Props = {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const seo = await loadSeoGeoSettings();
  const isId = locale === "id";
  const description = isId ? seo.metaDescriptionId : seo.metaDescriptionEn;
  const keywords = isId ? seo.keywordsId : seo.keywordsEn;
  const base = seo.canonicalUrl;

  return {
    metadataBase: new URL(base),
    title: {
      default: seo.siteName,
      template: seo.titleTemplate || `%s | ${seo.siteName}`,
    },
    description,
    keywords,
    alternates: {
      canonical: `${base}/${locale}`,
      languages: {
        id: `${base}/id`,
        en: `${base}/en`,
        "x-default": `${base}/id`,
      },
    },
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

  const seo = await loadSeoGeoSettings();
  const jsonLd = buildSiteJsonLdGraph(seo, locale);

  return (
    <NextIntlClientProvider>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <CnTipBanner />
      <nav className="sticky top-0 z-50 flex h-16 items-center justify-between border-b border-border bg-background/85 px-4 backdrop-blur-xl sm:px-6">
        <Link href={`/${locale}`} className="flex items-center gap-2.5 font-semibold text-foreground">
          <span
            aria-hidden="true"
            className="flex h-7 w-7 items-center justify-center rounded-[7px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)]"
          >
            <Network className="h-4 w-4" strokeWidth={2} />
          </span>
          <span className="wordmark hidden sm:inline">Human Skill Tree</span>
        </Link>
        <NavLinks />
      </nav>
      {children}
      <SpotlightGuide />
      <ProfileSetupDialog />
      <Suspense>
        <AuthCallbackHandler />
      </Suspense>
      <ToastProvider />
    </NextIntlClientProvider>
  );
}
