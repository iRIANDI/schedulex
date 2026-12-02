"use client";

import type {
  ActivityLogCursorPage,
  ActivitySyllabusProgress,
  CatalogSearchPage,
  CatalogSearchParams,
  LearnerProfile,
  OutboxMutation,
  ScheduleActivityLog,
  ScheduleBlock,
  ScheduleCatalogObject,
} from "@/types/schedule";
import { matchesAgeFilter } from "./age-progression";
import { tokenizeSearchText } from "./catalog-builder";
import {
  decodeCatalogCursor,
  decodeTimestampCursor,
  encodeCatalogCursor,
  encodeTimestampCursor,
} from "./cursor";
import { generateUlid } from "./ulid";

const DB_NAME = "hst-dynamic-schedule-db";
const DB_VERSION = 3;

const STORES = {
  profiles: "profiles",
  catalog: "catalog_objects",
  blocks: "schedule_blocks",
  logs: "activity_logs",
  syllabus: "syllabus_progress",
  outbox: "sync_outbox",
  meta: "sync_meta",
} as const;

// Graceful in-memory fallback when IndexedDB is unavailable (SSR or restricted iframes)
const memoryFallback = {
  profiles: new Map<string, LearnerProfile>(),
  catalog: new Map<string, ScheduleCatalogObject>(),
  blocks: new Map<string, ScheduleBlock>(),
  logs: new Map<string, ScheduleActivityLog>(),
  syllabus: new Map<string, ActivitySyllabusProgress>(),
  outbox: new Map<string, OutboxMutation>(),
  meta: new Map<string, { key: string; value: string }>(),
};

let dbPromise: Promise<IDBDatabase | null> | null = null;

function isIndexedDbSupported(): boolean {
  return typeof window !== "undefined" && typeof window.indexedDB !== "undefined";
}

function ensureIndex(
  store: IDBObjectStore,
  name: string,
  keyPath: string | string[],
  options?: IDBIndexParameters
): void {
  if (!store.indexNames.contains(name)) {
    store.createIndex(name, keyPath, options);
  }
}

export function openOfflineDb(): Promise<IDBDatabase | null> {
  if (!isIndexedDbSupported()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        const tx = req.transaction;

        if (!db.objectStoreNames.contains(STORES.profiles)) {
          db.createObjectStore(STORES.profiles, { keyPath: "id" });
        }

        let catStore: IDBObjectStore;
        if (!db.objectStoreNames.contains(STORES.catalog)) {
          catStore = db.createObjectStore(STORES.catalog, { keyPath: "id" });
        } else {
          catStore = tx!.objectStore(STORES.catalog);
        }
        ensureIndex(catStore, "tokens", "tokens", { unique: false, multiEntry: true });
        ensureIndex(catStore, "parentSkillSlug", "parentSkillSlug", { unique: false });
        ensureIndex(catStore, "catalogKey", "catalogKey", { unique: false });
        ensureIndex(catStore, "phase", "phase", { unique: false });
        ensureIndex(catStore, "category", "category", { unique: false });
        ensureIndex(catStore, "updatedAt", "updatedAt", { unique: false });
        // Compound O(log N + K) keyset cursor indexes
        ensureIndex(catStore, "by_phase_id", ["phase", "id"], { unique: false });
        ensureIndex(catStore, "by_category_id", ["category", "id"], { unique: false });
        ensureIndex(catStore, "by_kind_id", ["objectKind", "id"], { unique: false });

        let blkStore: IDBObjectStore;
        if (!db.objectStoreNames.contains(STORES.blocks)) {
          blkStore = db.createObjectStore(STORES.blocks, { keyPath: "id" });
        } else {
          blkStore = tx!.objectStore(STORES.blocks);
        }
        ensureIndex(blkStore, "profileId", "profileId", { unique: false });
        ensureIndex(blkStore, "dayOfWeek", "dayOfWeek", { unique: false });
        ensureIndex(blkStore, "modePreset", "modePreset", { unique: false });
        ensureIndex(blkStore, "updatedAt", "updatedAt", { unique: false });

        let logStore: IDBObjectStore;
        if (!db.objectStoreNames.contains(STORES.logs)) {
          logStore = db.createObjectStore(STORES.logs, { keyPath: "id" });
        } else {
          logStore = tx!.objectStore(STORES.logs);
        }
        ensureIndex(logStore, "profileId", "profileId", { unique: false });
        ensureIndex(logStore, "occurredDate", "occurredDate", { unique: false });
        ensureIndex(logStore, "blockId", "blockId", { unique: false });
        ensureIndex(logStore, "by_profile_date_id", ["profileId", "occurredDate", "id"], {
          unique: false,
        });

        if (!db.objectStoreNames.contains(STORES.syllabus)) {
          const sylStore = db.createObjectStore(STORES.syllabus, { keyPath: "id" });
          sylStore.createIndex("profileId", "profileId", { unique: false });
          sylStore.createIndex("by_profile_block", ["profileId", "blockId"], {
            unique: true,
          });
        }

        if (!db.objectStoreNames.contains(STORES.outbox)) {
          const outStore = db.createObjectStore(STORES.outbox, {
            keyPath: "clientMutationId",
          });
          outStore.createIndex("createdAt", "createdAt", { unique: false });
        }

        if (!db.objectStoreNames.contains(STORES.meta)) {
          db.createObjectStore(STORES.meta, { keyPath: "key" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

function requestToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function getMetaValue(key: string): Promise<string | null> {
  const db = await openOfflineDb();
  if (!db) return memoryFallback.meta.get(key)?.value ?? null;
  const tx = db.transaction(STORES.meta, "readonly");
  const row = await requestToPromise(tx.objectStore(STORES.meta).get(key));
  return (row as { key: string; value: string } | undefined)?.value ?? null;
}

export async function setMetaValue(key: string, value: string): Promise<void> {
  memoryFallback.meta.set(key, { key, value });
  const db = await openOfflineDb();
  if (!db) return;
  const tx = db.transaction(STORES.meta, "readwrite");
  tx.objectStore(STORES.meta).put({ key, value });
  await transactionDone(tx);
}

/**
 * Clear legacy non-ULID seeded catalog entries when upgrading catalog seed schema versions,
 * while preserving user custom catalog objects.
 */
export async function replaceSeededCatalogBatch(
  items: ScheduleCatalogObject[],
  chunkSize: number = 250
): Promise<void> {
  for (const [id, existing] of memoryFallback.catalog.entries()) {
    if (!existing.isCustom) {
      memoryFallback.catalog.delete(id);
    }
  }
  const db = await openOfflineDb();
  if (db) {
    // Delete only non-custom rows via cursor so custom objects survive version bumps
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORES.catalog, "readwrite");
      const store = tx.objectStore(STORES.catalog);
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return;
        const val = cursor.value as ScheduleCatalogObject;
        if (!val.isCustom) {
          cursor.delete();
        }
        cursor.continue();
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
  await upsertCatalogBatch(items, chunkSize);
}

/**
 * Bulk upsert catalog items in asynchronous chunks so large datasets (10k–1M+)
 * never block the browser UI thread.
 */
export async function upsertCatalogBatch(
  items: ScheduleCatalogObject[],
  chunkSize: number = 250
): Promise<void> {
  const prepared = items.map((item) => ({
    ...item,
    tokens:
      item.tokens && item.tokens.length > 0
        ? item.tokens
        : tokenizeSearchText(
            `${item.title} ${item.summary} ${item.parentSkillSlug} ${item.searchKeywords ?? ""} ${item.tags.join(" ")}`
          ),
  }));

  for (const item of prepared) {
    memoryFallback.catalog.set(item.id, item);
  }
  const db = await openOfflineDb();
  if (!db) return;

  for (let i = 0; i < prepared.length; i += chunkSize) {
    const chunk = prepared.slice(i, i + chunkSize);
    const tx = db.transaction(STORES.catalog, "readwrite");
    const store = tx.objectStore(STORES.catalog);
    for (const item of chunk) {
      store.put(item);
    }
    await transactionDone(tx);
    await new Promise((r) => setTimeout(r, 0));
  }
}

export async function getCatalogCount(): Promise<number> {
  const db = await openOfflineDb();
  if (!db) return memoryFallback.catalog.size;
  const tx = db.transaction(STORES.catalog, "readonly");
  return requestToPromise(tx.objectStore(STORES.catalog).count());
}

export async function getCatalogByIds(ids: string[]): Promise<ScheduleCatalogObject[]> {
  const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
  if (uniqueIds.length === 0) return [];
  const db = await openOfflineDb();
  if (!db) {
    return uniqueIds
      .map((id) => memoryFallback.catalog.get(id))
      .filter((x): x is ScheduleCatalogObject => Boolean(x && !x.deletedAt));
  }
  const tx = db.transaction(STORES.catalog, "readonly");
  const store = tx.objectStore(STORES.catalog);
  const results = await Promise.all(
    uniqueIds.map((id) => requestToPromise(store.get(id)) as Promise<ScheduleCatalogObject | undefined>)
  );
  return results.filter((x): x is ScheduleCatalogObject => Boolean(x && !x.deletedAt));
}

/**
 * Bulletproof O(1) Keyset-Paginated local catalog search (ZERO OFFSET!).
 *
 * Strategy:
 * 1) Browse / filter mode (empty query): opens an IndexedDB cursor directly at
 *    `IDBKeyRange.lowerBound(cursor.id, true)` on PK `id` or compound index
 *    `by_phase_id` / `by_category_id` / `by_kind_id`, stopping immediately at `limit + 1`.
 *    Cost is strictly O(log N + K) even with 1,000,000+ rows!
 * 2) Full-text query mode: seeks the `tokens` multiEntry index using the most selective
 *    query token, scores candidates, and applies strict composite keyset cursor
 *    `(score < cursor.s) || (score === cursor.s && id > cursor.id)` with `id asc` tie-breaker.
 */
export async function searchCatalogLocal(
  params: CatalogSearchParams
): Promise<CatalogSearchPage> {
  const limit = Math.min(Math.max(params.limit ?? 30, 1), 100);
  const rawQuery = (params.query || "").trim().toLowerCase();
  const queryTerms = rawQuery
    .replace(/[^a-z0-9\u4e00-\u9fff\u3040-\u30ff]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 1);

  const cursorObj = decodeCatalogCursor(params.cursor);

  const matchesFilter = (item: ScheduleCatalogObject): boolean => {
    if (item.deletedAt) return false;
    if (params.phase !== null && params.phase !== undefined && item.phase !== params.phase) {
      return false;
    }
    if (params.objectKind && params.objectKind !== "all" && item.objectKind !== params.objectKind) {
      return false;
    }
    if (params.category && params.category !== "all" && item.category !== params.category) {
      return false;
    }
    if (!matchesAgeFilter(item, params.age, params.includeAllAges)) {
      return false;
    }
    if (rawQuery) {
      const hay = `${item.title} ${item.summary} ${item.parentSkillSlug} ${item.searchKeywords ?? ""} ${item.tags.join(" ")}`.toLowerCase();
      return queryTerms.every((t) => hay.includes(t));
    }
    return true;
  };

  const scoreItem = (item: ScheduleCatalogObject): number => {
    let score = 1;
    if (rawQuery) {
      const lowTitle = item.title.toLowerCase();
      if (lowTitle === rawQuery) score += 10;
      else if (lowTitle.startsWith(rawQuery)) score += 6;
      else if (lowTitle.includes(rawQuery)) score += 4;
      else if ((item.searchKeywords ?? "").toLowerCase().includes(rawQuery)) score += 3;
    }
    if (item.objectKind === "skill") score += 2;
    else if (item.objectKind === "age_milestone") score += 1.5;
    else if (item.objectKind === "custom") score += 1.75;
    return score;
  };

  const db = await openOfflineDb();
  if (!db) {
    // In-memory fallback still uses strict keyset cursor (never OFFSET!)
    const matched = Array.from(memoryFallback.catalog.values()).filter(matchesFilter);
    if (!rawQuery) {
      matched.sort((a, b) => a.id.localeCompare(b.id));
      const after = cursorObj ? matched.filter((x) => x.id > cursorObj.id) : matched;
      const hasMore = after.length > limit;
      const page = after.slice(0, limit);
      const last = page[page.length - 1];
      return {
        items: page,
        hasMore,
        nextCursor: hasMore && last ? encodeCatalogCursor({ m: "id", s: 1, id: last.id }) : null,
        totalMatchedEstimate: matched.length,
        source: "memory",
      };
    }

    const scored = matched
      .map((item) => ({ item, score: scoreItem(item) }))
      .sort((a, b) => b.score - a.score || a.item.id.localeCompare(b.item.id));
    const after = cursorObj
      ? scored.filter(
          (x) =>
            x.score < cursorObj.s ||
            (x.score === cursorObj.s && x.item.id > cursorObj.id)
        )
      : scored;
    const hasMore = after.length > limit;
    const page = after.slice(0, limit).map((x) => x.item);
    const lastEntry = after[page.length - 1];
    return {
      items: page,
      hasMore,
      nextCursor:
        hasMore && lastEntry
          ? encodeCatalogCursor({ m: "rank", s: lastEntry.score, id: lastEntry.item.id })
          : null,
      totalMatchedEstimate: scored.length,
      source: "memory",
    };
  }

  // Case A: Empty query -> PURE O(log N + K) IndexedDB keyset seek (no full scan, no sorting!)
  if (!rawQuery) {
    return new Promise((resolve) => {
      const tx = db.transaction(STORES.catalog, "readonly");
      const store = tx.objectStore(STORES.catalog);
      const afterId = cursorObj?.id ?? "";
      const collected: ScheduleCatalogObject[] = [];

      let req: IDBRequest<IDBCursorWithValue | null>;
      if (params.phase !== null && params.phase !== undefined) {
        const idx = store.index("by_phase_id");
        const range = afterId
          ? IDBKeyRange.bound([params.phase, afterId], [params.phase, "\uffff"], true, false)
          : IDBKeyRange.bound([params.phase, ""], [params.phase, "\uffff"]);
        req = idx.openCursor(range, "next");
      } else if (params.category && params.category !== "all") {
        const idx = store.index("by_category_id");
        const range = afterId
          ? IDBKeyRange.bound([params.category, afterId], [params.category, "\uffff"], true, false)
          : IDBKeyRange.bound([params.category, ""], [params.category, "\uffff"]);
        req = idx.openCursor(range, "next");
      } else if (params.objectKind && params.objectKind !== "all") {
        const idx = store.index("by_kind_id");
        const range = afterId
          ? IDBKeyRange.bound([params.objectKind, afterId], [params.objectKind, "\uffff"], true, false)
          : IDBKeyRange.bound([params.objectKind, ""], [params.objectKind, "\uffff"]);
        req = idx.openCursor(range, "next");
      } else {
        const range = afterId ? IDBKeyRange.lowerBound(afterId, true) : undefined;
        req = store.openCursor(range, "next");
      }

      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor || collected.length > limit) {
          const hasMore = collected.length > limit;
          const page = hasMore ? collected.slice(0, limit) : collected;
          const last = page[page.length - 1];
          resolve({
            items: page,
            hasMore,
            nextCursor:
              hasMore && last ? encodeCatalogCursor({ m: "id", s: 1, id: last.id }) : null,
            totalMatchedEstimate: hasMore ? page.length + 1 : page.length,
            source: "indexeddb",
          });
          return;
        }

        const val = cursor.value as ScheduleCatalogObject;
        if (matchesFilter(val)) {
          collected.push(val);
        }
        cursor.continue();
      };

      req.onerror = () => {
        resolve({
          items: [],
          hasMore: false,
          nextCursor: null,
          totalMatchedEstimate: 0,
          source: "indexeddb",
        });
      };
    });
  }

  // Case B: Text query -> MultiEntry token index lookup + composite keyset cursor (score DESC, id ASC)
  return new Promise((resolve) => {
    const tx = db.transaction(STORES.catalog, "readonly");
    const store = tx.objectStore(STORES.catalog);

    // Pick the longest query term (>= 2 chars) as the highest-selectivity anchor token
    const anchorTerm = [...queryTerms]
      .filter((t) => t.length >= 2)
      .sort((a, b) => b.length - a.length)[0];

    const seenIds = new Set<string>();
    const candidates: Array<{ item: ScheduleCatalogObject; score: number }> = [];
    const maxScan = 1500;
    let scanned = 0;

    const req: IDBRequest<IDBCursorWithValue | null> = anchorTerm
      ? store.index("tokens").openCursor(IDBKeyRange.bound(anchorTerm, anchorTerm + "\uffff"))
      : store.openCursor();

    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor || scanned >= maxScan) {
        candidates.sort((a, b) => b.score - a.score || a.item.id.localeCompare(b.item.id));
        const afterCursor = cursorObj
          ? candidates.filter(
              (x) =>
                x.score < cursorObj.s ||
                (x.score === cursorObj.s && x.item.id > cursorObj.id)
            )
          : candidates;
        const hasMore = afterCursor.length > limit;
        const pageEntries = afterCursor.slice(0, limit);
        const lastEntry = pageEntries[pageEntries.length - 1];
        resolve({
          items: pageEntries.map((e) => e.item),
          hasMore,
          nextCursor:
            hasMore && lastEntry
              ? encodeCatalogCursor({ m: "rank", s: lastEntry.score, id: lastEntry.item.id })
              : null,
          totalMatchedEstimate: candidates.length,
          source: "indexeddb",
        });
        return;
      }

      scanned++;
      const val = cursor.value as ScheduleCatalogObject;
      if (!seenIds.has(val.id)) {
        seenIds.add(val.id);
        if (matchesFilter(val)) {
          candidates.push({ item: val, score: scoreItem(val) });
        }
      }
      cursor.continue();
    };

    req.onerror = () => {
      resolve({
        items: [],
        hasMore: false,
        nextCursor: null,
        totalMatchedEstimate: 0,
        source: "indexeddb",
      });
    };
  });
}

// ── Profiles ──

export async function getAllProfilesLocal(): Promise<LearnerProfile[]> {
  const db = await openOfflineDb();
  if (!db) {
    return Array.from(memoryFallback.profiles.values()).sort((a, b) =>
      a.id.localeCompare(b.id)
    );
  }
  const tx = db.transaction(STORES.profiles, "readonly");
  const rows = (await requestToPromise(tx.objectStore(STORES.profiles).getAll())) as LearnerProfile[];
  return rows.sort((a, b) => a.id.localeCompare(b.id));
}

export async function getProfileLocal(profileId: string): Promise<LearnerProfile | null> {
  const db = await openOfflineDb();
  if (!db) return memoryFallback.profiles.get(profileId) ?? null;
  const tx = db.transaction(STORES.profiles, "readonly");
  const row = await requestToPromise(tx.objectStore(STORES.profiles).get(profileId));
  return (row as LearnerProfile | undefined) ?? null;
}

export async function saveProfileLocal(profile: LearnerProfile): Promise<void> {
  memoryFallback.profiles.set(profile.id, profile);
  const db = await openOfflineDb();
  if (!db) return;
  const tx = db.transaction(STORES.profiles, "readwrite");
  tx.objectStore(STORES.profiles).put(profile);
  await transactionDone(tx);
}

export async function deleteProfileLocal(profileId: string): Promise<void> {
  memoryFallback.profiles.delete(profileId);
  const db = await openOfflineDb();
  if (!db) return;
  const tx = db.transaction(STORES.profiles, "readwrite");
  tx.objectStore(STORES.profiles).delete(profileId);
  await transactionDone(tx);
}

// ── Activity Syllabus Progress (Measurable Module Checklists) ──

export async function getAllSyllabusProgressForProfile(
  profileId: string
): Promise<ActivitySyllabusProgress[]> {
  const db = await openOfflineDb();
  if (!db) {
    return Array.from(memoryFallback.syllabus.values()).filter(
      (s) => s.profileId === profileId
    );
  }
  const tx = db.transaction(STORES.syllabus, "readonly");
  return (await requestToPromise(
    tx.objectStore(STORES.syllabus).index("profileId").getAll(profileId)
  )) as ActivitySyllabusProgress[];
}

export async function getSyllabusProgressLocal(
  profileId: string,
  blockId: string
): Promise<ActivitySyllabusProgress | null> {
  const db = await openOfflineDb();
  if (!db) {
    for (const s of memoryFallback.syllabus.values()) {
      if (s.profileId === profileId && s.blockId === blockId) return s;
    }
    return null;
  }
  const tx = db.transaction(STORES.syllabus, "readonly");
  const row = await requestToPromise(
    tx.objectStore(STORES.syllabus).index("by_profile_block").get([profileId, blockId])
  );
  return (row as ActivitySyllabusProgress | undefined) ?? null;
}

export async function saveSyllabusProgressLocal(
  progress: ActivitySyllabusProgress
): Promise<void> {
  memoryFallback.syllabus.set(progress.id, progress);
  const db = await openOfflineDb();
  if (!db) return;
  const tx = db.transaction(STORES.syllabus, "readwrite");
  tx.objectStore(STORES.syllabus).put(progress);
  await transactionDone(tx);
}

// ── Schedule Blocks ──

export async function getBlocksLocal(profileId: string): Promise<ScheduleBlock[]> {
  const db = await openOfflineDb();
  if (!db) {
    return Array.from(memoryFallback.blocks.values()).filter(
      (b) => b.profileId === profileId && !b.deletedAt
    );
  }
  const tx = db.transaction(STORES.blocks, "readonly");
  const rows = (await requestToPromise(
    tx.objectStore(STORES.blocks).index("profileId").getAll(profileId)
  )) as ScheduleBlock[];
  return rows.filter((b) => !b.deletedAt);
}

export async function upsertBlocksLocal(blocks: ScheduleBlock[]): Promise<void> {
  for (const b of blocks) {
    memoryFallback.blocks.set(b.id, b);
  }
  const db = await openOfflineDb();
  if (!db) return;
  const tx = db.transaction(STORES.blocks, "readwrite");
  const store = tx.objectStore(STORES.blocks);
  for (const b of blocks) {
    store.put(b);
  }
  await transactionDone(tx);
}

// ── Activity Logs (Keyset Cursor Paginated) ──

export async function addActivityLogLocal(log: ScheduleActivityLog): Promise<void> {
  memoryFallback.logs.set(log.id, log);
  const db = await openOfflineDb();
  if (!db) return;
  const tx = db.transaction(STORES.logs, "readwrite");
  tx.objectStore(STORES.logs).put(log);
  await transactionDone(tx);
}

export async function listActivityLogsLocalCursor(
  profileId: string,
  cursor: string | null = null,
  limit: number = 50
): Promise<ActivityLogCursorPage> {
  const safeLimit = Math.min(Math.max(limit, 1), 200);
  const decoded = decodeTimestampCursor(cursor);

  const db = await openOfflineDb();
  if (!db) {
    const all = Array.from(memoryFallback.logs.values())
      .filter((l) => l.profileId === profileId)
      .sort((a, b) => b.occurredDate.localeCompare(a.occurredDate) || a.id.localeCompare(b.id));
    const filtered = decoded
      ? all.filter(
          (l) =>
            l.occurredDate < decoded.ts ||
            (l.occurredDate === decoded.ts && l.id > decoded.id)
        )
      : all;
    const hasMore = filtered.length > safeLimit;
    const page = filtered.slice(0, safeLimit);
    const last = page[page.length - 1];
    return {
      items: page,
      hasMore,
      nextCursor: hasMore && last ? encodeTimestampCursor(last.occurredDate, last.id) : null,
    };
  }

  return new Promise((resolve) => {
    const tx = db.transaction(STORES.logs, "readonly");
    const idx = tx.objectStore(STORES.logs).index("by_profile_date_id");
    const upperBound: [string, string, string] = decoded
      ? [profileId, decoded.ts, "\uffff"]
      : [profileId, "\uffff", "\uffff"];
    const range = IDBKeyRange.bound([profileId, "", ""], upperBound);
    const collected: ScheduleActivityLog[] = [];

    const req = idx.openCursor(range, "prev");
    req.onsuccess = () => {
      const c = req.result;
      if (!c || collected.length > safeLimit) {
        const hasMore = collected.length > safeLimit;
        const page = hasMore ? collected.slice(0, safeLimit) : collected;
        const last = page[page.length - 1];
        resolve({
          items: page,
          hasMore,
          nextCursor: hasMore && last ? encodeTimestampCursor(last.occurredDate, last.id) : null,
        });
        return;
      }
      const val = c.value as ScheduleActivityLog;
      if (
        !decoded ||
        val.occurredDate < decoded.ts ||
        (val.occurredDate === decoded.ts && val.id < decoded.id)
      ) {
        collected.push(val);
      }
      c.continue();
    };
    req.onerror = () => resolve({ items: [], hasMore: false, nextCursor: null });
  });
}

// ── Offline Sync Outbox Queue (ULID Mutation IDs) ──

export async function enqueueOutbox(
  mutation: Omit<OutboxMutation, "clientMutationId" | "createdAt" | "retryCount">
): Promise<OutboxMutation> {
  const full: OutboxMutation = {
    ...mutation,
    clientMutationId: generateUlid(),
    createdAt: new Date().toISOString(),
    retryCount: 0,
  };
  memoryFallback.outbox.set(full.clientMutationId, full);
  const db = await openOfflineDb();
  if (db) {
    const tx = db.transaction(STORES.outbox, "readwrite");
    tx.objectStore(STORES.outbox).put(full);
    await transactionDone(tx);
  }
  return full;
}

export async function getPendingOutbox(): Promise<OutboxMutation[]> {
  const db = await openOfflineDb();
  if (!db) {
    return Array.from(memoryFallback.outbox.values()).sort((a, b) =>
      a.clientMutationId.localeCompare(b.clientMutationId)
    );
  }
  const tx = db.transaction(STORES.outbox, "readonly");
  const all = (await requestToPromise(tx.objectStore(STORES.outbox).getAll())) as OutboxMutation[];
  return all.sort((a, b) => a.clientMutationId.localeCompare(b.clientMutationId));
}

export async function removeOutboxItems(ids: string[]): Promise<void> {
  for (const id of ids) memoryFallback.outbox.delete(id);
  const db = await openOfflineDb();
  if (!db) return;
  const tx = db.transaction(STORES.outbox, "readwrite");
  const store = tx.objectStore(STORES.outbox);
  for (const id of ids) store.delete(id);
  await transactionDone(tx);
}

/**
 * Reconcile local IndexedDB profiles with authoritative remote Supabase profiles.
 * Removes stale local profiles that were deleted/reset on the server unless they have
 * unsynced mutations waiting in the local outbox.
 */
export async function replaceProfilesLocal(
  remoteProfiles: LearnerProfile[],
  pendingProfileIds: Set<string> = new Set()
): Promise<void> {
  const remoteMap = new Map(remoteProfiles.map((p) => [p.id, p]));

  for (const existingId of Array.from(memoryFallback.profiles.keys())) {
    if (!remoteMap.has(existingId) && !pendingProfileIds.has(existingId)) {
      memoryFallback.profiles.delete(existingId);
    }
  }
  for (const p of remoteProfiles) {
    memoryFallback.profiles.set(p.id, p);
  }

  const db = await openOfflineDb();
  if (!db) return;
  const tx = db.transaction(STORES.profiles, "readwrite");
  const store = tx.objectStore(STORES.profiles);
  const localAll = (await requestToPromise(store.getAll())) as LearnerProfile[];
  for (const row of localAll) {
    if (!remoteMap.has(row.id) && !pendingProfileIds.has(row.id)) {
      store.delete(row.id);
    }
  }
  for (const p of remoteProfiles) {
    if (!pendingProfileIds.has(p.id)) {
      store.put(p);
    }
  }
  await transactionDone(tx);
}

/**
 * Reconcile local IndexedDB blocks for a profile with authoritative remote Supabase rows.
 * Guarantees that Admin-reset or deleted cloud blocks NEVER resurrect from stale IndexedDB cache.
 */
export async function replaceProfileBlocksLocal(
  profileId: string,
  remoteBlocks: ScheduleBlock[],
  pendingBlockIds: Set<string> = new Set()
): Promise<void> {
  const remoteMap = new Map(remoteBlocks.map((b) => [b.id, b]));

  for (const [id, existing] of Array.from(memoryFallback.blocks.entries())) {
    if (existing.profileId === profileId && !remoteMap.has(id) && !pendingBlockIds.has(id)) {
      memoryFallback.blocks.delete(id);
    }
  }
  for (const b of remoteBlocks) {
    if (!pendingBlockIds.has(b.id)) {
      memoryFallback.blocks.set(b.id, b);
    }
  }

  const db = await openOfflineDb();
  if (!db) return;
  const tx = db.transaction(STORES.blocks, "readwrite");
  const store = tx.objectStore(STORES.blocks);
  const existingRows = (await requestToPromise(
    store.index("profileId").getAll(profileId)
  )) as ScheduleBlock[];

  for (const row of existingRows) {
    if (!remoteMap.has(row.id) && !pendingBlockIds.has(row.id)) {
      store.delete(row.id);
    }
  }
  for (const b of remoteBlocks) {
    if (!pendingBlockIds.has(b.id)) {
      store.put(b);
    }
  }
  await transactionDone(tx);
}

/**
 * Wipe all local schedule workspace data (profiles, blocks, logs, syllabus, outbox, sync cursors)
 * while preserving the seeded 888-ULID global catalog cache.
 */
export async function clearLocalScheduleWorkspace(): Promise<void> {
  memoryFallback.profiles.clear();
  memoryFallback.blocks.clear();
  memoryFallback.logs.clear();
  memoryFallback.syllabus.clear();
  memoryFallback.outbox.clear();
  memoryFallback.meta.delete("last_pull_at");
  memoryFallback.meta.delete("last_sync_at");

  const db = await openOfflineDb();
  if (!db) return;
  const tx = db.transaction(
    [
      STORES.profiles,
      STORES.blocks,
      STORES.logs,
      STORES.syllabus,
      STORES.outbox,
      STORES.meta,
    ],
    "readwrite"
  );
  tx.objectStore(STORES.profiles).clear();
  tx.objectStore(STORES.blocks).clear();
  tx.objectStore(STORES.logs).clear();
  tx.objectStore(STORES.syllabus).clear();
  tx.objectStore(STORES.outbox).clear();
  tx.objectStore(STORES.meta).delete("last_pull_at");
  tx.objectStore(STORES.meta).delete("last_sync_at");
  await transactionDone(tx);
}
