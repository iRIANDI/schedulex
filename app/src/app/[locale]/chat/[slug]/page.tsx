import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getSkillBySlug, getAllSlugs } from "@/lib/skills";
import { ChatContainer } from "@/components/chat/chat-container";
import { ChatErrorBoundary } from "@/components/chat/chat-error-boundary";
import { routing } from "@/i18n/routing";
import { buildLocalizedRouteMetadata } from "@/lib/seo-route-meta";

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
  return buildLocalizedRouteMetadata({
    locale,
    subPath: `/chat/${slug}`,
    titleId: `Tutor AI: ${skill.title}`,
    titleEn: `AI Tutor: ${skill.title}`,
    descriptionId: skill.description.slice(0, 160),
    descriptionEn: skill.description.slice(0, 160),
  });
}

export default async function ChatPage({
  params,
}: {
  params: Promise<{ slug: string; locale: string }>;
}) {
  const { slug, locale } = await params;
  const skill = getSkillBySlug(slug, locale);
  if (!skill) notFound();

  return (
    <ChatErrorBoundary>
      <ChatContainer skill={skill} />
    </ChatErrorBoundary>
  );
}
