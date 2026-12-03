import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifySuperAdmin } from "@/lib/admin-auth";
import {
  getSanitizedAiSystemConfig,
  saveAiSystemConfig,
  testAiConnectivity,
} from "@/lib/ai-provider-router";
import { AI_PROVIDER_IDS, type AiProviderId } from "@/lib/ai-models-catalog";

const ProviderIdEnum = z.enum([
  "google",
  "llmapi_free",
  "groq",
  "cerebras",
  "openai",
  "anthropic",
  "deepseek",
  "openrouter",
]);

const ProviderSettingSchema = z.object({
  enabled: z.boolean(),
  modelId: z.string().trim().min(1).max(160),
  baseUrl: z.string().trim().max(300).optional(),
  apiKeyOverride: z.string().trim().max(400).optional(),
  clearApiKey: z.boolean().optional(),
  timeoutMs: z.number().int().min(3000).max(120000).optional(),
});

const SaveAiSettingsSchema = z.object({
  primaryProvider: ProviderIdEnum,
  fallbackOrder: z.array(ProviderIdEnum).min(1).max(AI_PROVIDER_IDS.length),
  providers: z.record(ProviderIdEnum, ProviderSettingSchema),
  temperature: z.number().min(0).max(2).default(0.7),
  maxTokens: z.number().int().min(256).max(32768).default(2048),
  deterministicFallbackEnabled: z.boolean().default(true),
});

const TestAiSchema = z.object({
  action: z.enum(["test_provider", "test_chain"]),
  providerId: ProviderIdEnum.optional(),
});

export async function GET() {
  const auth = await verifySuperAdmin();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const config = await getSanitizedAiSystemConfig(true);
    return NextResponse.json({ ok: true, config });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed loading AI configuration" },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  const auth = await verifySuperAdmin();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const parsed = SaveAiSettingsSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid AI configuration payload", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  try {
    const config = await saveAiSystemConfig(
      parsed.data,
      auth.user.email || "admin"
    );
    return NextResponse.json({ ok: true, config });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed saving AI configuration" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await verifySuperAdmin();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const parsed = TestAiSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid test request" }, { status: 400 });
  }

  try {
    const providerId: AiProviderId | undefined =
      parsed.data.action === "test_provider" ? parsed.data.providerId : undefined;
    const result = await testAiConnectivity({ providerId });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        providerUsed: null,
        modelUsed: null,
        replyPreview: null,
        attempts: [],
        error: err instanceof Error ? err.message : "AI connectivity test failed",
      },
      { status: 500 }
    );
  }
}
