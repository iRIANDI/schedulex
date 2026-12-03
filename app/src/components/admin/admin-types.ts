import type { RbacRole } from "@/lib/rbac";
import type { ScheduleCategory } from "@/types/schedule";

export interface AdminUserRow {
  id: string;
  username: string | null;
  email: string | null;
  plan: string;
  rbac_role?: RbacRole | null;
  created_at: string;
  last_active_at: string;
}

export interface AdminLearnerRow {
  id: string;
  user_id: string;
  display_name: string;
  birth_date: string;
  grade_label: string | null;
  city_name: string;
  sabbath_enabled: boolean;
  target_sleep_hours: number;
  updated_at: string;
}

export interface AdminCatalogRow {
  id: string;
  catalog_key: string;
  slug: string;
  title: string;
  summary: string;
  category: ScheduleCategory;
  phase: number;
  object_kind: string;
  min_age: number;
  max_age: number;
  default_duration_min: number;
  sabbath_allowed: boolean;
  tags: string[];
  search_keywords: string;
  updated_at: string;
}

export interface SeedTelemetryResult {
  mode: "ultimate" | "core_skill_tree" | "all";
  upserted: number;
  totalCatalogInDb: number;
  breakdownByCategory: Record<string, number>;
  durationMs: number;
}

export interface AdminOverviewResponse {
  adminEmail: string;
  stats: {
    accounts: number;
    learnerProfiles: number;
    activeScheduleBlocks: number;
    catalogObjects: number;
    syllabusProgressRows: number;
  };
  health: {
    supabaseConnected: boolean;
    serviceRoleConfigured: boolean;
    llmConfigured: boolean;
    readyAiProviders?: number;
    activePrimaryProvider?: string;
    activePrimaryModel?: string;
    appUrl: string;
    syncSecretConfigured: boolean;
  };
  users: {
    items: AdminUserRow[];
    hasMore: boolean;
    nextCursor: string | null;
  };
  learners: {
    items: AdminLearnerRow[];
    hasMore: boolean;
    nextCursor: string | null;
  };
  catalog: {
    items: AdminCatalogRow[];
    hasMore: boolean;
    nextCursor: string | null;
  };
}

export interface AdminOverviewQueryOpts {
  userCursor?: string | null;
  learnerCursor?: string | null;
  catalogCursor?: string | null;
  catalogSearch?: string;
  catalogCategory?: string;
  append?: boolean;
}

export type AdminTabKey =
  | "ai"
  | "branding"
  | "quiz"
  | "payments"
  | "users"
  | "security"
  | "seo"
  | "learners"
  | "catalog"
  | "reset";

export const ADMIN_CATALOG_CATEGORIES: ScheduleCategory[] = [
  "sports",
  "music",
  "math",
  "ai_tech",
  "communication",
  "finance_biz",
  "learning_meta",
  "wellness",
  "sabbath",
  "school",
  "play",
  "rest",
];

export const CORE_SKILL_TREE_COUNT = 776;
