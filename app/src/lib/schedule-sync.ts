"use client";

import type {
  ActivitySyllabusProgress,
  CatalogSearchPage,
  CatalogSearchParams,
  LearnerProfile,
  OutboxMutation,
  ScheduleActivityLog,
  ScheduleBlock,
  ScheduleCatalogObject,
} from "@/types/schedule";
import { createClient } from "./supabase/client";
import {
  addActivityLogLocal,
  deleteProfileLocal,
  enqueueOutbox,
  getBlocksLocal,
  getCatalogCount,
  getMetaValue,
  getPendingOutbox,
  removeOutboxItems,
  replaceSeededCatalogBatch,
  saveProfileLocal,
  saveSyllabusProgressLocal,
  searchCatalogLocal,
  setMetaValue,
  upsertBlocksLocal,
  upsertCatalogBatch,
} from "./offline-db";
import { tokenizeSearchText } from "./catalog-builder";
import { deterministicUlid, isValidUlid } from "./ulid";

const CATALOG_SEED_VERSION = "v3-ultimate-882-ulid-bilingual";

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

/**
 * Ensure local IndexedDB catalog is populated offline from Core Skill Tree (776) + Ultimate Global Pack (106).
 * Safely replaces legacy non-ULID seeded items while keeping user custom objects intact.
 */
export async function ensureLocalCatalogSeeded(): Promise<number> {
  const currentVersion = await getMetaValue("catalog_seed_version");
  const existingCount = await getCatalogCount();
  if (currentVersion === CATALOG_SEED_VERSION && existingCount > 0) {
    return existingCount;
  }

  const { ultimateGlobalCatalogSeed } = await import("./ultimate-global-catalog-seed");

  try {
    const res = await fetch("/data/schedule-catalog-seed.json");
    if (res.ok) {
      const json = (await res.json()) as { items?: ScheduleCatalogObject[] };
      if (Array.isArray(json.items) && json.items.length > 0) {
        await replaceSeededCatalogBatch([...json.items, ...ultimateGlobalCatalogSeed], 250);
        await setMetaValue("catalog_seed_version", CATALOG_SEED_VERSION);
        return getCatalogCount();
      }
    }
  } catch {
    // Fallback to bundled TypeScript seed if offline & static asset not yet cached
  }

  const mod = await import("./schedule-catalog-seed");
  await replaceSeededCatalogBatch([...mod.scheduleCatalogSeed, ...ultimateGlobalCatalogSeed], 250);
  await setMetaValue("catalog_seed_version", CATALOG_SEED_VERSION);
  return getCatalogCount();
}

/**
 * Hybrid search across millions of catalog items:
 * 1) Instant local IndexedDB keyset/token-index search (works 100% offline).
 * 2) When online and Supabase is configured, queries O(1) keyset RPC for global/cloud records
 *    and caches results locally.
 */
export async function searchCatalogHybrid(
  params: CatalogSearchParams,
  preferCloud: boolean = true
): Promise<CatalogSearchPage> {
  await ensureLocalCatalogSeeded();
  const localResult = await searchCatalogLocal(params);

  const isOnline = typeof navigator !== "undefined" ? navigator.onLine : false;
  if (!preferCloud || !isOnline || !isSupabaseConfigured()) {
    return localResult;
  }

  try {
    const qs = new URLSearchParams();
    if (params.query) qs.set("q", params.query);
    if (params.age !== null && params.age !== undefined) qs.set("age", String(params.age));
    if (params.includeAllAges) qs.set("allAges", "1");
    if (params.phase !== null && params.phase !== undefined) qs.set("phase", String(params.phase));
    if (params.objectKind && params.objectKind !== "all") qs.set("kind", params.objectKind);
    if (params.category && params.category !== "all") qs.set("category", params.category);
    if (params.cursor) qs.set("cursor", params.cursor);
    qs.set("limit", String(params.limit ?? 30));

    const res = await fetch(`/api/schedule/catalog?${qs.toString()}`);
    if (!res.ok) return localResult;

    const remote = (await res.json()) as CatalogSearchPage;
    if (remote.items.length > 0 && remote.source === "supabase") {
      const withTokens = remote.items.map((item) => ({
        ...item,
        tokens:
          item.tokens?.length > 0
            ? item.tokens
            : tokenizeSearchText(
                `${item.title} ${item.summary} ${item.searchKeywords ?? ""} ${item.tags.join(" ")}`
              ),
      }));
      void upsertCatalogBatch(withTokens, 100);
      return remote;
    }
    return localResult;
  } catch {
    return localResult;
  }
}

export async function saveBlockOfflineFirst(
  block: ScheduleBlock,
  userId?: string | null
): Promise<void> {
  await upsertBlocksLocal([block]);
  await enqueueOutbox({
    entityType: "block",
    operation: block.deletedAt ? "delete" : "upsert",
    entityId: block.id,
    payload: block,
  });
  if (userId && typeof navigator !== "undefined" && navigator.onLine) {
    void flushOutboxToSupabase(userId);
  }
}

export async function saveProfileOfflineFirst(
  profile: LearnerProfile,
  userId?: string | null
): Promise<void> {
  await saveProfileLocal(profile);
  await enqueueOutbox({
    entityType: "profile",
    operation: "upsert",
    entityId: profile.id,
    payload: profile,
  });
  if (userId && typeof navigator !== "undefined" && navigator.onLine) {
    void flushOutboxToSupabase(userId);
  }
}

export async function saveCustomCatalogOfflineFirst(
  item: ScheduleCatalogObject,
  userId?: string | null
): Promise<void> {
  await upsertCatalogBatch([item], 50);
  await enqueueOutbox({
    entityType: "catalog",
    operation: "upsert",
    entityId: item.id,
    payload: item,
  });
  if (userId && typeof navigator !== "undefined" && navigator.onLine) {
    void flushOutboxToSupabase(userId);
  }
}

export async function saveActivityLogOfflineFirst(
  log: ScheduleActivityLog,
  userId?: string | null
): Promise<void> {
  await addActivityLogLocal(log);
  await enqueueOutbox({
    entityType: "activity_log",
    operation: "upsert",
    entityId: log.id,
    payload: log,
  });
  if (userId && typeof navigator !== "undefined" && navigator.onLine) {
    void flushOutboxToSupabase(userId);
  }
}

export async function saveSyllabusProgressOfflineFirst(
  progress: ActivitySyllabusProgress,
  userId?: string | null
): Promise<void> {
  await saveSyllabusProgressLocal(progress);
  await enqueueOutbox({
    entityType: "syllabus",
    operation: "upsert",
    entityId: progress.id,
    payload: progress,
  });
  if (userId && typeof navigator !== "undefined" && navigator.onLine) {
    void flushOutboxToSupabase(userId);
  }
}

export async function deleteProfileOfflineFirst(
  profileId: string,
  userId?: string | null
): Promise<void> {
  await deleteProfileLocal(profileId);
  await enqueueOutbox({
    entityType: "profile",
    operation: "delete",
    entityId: profileId,
    payload: { id: profileId },
  });
  if (userId && typeof navigator !== "undefined" && navigator.onLine) {
    void flushOutboxToSupabase(userId);
  }
}

export async function pullProfilesFromSupabase(): Promise<LearnerProfile[]> {
  if (!isSupabaseConfigured()) return [];
  if (typeof navigator !== "undefined" && !navigator.onLine) return [];
  try {
    const res = await fetch("/api/schedule/profiles?limit=50");
    if (!res.ok) return [];
    const data = (await res.json()) as { profiles?: LearnerProfile[] };
    const remote = Array.isArray(data.profiles) ? data.profiles : [];
    for (const p of remote) {
      await saveProfileLocal(p);
    }
    return remote;
  } catch {
    return [];
  }
}

export async function pullSyllabusFromSupabase(
  profileId: string
): Promise<ActivitySyllabusProgress[]> {
  if (!isSupabaseConfigured()) return [];
  if (typeof navigator !== "undefined" && !navigator.onLine) return [];
  try {
    const res = await fetch(
      `/api/schedule/syllabus?profileId=${encodeURIComponent(profileId)}&limit=100`
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { items?: ActivitySyllabusProgress[] };
    const remote = Array.isArray(data.items) ? data.items : [];
    for (const item of remote) {
      await saveSyllabusProgressLocal(item);
    }
    return remote;
  } catch {
    return [];
  }
}

let isFlushing = false;

/**
 * Idempotently flush all pending offline mutations from IndexedDB outbox to Supabase.
 */
export async function flushOutboxToSupabase(
  userId: string
): Promise<{ flushed: number; remaining: number }> {
  if (isFlushing || !isSupabaseConfigured()) {
    const pending = await getPendingOutbox();
    return { flushed: 0, remaining: pending.length };
  }
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    const pending = await getPendingOutbox();
    return { flushed: 0, remaining: pending.length };
  }

  isFlushing = true;
  try {
    const pending = await getPendingOutbox();
    if (pending.length === 0) return { flushed: 0, remaining: 0 };

    const supabase = createClient();
    const succeededIds: string[] = [];

    for (const mut of pending) {
      const ok = await applyMutationToSupabase(supabase, userId, mut);
      if (ok) {
        succeededIds.push(mut.clientMutationId);
      }
    }

    if (succeededIds.length > 0) {
      await removeOutboxItems(succeededIds);
      await setMetaValue("last_sync_at", new Date().toISOString());
    }

    const remaining = await getPendingOutbox();
    return { flushed: succeededIds.length, remaining: remaining.length };
  } finally {
    isFlushing = false;
  }
}

/**
 * Pull remote delta changes from Supabase using O(1) keyset cursor pagination
 * and merge into local IndexedDB using Last-Write-Wins (updatedAt/version).
 */
export async function pullDeltaFromSupabase(
  profileId: string
): Promise<{ pulled: number; merged: number }> {
  if (!isSupabaseConfigured()) return { pulled: 0, merged: 0 };
  if (typeof navigator !== "undefined" && !navigator.onLine) return { pulled: 0, merged: 0 };

  try {
    const since = await getMetaValue("last_pull_at");
    const localBlocks = await getBlocksLocal(profileId);
    const localMap = new Map(localBlocks.map((b) => [b.id, b]));
    const pendingOutbox = await getPendingOutbox();
    const pendingIds = new Set(pendingOutbox.map((m) => m.entityId));

    let cursor: string | null = null;
    let pulled = 0;
    const toUpsert: ScheduleBlock[] = [];

    // Page cleanly via O(1) keyset cursor (capped at 20 pages per pull for safety)
    for (let page = 0; page < 20; page++) {
      const qs = new URLSearchParams({ limit: "200" });
      if (since) qs.set("since", since);
      if (cursor) qs.set("cursor", cursor);

      const res = await fetch(`/api/schedule/sync?${qs.toString()}`);
      if (!res.ok) break;
      const json = (await res.json()) as {
        blocks?: ScheduleBlock[];
        hasMore?: boolean;
        nextCursor?: string | null;
      };
      const rows = Array.isArray(json.blocks) ? json.blocks : [];
      pulled += rows.length;

      for (const remote of rows) {
        // Never overwrite an item that has unsynced local offline mutations waiting in outbox
        if (pendingIds.has(remote.id)) continue;
        const existing = localMap.get(remote.id);
        if (!existing || remote.updatedAt >= existing.updatedAt) {
          toUpsert.push(remote);
        }
      }

      if (!json.hasMore || !json.nextCursor) break;
      cursor = json.nextCursor;
    }

    if (toUpsert.length > 0) {
      await upsertBlocksLocal(toUpsert);
    }
    await setMetaValue("last_pull_at", new Date().toISOString());
    return { pulled, merged: toUpsert.length };
  } catch {
    return { pulled: 0, merged: 0 };
  }
}

/**
 * Direct zero-backend 2-way sync with a user's Google Apps Script Web App URL.
 * Works completely without Supabase!
 */
export async function syncWithGoogleSheetsWebhook(
  webhookUrl: string,
  blocks: ScheduleBlock[],
  mode: "push" | "pull",
  profileId: string,
  profileName?: string,
  syllabusMap?: Record<string, ActivitySyllabusProgress>
): Promise<{ ok: boolean; blocks?: ScheduleBlock[]; message: string }> {
  const trimmed = webhookUrl.trim();
  if (!trimmed.startsWith("https://")) {
    return { ok: false, message: "Google Apps Script Web App URL must start with https://" };
  }
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { ok: false, message: "Device is offline — changes remain safely stored in IndexedDB." };
  }

  try {
    if (mode === "push") {
      // text/plain avoids CORS preflight issues on Google Apps Script Web Apps
      const res = await fetch(trimmed, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "push",
          schemaVersion: 3,
          profileId,
          profileName: profileName || "Learner",
          blocks: blocks.filter((b) => !b.deletedAt),
          syllabusProgress: syllabusMap ? Object.values(syllabusMap) : [],
        }),
      });
      if (!res.ok) {
        return { ok: false, message: `Google Sheets rejected push (HTTP ${res.status}).` };
      }
      const data = (await res.json().catch(() => ({}))) as { count?: number };
      return {
        ok: true,
        message: `Synced ${data.count ?? blocks.length} schedule blocks to Google Sheets (v3)!`,
      };
    } else {
      const sep = trimmed.includes("?") ? "&" : "?";
      const res = await fetch(`${trimmed}${sep}action=pull&profileId=${encodeURIComponent(profileId)}`);
      if (!res.ok) {
        return { ok: false, message: `Failed pulling from Google Sheets (HTTP ${res.status}).` };
      }
      const data = (await res.json()) as { blocks?: ScheduleBlock[] };
      const pulled = Array.isArray(data.blocks) ? data.blocks : [];
      const normalized = pulled.map((b) => ({
        ...b,
        id: isValidUlid(b.id) ? b.id : deterministicUlid(`gs:${b.id}`),
        profileId: b.profileId && isValidUlid(b.profileId) ? b.profileId : profileId,
      }));
      return {
        ok: true,
        blocks: normalized,
        message: `Pulled ${normalized.length} schedule blocks from Google Sheets (v3).`,
      };
    }
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? `Google Sheets connection failed: ${err.message}`
          : "Failed to contact Google Sheets Web App.",
    };
  }
}

async function applyMutationToSupabase(
  supabase: ReturnType<typeof createClient>,
  userId: string,
  mut: OutboxMutation
): Promise<boolean> {
  try {
    // Check idempotency receipt first
    const { data: receipt } = await supabase
      .from("sync_outbox_receipts")
      .select("client_mutation_id")
      .eq("client_mutation_id", mut.clientMutationId)
      .maybeSingle();

    if (receipt) return true;

    if (mut.entityType === "profile") {
      if (mut.operation === "delete") {
        const { error } = await supabase
          .from("learner_profiles")
          .delete()
          .eq("id", mut.entityId)
          .eq("user_id", userId);
        if (error) return false;
      } else {
        const p = mut.payload as LearnerProfile;
        const { error } = await supabase.from("learner_profiles").upsert(
          {
            id: isValidUlid(p.id) ? p.id : deterministicUlid(`profile:${p.id}`),
            user_id: userId,
            display_name: p.displayName,
            birth_date: p.birthDate,
            avatar_color: p.avatarColor || "#6d28d9",
            grade_label: p.gradeLabel || "",
            bio: p.bio || "",
            long_term_goal: p.longTermGoal || "",
            preferred_ai_style: p.preferredAiStyle || "socratic_mentor",
            timezone: p.timezone,
            tz_offset_hours: p.tzOffsetHours,
            city_name: p.cityName,
            latitude: p.latitude,
            longitude: p.longitude,
            sabbath_enabled: p.sabbathEnabled,
            sabbath_start_dow: p.sabbathStartDow,
            sabbath_end_dow: p.sabbathEndDow,
            sabbath_buffer_min: p.sabbathBufferMin,
            target_sleep_hours: p.targetSleepHours,
            google_sheet_webhook_url: p.googleSheetWebhookUrl || null,
            school_windows: p.schoolWindows,
            version: p.version,
            updated_at: p.updatedAt,
          },
          { onConflict: "id" }
        );
        if (error) return false;
      }
    } else if (mut.entityType === "syllabus") {
      const s = mut.payload as ActivitySyllabusProgress;
      const { error } = await supabase.from("schedule_syllabus_progress").upsert(
        {
          id: isValidUlid(s.id) ? s.id : deterministicUlid(`syl:${s.profileId}:${s.blockId}`),
          user_id: userId,
          profile_id: isValidUlid(s.profileId)
            ? s.profileId
            : deterministicUlid(`profile:${s.profileId}`),
          block_id: s.blockId,
          skill_slug: s.skillSlug ?? null,
          checked_module_ids: s.checkedModuleIds ?? [],
          custom_modules: s.customModules ?? [],
          target_mastery_weeks: s.targetMasteryWeeks ?? 8,
          reminder_enabled: s.reminderEnabled ?? true,
          reminder_minutes_before: s.reminderMinutesBefore ?? 15,
          notes: s.notes ?? "",
          version: s.version ?? 1,
          updated_at: s.updatedAt,
        },
        { onConflict: "user_id,profile_id,block_id" }
      );
      if (error) return false;
    } else if (mut.entityType === "block") {
      const b = mut.payload as ScheduleBlock;
      const { error } = await supabase.from("schedule_blocks").upsert(
        {
          id: isValidUlid(b.id) ? b.id : deterministicUlid(`block:${b.id}`),
          user_id: userId,
          profile_id: isValidUlid(b.profileId)
            ? b.profileId
            : deterministicUlid(`profile:${b.profileId}`),
          catalog_object_id:
            b.catalogObjectId && isValidUlid(b.catalogObjectId)
              ? b.catalogObjectId
              : null,
          skill_slug: b.skillSlug ?? null,
          object_title: b.objectTitle,
          category: b.category,
          recurrence_type: b.recurrenceType,
          day_of_week: b.dayOfWeek,
          specific_date: b.specificDate ?? null,
          start_min: b.startMin,
          end_min: b.endMin,
          mode_preset: b.modePreset,
          is_locked: b.isLocked,
          sabbath_policy: b.sabbathPolicy,
          notes: b.notes,
          target_age_band: b.targetAgeBand ?? "all",
          completed_dates: b.completedDates ?? [],
          version: b.version,
          deleted_at: b.deletedAt ?? null,
          updated_at: b.updatedAt,
        },
        { onConflict: "id" }
      );
      if (error) return false;
    } else if (mut.entityType === "catalog") {
      const c = mut.payload as ScheduleCatalogObject;
      const { error } = await supabase.from("schedule_catalog_objects").upsert(
        {
          id: isValidUlid(c.id) ? c.id : deterministicUlid(`cat:${c.id}`),
          catalog_key: c.catalogKey ?? null,
          owner_user_id: userId,
          slug: c.slug,
          parent_skill_slug: c.parentSkillSlug,
          phase: c.phase,
          object_kind: c.objectKind,
          title: c.title,
          summary: c.summary,
          category: c.category,
          min_age: c.minAge,
          max_age: c.maxAge,
          age_band_key: c.ageBandKey,
          default_duration_min: c.defaultDurationMin,
          sabbath_allowed: c.sabbathAllowed,
          tags: c.tags,
          search_keywords: c.searchKeywords ?? "",
          tokens: c.tokens,
          age_guidance: c.ageGuidance ?? null,
          version: c.version,
          deleted_at: c.deletedAt ?? null,
          updated_at: c.updatedAt,
        },
        { onConflict: "id" }
      );
      if (error) return false;
    } else if (mut.entityType === "activity_log") {
      const l = mut.payload as ScheduleActivityLog;
      const { error } = await supabase.from("schedule_activity_logs").upsert(
        {
          id: isValidUlid(l.id) ? l.id : deterministicUlid(`log:${l.id}`),
          user_id: userId,
          profile_id: isValidUlid(l.profileId)
            ? l.profileId
            : deterministicUlid(`profile:${l.profileId}`),
          block_id: l.blockId,
          catalog_object_id: l.catalogObjectId ?? null,
          skill_slug: l.skillSlug ?? null,
          object_title: l.objectTitle ?? "",
          category: l.category ?? "learning_meta",
          occurred_date: l.occurredDate,
          duration_min: l.durationMin,
          learner_age_at_time: l.learnerAgeAtTime,
          notes: l.notes,
          updated_at: l.updatedAt,
        },
        { onConflict: "id,occurred_date" }
      );
      if (error) return false;
    }

    await supabase.from("sync_outbox_receipts").insert({
      client_mutation_id: mut.clientMutationId,
      user_id: userId,
      entity_type: mut.entityType,
      entity_id: mut.entityId,
    });
    return true;
  } catch {
    return false;
  }
}
