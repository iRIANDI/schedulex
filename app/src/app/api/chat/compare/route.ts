import { getSkillBySlug } from "@/lib/skills";
import {
  getTutorByKey,
  buildTutorPrompt,
  buildSocraticPrompt,
} from "@/lib/tutors";
import { generateTextWithFallback } from "@/lib/ai-provider-router";

export async function POST(req: Request) {
  const body = await req.json();
  const { question, tutorKeys, skillSlug, model, locale = "id" } = body as {
    question: string;
    tutorKeys: string[];
    skillSlug: string;
    model?: string;
    locale?: string;
  };

  if (!question || !tutorKeys?.length || !skillSlug) {
    return new Response("Missing required fields", { status: 400 });
  }

  const skill = getSkillBySlug(skillSlug, locale);
  if (!skill) {
    return new Response("Skill not found", { status: 404 });
  }

  const promises = tutorKeys.map(async (key) => {
    const tutor = getTutorByKey(key);
    if (!tutor) return null;

    const systemParts = [
      buildTutorPrompt(tutor),
      "",
      buildSocraticPrompt(),
      "",
      `You are teaching the skill: "${skill.title}".`,
      "",
      "## Instructions",
      skill.instructions,
      "",
      "Respond in the same language the user uses.",
      "Use Markdown formatting. Keep response concise (under 300 words).",
      "Do NOT include any hidden HTML comment tags (no <!--KP:-->, <!--TAUGHT:-->, etc).",
    ];

    const { result } = await generateTextWithFallback({
      requestedModel: model,
      system: systemParts.join("\n"),
      prompt: question,
    });

    return {
      tutorKey: tutor.key,
      tutorName: tutor.name,
      tutorEmoji: tutor.emoji,
      content: result.text,
    };
  });

  const results = await Promise.all(promises);
  const responses = results.filter(Boolean);

  return Response.json({ responses });
}
