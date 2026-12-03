import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getSkillBySlug, getAllSlugs } from "@/lib/skills";
import { loadSeoGeoSettings } from "@/lib/seo-geo-store";
import { SkillHeader } from "@/components/skill-detail/skill-header";
import { SkillSections } from "@/components/skill-detail/skill-sections";
import { StartLearningButton } from "@/components/skill-detail/start-learning-button";
import { BackToTreeLink } from "@/components/skill-detail/back-to-tree-link";
import { routing } from "@/i18n/routing";

export function generateStaticParams() {
  const slugs = getAllSlugs();
  return slugs.flatMap((slug) =>
    routing.locales.map((locale) => ({ slug, locale }))
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string; locale: string }>;
}): Promise<Metadata> {
  const { slug, locale } = await params;
  const skill = getSkillBySlug(slug, locale);
  if (!skill) return {};
  const seo = await loadSeoGeoSettings();
  const base = seo.canonicalUrl;
  const desc = skill.description.slice(0, 180);

  const ogUrl =
    !seo.ogImageUrl || seo.ogImageUrl === "/api/og"
      ? `/api/og?title=${encodeURIComponent(skill.title)}&subtitle=${encodeURIComponent(desc)}&badge=${encodeURIComponent(`${skill.phase} · Human Skill Tree`)}`
      : seo.ogImageUrl;

  return {
    title: skill.title,
    description: desc,
    alternates: {
      canonical: `${base}/${locale}/skill/${slug}`,
      languages: {
        id: `${base}/id/skill/${slug}`,
        en: `${base}/en/skill/${slug}`,
        "x-default": `${base}/id/skill/${slug}`,
      },
    },
    openGraph: {
      type: "article",
      title: `${skill.title} — ${seo.siteName}`,
      description: desc,
      url: `${base}/${locale}/skill/${slug}`,
      images: [{ url: ogUrl, width: 1200, height: 630, alt: skill.title }],
    },
  };
}

export default async function SkillPage({
  params,
}: {
  params: Promise<{ slug: string; locale: string }>;
}) {
  const { slug, locale } = await params;
  const skill = getSkillBySlug(slug, locale);
  if (!skill) notFound();

  const seo = await loadSeoGeoSettings();
  const base = seo.canonicalUrl;
  const skillJsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "LearningResource",
        name: skill.title,
        description: skill.description.slice(0, 300),
        url: `${base}/${locale}/skill/${slug}`,
        inLanguage: locale,
        educationalLevel: `Phase ${skill.phase}`,
        provider: {
          "@type": "Organization",
          name: seo.siteName,
          url: base,
        },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: seo.siteName,
            item: `${base}/${locale}`,
          },
          {
            "@type": "ListItem",
            position: 2,
            name: locale === "id" ? "Pohon Skill" : "Skill Tree",
            item: `${base}/${locale}/tree`,
          },
          {
            "@type": "ListItem",
            position: 3,
            name: skill.title,
            item: `${base}/${locale}/skill/${slug}`,
          },
        ],
      },
    ],
  };

  return (
    <div className="min-h-[calc(100vh-64px)] bg-background">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(skillJsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <div className="mx-auto max-w-3xl space-y-8 px-4 py-8">
        <BackToTreeLink />
        <SkillHeader skill={skill} />
        <StartLearningButton slug={slug} />
        <SkillSections skill={skill} />
      </div>
    </div>
  );
}
