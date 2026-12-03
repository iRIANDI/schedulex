import { NextRequest, NextResponse } from "next/server";
import { stepCountIs, tool } from "ai";
import { z } from "zod";
import type {
  ActivitySyllabusProgress,
  AiAssistantTelemetry,
  AiClientMutation,
  AiFallbackAttemptTelemetry,
  LearnerProfile,
  ScheduleBlock,
  ScheduleCategory,
} from "@/types/schedule";
import { assembleMentorPromptContext, retrieveRagCatalogHits } from "@/lib/ai-mentor-engine";
import { buildActivityBlueprint } from "@/lib/activity-syllabus";
import { calculateAgeYears } from "@/lib/age-progression";
import {
  AllAiProvidersFailedError,
  generateTextWithFallback,
  loadAiSystemConfig,
} from "@/lib/ai-provider-router";
import {
  checkRequestRateAndIp,
  extractClientIp,
  inspectTextSecurity,
  loadSecuritySettings,
  recordSecurityThreatAsync,
} from "@/lib/ai-security-guard";
import {
  computeWeeklySabbathWindow,
  evaluateBlockAgainstSabbath,
  hhmmToMinutes,
  minutesToHHMM,
} from "@/lib/sunset-sabbath";
import { createClient } from "@/lib/supabase/server";
import { generateUlid, isValidUlid } from "@/lib/ulid";

const DAY_NAMES = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];

const RequestSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string(),
      })
    )
    .min(1),
  profile: z.any(),
  blocks: z.array(z.any()).default([]),
  activeBlockId: z.string().nullable().optional(),
  modePreset: z.string().default("normal"),
  syllabusMap: z.record(z.string(), z.any()).default({}),
  locale: z.string().default("id"),
});

function parseDayFromText(text: string): number | null {
  const low = text.toLowerCase();
  const pairs: Array<[string[], number]> = [
    [["senin", "monday"], 0],
    [["selasa", "tuesday"], 1],
    [["rabu", "wednesday"], 2],
    [["kamis", "thursday"], 3],
    [["jumat", "jum'at", "friday"], 4],
    [["sabtu", "saturday"], 5],
    [["minggu", "ahad", "sunday"], 6],
  ];
  for (const [words, idx] of pairs) {
    if (words.some((w) => low.includes(w))) return idx;
  }
  return null;
}

function findMentionedBlock(text: string, blocks: ScheduleBlock[]): ScheduleBlock | null {
  const low = text.toLowerCase();
  const activeBlocks = blocks.filter((b) => !b.deletedAt);
  // 1. Exact full title match first
  const exact = activeBlocks.find((b) => low.includes(b.objectTitle.toLowerCase()));
  if (exact) return exact;
  // 2. Match meaningful words (length >= 3) with word boundaries
  let best: { block: ScheduleBlock; score: number } | null = null;
  for (const b of activeBlocks) {
    const tokens = b.objectTitle
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3);
    const hits = tokens.filter((w) => new RegExp(`\\b${w}\\b`, "i").test(low)).length;
    if (hits > 0 && (!best || hits > best.score)) {
      best = { block: b, score: hits };
    }
  }
  return best?.block ?? null;
}

export async function POST(request: NextRequest) {
  try {
    const raw = await request.json();
    const parsed = RequestSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid assistant payload", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const { messages, modePreset, locale } = parsed.data;
    const isId = locale === "id";
    const dayLabels = isId
      ? DAY_NAMES
      : ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
    const profile = parsed.data.profile as LearnerProfile;
    const blocks = (parsed.data.blocks as ScheduleBlock[]) || [];
    const syllabusMap = (parsed.data.syllabusMap as Record<string, ActivitySyllabusProgress>) || {};
    const activeBlock = parsed.data.activeBlockId
      ? blocks.find((b) => b.id === parsed.data.activeBlockId) ?? null
      : null;

    const latestUserMsg =
      [...messages].reverse().find((m) => m.role === "user")?.content?.trim() || "";

    // ── Malware & AI-Malware Shield (Prompt Injection + XSS + Rate/IP Guard) ──
    const clientIp = extractClientIp(request);
    const secSettings = await loadSecuritySettings();
    const netVerdict = checkRequestRateAndIp(clientIp, "/api/schedule/assistant", secSettings);
    if (!netVerdict.allowed) {
      recordSecurityThreatAsync({
        severity: netVerdict.severity === "none" ? "medium" : netVerdict.severity,
        category: netVerdict.category || "rate_limit",
        actionTaken: "blocked",
        route: "/api/schedule/assistant",
        ip: clientIp,
        snippet: netVerdict.reason,
        matchedRules: netVerdict.matchedRules,
      });
      return NextResponse.json(
        { error: netVerdict.reason },
        { status: netVerdict.category === "ip_blocked" ? 403 : 429 }
      );
    }

    const secVerdict = inspectTextSecurity(latestUserMsg, secSettings, "chat");
    if (secVerdict.action !== "allow") {
      recordSecurityThreatAsync({
        severity: secVerdict.severity === "none" ? "medium" : secVerdict.severity,
        category: secVerdict.category || "prompt_injection",
        actionTaken: secVerdict.action,
        route: "/api/schedule/assistant",
        ip: clientIp,
        snippet: latestUserMsg,
        matchedRules: secVerdict.matchedRules,
      });
      if (!secVerdict.allowed) {
        return NextResponse.json(
          {
            error: secVerdict.reason,
            shield: "security-ai-malware-guard",
            matchedRules: secVerdict.matchedRules,
          },
          { status: 403 }
        );
      }
    }

    const age = calculateAgeYears(profile.birthDate);
    const sabbathWin = computeWeeklySabbathWindow(new Date(), profile);

    // Optional Supabase session for server-side CRUD persistence
    let authUserId: string | null = null;
    let supabase: Awaited<ReturnType<typeof createClient>> | null = null;
    if (
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    ) {
      try {
        supabase = await createClient();
        const { data } = await supabase.auth.getUser();
        authUserId = data.user?.id ?? null;
      } catch {
        supabase = null;
      }
    }

    const { systemPrompt, telemetry: baseTelemetry } = assembleMentorPromptContext({
      userMessage: latestUserMsg,
      profile,
      blocks,
      activeBlock,
      syllabusMap,
    });

    const clientMutations: AiClientMutation[] = [];
    const toolsExecuted: Array<{ name: string; summary: string }> = [];

    // ── Shared Native Tool Executors (used by BOTH Vercel AI SDK v6 & Offline Fallback Agent) ──
    const execCreateBlock = async (input: {
      objectTitle: string;
      dayOfWeek: number;
      startTime: string;
      endTime?: string;
      durationMin?: number;
      category?: ScheduleCategory;
      skillSlug?: string | null;
      notes?: string;
    }) => {
      const startMin = hhmmToMinutes(input.startTime);
      const endMin = input.endTime
        ? hhmmToMinutes(input.endTime)
        : Math.min(1439, startMin + (input.durationMin ?? 30));
      const safeEnd = endMin > startMin ? endMin : Math.min(1439, startMin + 30);

      const ragMatch = retrieveRagCatalogHits(input.objectTitle, age, input.skillSlug, 1)[0];
      const newBlock: ScheduleBlock = {
        id: generateUlid(),
        profileId: profile.id,
        catalogObjectId: ragMatch?.id ?? null,
        skillSlug: input.skillSlug ?? ragMatch?.parentSkillSlug ?? null,
        objectTitle: input.objectTitle.trim(),
        category: input.category ?? ragMatch?.category ?? "learning_meta",
        recurrenceType: "weekly",
        dayOfWeek: Math.max(0, Math.min(6, input.dayOfWeek)),
        startMin,
        endMin: safeEnd,
        modePreset,
        isLocked: false,
        sabbathPolicy: input.dayOfWeek === profile.sabbathEndDow ? "worship_allowed" : "protect",
        notes: input.notes ?? ragMatch?.summary ?? "",
        completedDates: [],
        version: 1,
        updatedAt: new Date().toISOString(),
      };

      const conflict = evaluateBlockAgainstSabbath(newBlock, sabbathWin, profile);

      if (supabase && authUserId && isValidUlid(profile.id)) {
        await supabase.from("schedule_blocks").upsert({
          id: newBlock.id,
          user_id: authUserId,
          profile_id: profile.id,
          catalog_object_id: newBlock.catalogObjectId,
          skill_slug: newBlock.skillSlug,
          object_title: newBlock.objectTitle,
          category: newBlock.category,
          recurrence_type: newBlock.recurrenceType,
          day_of_week: newBlock.dayOfWeek,
          start_min: newBlock.startMin,
          end_min: newBlock.endMin,
          mode_preset: newBlock.modePreset,
          is_locked: newBlock.isLocked,
          sabbath_policy: newBlock.sabbathPolicy,
          notes: newBlock.notes,
          completed_dates: [],
          version: 1,
          updated_at: newBlock.updatedAt,
        });
      }

      clientMutations.push({
        type: "upsert_block",
        payload: newBlock as unknown as Record<string, unknown>,
      });
      const summary = `Menambahkan "${newBlock.objectTitle}" (${DAY_NAMES[newBlock.dayOfWeek]} ${minutesToHHMM(newBlock.startMin)}–${minutesToHHMM(newBlock.endMin)})${conflict ? " ⚠️ catatan Sabat" : ""}`;
      toolsExecuted.push({ name: "create_schedule_block", summary });
      return { ok: true, block: newBlock, sabbathWarning: conflict?.reason ?? null };
    };

    const execUpdateBlock = async (input: {
      blockIdOrTitle: string;
      dayOfWeek?: number;
      startTime?: string;
      endTime?: string;
      objectTitle?: string;
      notes?: string;
    }) => {
      const lowTarget = input.blockIdOrTitle.toLowerCase();
      const target =
        blocks.find((b) => !b.deletedAt && b.id === input.blockIdOrTitle) ??
        blocks.find((b) => !b.deletedAt && b.objectTitle.toLowerCase().includes(lowTarget)) ??
        activeBlock;

      if (!target) {
        return { ok: false, error: `Blok "${input.blockIdOrTitle}" tidak ditemukan.` };
      }

      const nextStart = input.startTime ? hhmmToMinutes(input.startTime) : target.startMin;
      const oldDur = Math.max(15, target.endMin - target.startMin);
      const nextEnd = input.endTime
        ? hhmmToMinutes(input.endTime)
        : input.startTime
        ? Math.min(1439, nextStart + oldDur)
        : target.endMin;

      const updated: ScheduleBlock = {
        ...target,
        dayOfWeek:
          input.dayOfWeek !== undefined
            ? Math.max(0, Math.min(6, input.dayOfWeek))
            : target.dayOfWeek,
        startMin: nextStart,
        endMin: nextEnd > nextStart ? nextEnd : Math.min(1439, nextStart + 30),
        objectTitle: input.objectTitle?.trim() || target.objectTitle,
        notes: input.notes !== undefined ? input.notes : target.notes,
        version: target.version + 1,
        updatedAt: new Date().toISOString(),
      };

      if (supabase && authUserId && isValidUlid(updated.id)) {
        await supabase
          .from("schedule_blocks")
          .update({
            day_of_week: updated.dayOfWeek,
            start_min: updated.startMin,
            end_min: updated.endMin,
            object_title: updated.objectTitle,
            notes: updated.notes,
            version: updated.version,
            updated_at: updated.updatedAt,
          })
          .eq("id", updated.id)
          .eq("user_id", authUserId);
      }

      clientMutations.push({
        type: "upsert_block",
        payload: updated as unknown as Record<string, unknown>,
      });
      toolsExecuted.push({
        name: "update_schedule_block",
        summary: `Memperbarui "${updated.objectTitle}" → ${DAY_NAMES[updated.dayOfWeek]} ${minutesToHHMM(updated.startMin)}–${minutesToHHMM(updated.endMin)}`,
      });
      return { ok: true, block: updated };
    };

    const execDeleteBlock = async (input: { blockIdOrTitle: string }) => {
      const lowTarget = input.blockIdOrTitle.toLowerCase();
      const target =
        blocks.find((b) => !b.deletedAt && b.id === input.blockIdOrTitle) ??
        blocks.find((b) => !b.deletedAt && b.objectTitle.toLowerCase().includes(lowTarget)) ??
        activeBlock;

      if (!target) {
        return { ok: false, error: `Blok "${input.blockIdOrTitle}" tidak ditemukan.` };
      }

      const deletedAt = new Date().toISOString();
      if (supabase && authUserId && isValidUlid(target.id)) {
        await supabase
          .from("schedule_blocks")
          .update({ deleted_at: deletedAt, version: target.version + 1, updated_at: deletedAt })
          .eq("id", target.id)
          .eq("user_id", authUserId);
      }

      clientMutations.push({
        type: "delete_block",
        payload: { id: target.id, deletedAt },
      });
      toolsExecuted.push({
        name: "delete_schedule_block",
        summary: `Menghapus "${target.objectTitle}" dari ${DAY_NAMES[target.dayOfWeek]}`,
      });
      return { ok: true, deletedTitle: target.objectTitle };
    };

    const execUpdateProfile = async (input: {
      displayName?: string;
      birthDate?: string;
      cityName?: string;
      longTermGoal?: string;
      targetSleepHours?: number;
      sabbathBufferMin?: number;
    }) => {
      const patch: Record<string, unknown> = {};
      if (input.displayName) patch.displayName = input.displayName.trim();
      if (input.birthDate && /^\d{4}-\d{2}-\d{2}$/.test(input.birthDate)) {
        patch.birthDate = input.birthDate;
      }
      if (input.cityName) patch.cityName = input.cityName.trim();
      if (input.longTermGoal !== undefined) patch.longTermGoal = input.longTermGoal.trim();
      if (input.targetSleepHours !== undefined) patch.targetSleepHours = input.targetSleepHours;
      if (input.sabbathBufferMin !== undefined) patch.sabbathBufferMin = input.sabbathBufferMin;

      clientMutations.push({ type: "update_profile", payload: patch });
      toolsExecuted.push({
        name: "update_learner_profile",
        summary: `Memperbarui profil (${Object.keys(patch).join(", ")})`,
      });
      return { ok: true, updatedFields: patch };
    };

    const execToggleModule = async (input: {
      blockId?: string;
      moduleIndex?: number;
      moduleId?: string;
      checked: boolean;
    }) => {
      const targetBlock =
        (input.blockId ? blocks.find((b) => b.id === input.blockId) : null) ??
        activeBlock ??
        blocks[0];
      if (!targetBlock) return { ok: false, error: "Belum ada blok jadwal aktif." };

      const bp = buildActivityBlueprint(targetBlock, age, profile.longTermGoal);
      const mod =
        (input.moduleId ? bp.modules.find((m) => m.id === input.moduleId) : null) ??
        (input.moduleIndex !== undefined ? bp.modules[Math.max(0, input.moduleIndex - 1)] : null) ??
        bp.modules[0];

      if (!mod) return { ok: false, error: "Modul silabus tidak ditemukan." };

      clientMutations.push({
        type: "toggle_syllabus_module",
        payload: {
          blockId: targetBlock.id,
          skillSlug: targetBlock.skillSlug ?? null,
          moduleId: mod.id,
          checked: input.checked,
        },
      });
      toolsExecuted.push({
        name: "toggle_syllabus_module",
        summary: `${input.checked ? "Mencentang selesai" : "Membatalkan centang"} modul "${mod.title}"`,
      });
      return { ok: true, blockTitle: targetBlock.objectTitle, moduleTitle: mod.title, checked: input.checked };
    };

    // ── Path 1: Multi-Provider Vercel AI SDK v6 Tool Calling with Automatic Fallback Chain ──
    const aiConfig = await loadAiSystemConfig();
    let fallbackAttempts: AiFallbackAttemptTelemetry[] = [];

    try {
      const { result, providerUsed, modelUsed, attempts } = await generateTextWithFallback({
        configOverride: aiConfig,
        system: `${systemPrompt}\n\nLANGUAGE COMPLIANCE: Always answer strictly in the user's active UI locale ("${locale}").`,
        messages: messages.map((m) => ({ role: m.role, content: m.content })),
        stopWhen: stepCountIs(5),
        tools: {
          get_schedule_overview: tool({
            description: "Membaca daftar jadwal mingguan aktif beserta analisis konflik Sabat.",
            inputSchema: z.object({
              dayFilter: z.number().int().min(0).max(6).optional(),
            }),
            execute: async ({ dayFilter }) => {
              const filtered = blocks
                .filter((b) => !b.deletedAt && (dayFilter === undefined || b.dayOfWeek === dayFilter))
                .map((b) => ({
                  id: b.id,
                  day: DAY_NAMES[b.dayOfWeek],
                  time: `${minutesToHHMM(b.startMin)}-${minutesToHHMM(b.endMin)}`,
                  title: b.objectTitle,
                  category: b.category,
                  skillSlug: b.skillSlug,
                }));
              toolsExecuted.push({
                name: "get_schedule_overview",
                summary: `Membaca ${filtered.length} blok jadwal`,
              });
              return { count: filtered.length, items: filtered };
            },
          }),
          create_schedule_block: tool({
            description: "Membuat dan menambahkan blok kegiatan baru ke jadwal mingguan dengan ULID PK.",
            inputSchema: z.object({
              objectTitle: z.string(),
              dayOfWeek: z.number().int().min(0).max(6).describe("0=Senin .. 6=Minggu"),
              startTime: z.string().describe("Format HH:MM, misal 16:00"),
              endTime: z.string().optional(),
              durationMin: z.number().int().min(10).max(240).optional(),
              category: z
                .enum([
                  "math", "music", "sports", "ai_tech", "finance_biz",
                  "communication", "learning_meta", "wellness", "school",
                  "sabbath", "play", "rest",
                ])
                .optional(),
              notes: z.string().optional(),
            }),
            execute: execCreateBlock,
          }),
          update_schedule_block: tool({
            description: "Mengubah hari, jam, judul, atau catatan dari blok jadwal yang sudah ada.",
            inputSchema: z.object({
              blockIdOrTitle: z.string(),
              dayOfWeek: z.number().int().min(0).max(6).optional(),
              startTime: z.string().optional(),
              endTime: z.string().optional(),
              objectTitle: z.string().optional(),
              notes: z.string().optional(),
            }),
            execute: execUpdateBlock,
          }),
          delete_schedule_block: tool({
            description: "Menghapus blok kegiatan dari jadwal mingguan.",
            inputSchema: z.object({
              blockIdOrTitle: z.string(),
            }),
            execute: execDeleteBlock,
          }),
          update_learner_profile: tool({
            description: "Mengedit profil pelajar (nama, tanggal lahir, kota, tujuan jangka panjang, target tidur).",
            inputSchema: z.object({
              displayName: z.string().optional(),
              birthDate: z.string().optional(),
              cityName: z.string().optional(),
              longTermGoal: z.string().optional(),
              targetSleepHours: z.number().optional(),
              sabbathBufferMin: z.number().int().optional(),
            }),
            execute: execUpdateProfile,
          }),
          get_activity_blueprint: tool({
            description: "Mengambil breakdown silabus, modul checklist, durasi target, referensi video, serta tips anti-bosan & motivasi.",
            inputSchema: z.object({
              blockIdOrTitle: z.string().optional(),
            }),
            execute: async ({ blockIdOrTitle }) => {
              const target =
                (blockIdOrTitle
                  ? blocks.find(
                      (b) =>
                        b.id === blockIdOrTitle ||
                        b.objectTitle.toLowerCase().includes(blockIdOrTitle.toLowerCase())
                    )
                  : null) ??
                activeBlock ??
                blocks[0];
              if (!target) return { error: "Belum ada blok jadwal." };
              const bp = buildActivityBlueprint(target, age, profile.longTermGoal, locale);
              toolsExecuted.push({
                name: "get_activity_blueprint",
                summary: `Menyusun silabus & referensi untuk "${target.objectTitle}"`,
              });
              return bp;
            },
          }),
          toggle_syllabus_module: tool({
            description: "Mencentang atau membatalkan centang modul silabus agar progres belajar terukur.",
            inputSchema: z.object({
              blockId: z.string().optional(),
              moduleIndex: z.number().int().min(1).optional(),
              moduleId: z.string().optional(),
              checked: z.boolean(),
            }),
            execute: execToggleModule,
          }),
          search_skill_catalog: tool({
            description: "Mencari objek skill, metodologi, atau modul dari 888+ katalog Human Skill Tree.",
            inputSchema: z.object({
              query: z.string(),
            }),
            execute: async ({ query }) => {
              const hits = retrieveRagCatalogHits(query, age, null, 6);
              toolsExecuted.push({
                name: "search_skill_catalog",
                summary: `Menemukan ${hits.length} objek untuk "${query}"`,
              });
              return hits.map((h) => ({
                id: h.id,
                title: h.title,
                kind: h.objectKind,
                category: h.category,
                durationMin: h.defaultDurationMin,
                summary: h.summary,
              }));
            },
          }),
        },
      });

      const telemetry: AiAssistantTelemetry = {
        engine: "vercel-ai-sdk-v6",
        providerUsed,
        modelUsed,
        fallbackAttempts: attempts,
        ...baseTelemetry,
        toolsExecuted,
      };

      return NextResponse.json({
        reply: result.text,
        mutations: clientMutations,
        telemetry,
      });
    } catch (llmErr) {
      if (llmErr instanceof AllAiProvidersFailedError) {
        fallbackAttempts = llmErr.attempts;
        if (!aiConfig.deterministicFallbackEnabled) {
          return NextResponse.json(
            {
              error: llmErr.message,
              fallbackAttempts: llmErr.attempts,
            },
            { status: 503 }
          );
        }
      }
      console.warn("[Schedule Assistant] Cloud providers exhausted — deterministic fallback active:", llmErr);
    }

    // ── Path 2: Deterministic Offline-Resilient KB+CAG+RAG+KAG Agent with Real CRUD Execution ──
    const low = latestUserMsg.toLowerCase();
    let reply = "";

    // Intent 1: Create schedule block ("tambah jadwal ..." / "add ...")
    if (/\b(tambah|tambahkan|jadwalkan|buat jadwal|add|schedule)\b/.test(low)) {
      const dayIdx = parseDayFromText(low) ?? 3;
      const timeMatch = /(\d{1,2})[:.](\d{2})/.exec(low);
      const startTime = timeMatch
        ? `${timeMatch[1].padStart(2, "0")}:${timeMatch[2]}`
        : "16:00";
      const durMatch = /(\d{2,3})\s*(?:menit|minutes|min|m\b)/.exec(low);
      const durationMin = durMatch ? Number(durMatch[1]) : 30;
      const ragFirst = retrieveRagCatalogHits(latestUserMsg, age, activeBlock?.skillSlug, 1)[0];
      const cleanedTitle =
        latestUserMsg
          .replace(/\b(tolong|coba|tambah|tambahkan|jadwalkan|buat jadwal|add|schedule|please|on|at|for|di|pada|hari|jam|pukul)\b/gi, "")
          .replace(/\b(senin|selasa|rabu|kamis|jumat|sabtu|minggu|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{1,2}[:.]\d{2}|\d{2,3}\s*(?:menit|minutes|min))\b/gi, "")
          .trim() ||
        ragFirst?.title ||
        (isId ? "Latihan Skill Baru" : "New Skill Practice");

      const res = await execCreateBlock({
        objectTitle: cleanedTitle.slice(0, 80),
        dayOfWeek: dayIdx,
        startTime,
        durationMin,
      });

      reply = isId
        ? [
            `Siap! Saya sudah menambahkan kegiatan baru ke jadwal mingguanmu:`,
            `- **Kegiatan:** ${res.block.objectTitle}`,
            `- **Waktu:** ${dayLabels[res.block.dayOfWeek]}, ${minutesToHHMM(res.block.startMin)}–${minutesToHHMM(res.block.endMin)}`,
            `- **Skill Tree terhubung:** \`${res.block.skillSlug ?? "custom"}\` (ULID: \`${res.block.id.slice(0, 10)}…\`)`,
            res.sabbathWarning ? `\n> **Pelindung Sabat:** ${res.sabbathWarning}` : "",
            `\nKlik kartu tersebut kapan saja untuk membuka **Breakdown Silabus, Checklist Modul, dan Referensi Video**.`,
          ]
            .filter(Boolean)
            .join("\n")
        : [
            `Done! I added a new block to your weekly schedule:`,
            `- **Activity:** ${res.block.objectTitle}`,
            `- **Time:** ${dayLabels[res.block.dayOfWeek]}, ${minutesToHHMM(res.block.startMin)}–${minutesToHHMM(res.block.endMin)}`,
            `- **Linked Skill:** \`${res.block.skillSlug ?? "custom"}\` (ULID: \`${res.block.id.slice(0, 10)}…\`)`,
            res.sabbathWarning ? `\n> **Sabbath Guard:** ${res.sabbathWarning}` : "",
            `\nClick the card anytime to open its **Measurable Syllabus, Module Checklist, and Study Videos**.`,
          ]
            .filter(Boolean)
            .join("\n");
    }
    // Intent 2: Delete block
    else if (/\b(hapus|batalkan|delete|remove)\b/.test(low) && (activeBlock || blocks.length > 0)) {
      const matched = findMentionedBlock(latestUserMsg, blocks) ?? activeBlock;
      if (matched) {
        const res = await execDeleteBlock({ blockIdOrTitle: matched.id });
        reply = res.ok
          ? isId
            ? `Kegiatan **${res.deletedTitle}** sudah dihapus dari jadwal mingguan dan diantrekan ke sinkronisasi cloud.`
            : `Removed **${res.deletedTitle}** from your weekly schedule and queued cloud sync.`
          : isId
            ? `Maaf, saya belum menemukan kegiatan yang dimaksud. Sebutkan nama kegiatannya atau klik kartunya dulu ya.`
            : `I could not find that activity. Mention its title or open the card first.`;
      } else {
        reply = isId
          ? "Sebutkan nama blok jadwal yang ingin dihapus (misal: *Hapus jadwal Piano hari Rabu*)."
          : "Tell me which block to remove (e.g., *Delete Piano on Wednesday*).";
      }
    }
    // Intent 3: Update time/day of active or mentioned block
    else if (/\b(geser|pindah|ubah jam|ganti jam|reschedule|move|shift)\b/.test(low)) {
      const target = findMentionedBlock(latestUserMsg, blocks) ?? activeBlock;
      const dayIdx = parseDayFromText(low);
      const timeMatch = /(\d{1,2})[:.](\d{2})/.exec(low);
      if (target && (dayIdx !== null || timeMatch)) {
        const res = await execUpdateBlock({
          blockIdOrTitle: target.id,
          dayOfWeek: dayIdx ?? undefined,
          startTime: timeMatch ? `${timeMatch[1].padStart(2, "0")}:${timeMatch[2]}` : undefined,
        });
        reply = res.ok && res.block
          ? isId
            ? `Jadwal **${res.block.objectTitle}** berhasil dipindahkan ke **${dayLabels[res.block.dayOfWeek]} ${minutesToHHMM(res.block.startMin)}–${minutesToHHMM(res.block.endMin)}**.`
            : `Moved **${res.block.objectTitle}** to **${dayLabels[res.block.dayOfWeek]} ${minutesToHHMM(res.block.startMin)}–${minutesToHHMM(res.block.endMin)}**.`
          : isId
            ? `Gagal mengubah jadwal.`
            : `Could not update that block.`;
      } else {
        reply = isId
          ? "Sebutkan hari atau jam barunya (contoh: *Geser Badminton Jumat ke 14:30*)."
          : "Specify the new day or time (e.g., *Shift Badminton Friday to 14:30*).";
      }
    }
    // Intent 4: Check/uncheck syllabus module
    else if (/\b(centang|selesai modul|check modul|tandai modul|check off|complete module)\b/.test(low)) {
      const idxMatch = /modul[e]?\s*#?(\d+)/i.exec(low) || /(\d+)/.exec(low);
      const modIndex = idxMatch ? Number(idxMatch[1]) : 1;
      const res = await execToggleModule({ moduleIndex: modIndex, checked: true });
      reply = res.ok
        ? isId
          ? `Mantap! Modul **${res.moduleTitle}** pada **${res.blockTitle}** sudah ditandai selesai. Terus pertahankan konsistensimu!`
          : `Great work! Marked module **${res.moduleTitle}** in **${res.blockTitle}** as completed.`
        : isId
          ? `Pilih dulu satu kegiatan di jadwal untuk mencentang modul silabusnya.`
          : `Select an activity block first to check off its syllabus module.`;
    }
    // Intent 5: Anti-boredom / Motivation / Give-up supporter
    else if (/\b(bosan|capek|lelah|malas|menyerah|susah|motivasi|semangat|stuck|bored|tired|motivat|give up)\b/.test(low)) {
      const target = activeBlock ?? blocks.find((b) => !b.deletedAt);
      const bp = target ? buildActivityBlueprint(target, age, profile.longTermGoal, locale) : null;
      reply = isId
        ? [
            `### Mode Supporter & Anti-Bosan untuk ${profile.displayName} (${age} thn)`,
            bp ? `**Fokus kegiatan:** ${bp.title} (${bp.ageBandLabel})` : "",
            "",
            "**3 Trik Cepat Mengatasi Bosan:**",
            ...(bp?.mindset.antiBoredomTips ?? []).map((tip, i) => `${i + 1}. ${tip}`),
            "",
            "**Saat Merasa Ingin Menyerah:**",
            ...(bp?.mindset.antiGiveUpPrompts ?? []).map((p) => `- ${p}`),
            "",
            `**Insight Motivasi:** ${bp?.mindset.motivationalInsight ?? "Kebiasaan kecil yang dijaga setiap hari mengalahkan bakat yang jarang dilatih."}`,
          ]
            .filter(Boolean)
            .join("\n")
        : [
            `### Supporter & Anti-Boredom Boost for ${profile.displayName} (Age ${age})`,
            bp ? `**Focus activity:** ${bp.title} (${bp.ageBandLabel})` : "",
            "",
            "**3 Quick Anti-Boredom Tricks:**",
            ...(bp?.mindset.antiBoredomTips ?? []).map((tip, i) => `${i + 1}. ${tip}`),
            "",
            "**When It Feels Hard:**",
            ...(bp?.mindset.antiGiveUpPrompts ?? []).map((p) => `- ${p}`),
            "",
            `**Motivational Insight:** ${bp?.mindset.motivationalInsight ?? "Small daily habits compound far beyond occasional bursts of talent."}`,
          ]
            .filter(Boolean)
            .join("\n");
    }
    // Intent 6: Video / References / Syllabus Breakdown (default rich Mentor response!)
    else {
      const target = activeBlock ?? blocks.find((b) => !b.deletedAt);
      if (target) {
        const bp = buildActivityBlueprint(target, age, profile.longTermGoal, locale);
        const checkedSet = new Set(syllabusMap[target.id]?.checkedModuleIds ?? []);
        const doneCount = bp.modules.filter((m) => checkedSet.has(m.id)).length;
        toolsExecuted.push({
          name: "get_activity_blueprint",
          summary: isId
            ? `Menyusun silabus, target & referensi untuk "${target.objectTitle}"`
            : `Assembled syllabus, target & references for "${target.objectTitle}"`,
        });

        reply = isId
          ? [
              `### Panduan Mentor: ${bp.title}`,
              `**Tahap Umur:** ${bp.ageBandLabel} | **Target:** ${bp.measurableTarget}`,
              `**Progres Terukur:** ${doneCount}/${bp.modules.length} modul selesai (${Math.round((doneCount / Math.max(1, bp.modules.length)) * 100)}%)`,
              "",
              "**Breakdown Silabus & Modul:**",
              ...bp.modules.map(
                (m, i) =>
                  `${i + 1}. [${checkedSet.has(m.id) ? "x" : " "}] **${m.title}** (${m.estimatedMin}m) — ${m.objective}`
              ),
              "",
              "**Referensi Video & Sumber Belajar:**",
              ...bp.references.slice(0, 4).map((r) => `- **[${r.platform}] [${r.title}](${r.url})** — ${r.reason}`),
              "",
              "**Peta Keterkaitan Skill (KAG):**",
              `- Prasyarat: ${bp.prerequisites.length ? bp.prerequisites.join(", ") : "Fondasi Awal"}`,
              `- Membuka jalan ke: ${bp.unlocks.length ? bp.unlocks.join(", ") : "Penguasaan Lintas Bidang"}`,
              "",
              `**Insight Supporter:** ${bp.mindset.motivationalInsight}`,
              "",
              `_Kamu bisa menyuruhku langsung: **"Tambah jadwal Python Kamis 16:00"**, **"Geser ke jam 15:00"**, **"Centang modul 1"**, atau **"Saya bosan, kasih tips semangat"**._`,
            ].join("\n")
          : [
              `### Mentor Guide: ${bp.title}`,
              `**Age Stage:** ${bp.ageBandLabel} | **Target:** ${bp.measurableTarget}`,
              `**Measured Progress:** ${doneCount}/${bp.modules.length} modules complete (${Math.round((doneCount / Math.max(1, bp.modules.length)) * 100)}%)`,
              "",
              "**Syllabus & Module Breakdown:**",
              ...bp.modules.map(
                (m, i) =>
                  `${i + 1}. [${checkedSet.has(m.id) ? "x" : " "}] **${m.title}** (${m.estimatedMin}m) — ${m.objective}`
              ),
              "",
              "**Curated Videos & Study References:**",
              ...bp.references.slice(0, 4).map((r) => `- **[${r.platform}] [${r.title}](${r.url})** — ${r.reason}`),
              "",
              "**Knowledge Graph Connections (KAG):**",
              `- Prerequisites: ${bp.prerequisites.length ? bp.prerequisites.join(", ") : "Core Foundation"}`,
              `- Unlocks next: ${bp.unlocks.length ? bp.unlocks.join(", ") : "Cross-Domain Mastery"}`,
              "",
              `**Supporter Insight:** ${bp.mindset.motivationalInsight}`,
              "",
              `_Try asking me directly: **"Add Python practice Thursday 16:00"**, **"Shift to 15:00"**, **"Check off module 1"**, or **"I feel bored, motivate me"**._`,
            ].join("\n");
      } else {
        reply = isId
          ? "Halo! Saya siap menjadi mentor, manajer jadwal, reminder, dan supporter kamu. Coba suruh saya menambahkan jadwal baru atau klik salah satu blok di tabel jadwal untuk melihat silabus terukur dan referensi videonya!"
          : "Hello! I am your AI Mentor, Schedule Manager, Reminder, and Supporter. Ask me to add or shift a schedule block, or click any card to view its measurable syllabus and curated study videos.";
      }
    }

    const telemetry: AiAssistantTelemetry = {
      engine: "deterministic-offline-agent",
      providerUsed: "local-deterministic",
      modelUsed: "kb-cag-rag-kag-offline",
      fallbackAttempts,
      ...baseTelemetry,
      toolsExecuted,
    };

    return NextResponse.json({
      reply,
      mutations: clientMutations,
      telemetry,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Assistant error" },
      { status: 500 }
    );
  }
}
