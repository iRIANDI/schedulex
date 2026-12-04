export type AgeBandKey = "6-9" | "10-12" | "13-15" | "16-18" | "19+" | "all";

export interface AgeBandConfig {
  key: Exclude<AgeBandKey, "all">;
  label: string;
  gradeLabel: string;
  minAge: number;
  maxAge: number;
  bloomStage: string;
  recommendedSessionMin: number;
  focusGuidance: string;
}

export type CatalogObjectKind =
  | "skill"
  | "methodology"
  | "module"
  | "age_milestone"
  | "custom";

export type ScheduleCategory =
  | "math"
  | "music"
  | "sports"
  | "ai_tech"
  | "finance_biz"
  | "communication"
  | "learning_meta"
  | "wellness"
  | "school"
  | "sabbath"
  | "play"
  | "rest";

export interface ScheduleCatalogObject {
  /** 26-char Crockford Base32 ULID primary key */
  id: string;
  /** Stable canonical key for seeded skill-tree objects (e.g. "skill:00-learning-how-to-learn") */
  catalogKey?: string;
  slug: string;
  parentSkillSlug: string;
  phase: number;
  objectKind: CatalogObjectKind;
  title: string;
  /** Tier-1 native bilingual titles (Indonesian & English) for custom lessons & catalog entries */
  i18nTitles?: { id: string; en: string };
  summary: string;
  category: ScheduleCategory;
  minAge: number;
  maxAge: number;
  ageBandKey: AgeBandKey;
  defaultDurationMin: number;
  sabbathAllowed: boolean;
  tags: string[];
  /** Bilingual search keywords (ID + EN) indexed by PostgreSQL FTS and IndexedDB */
  searchKeywords?: string;
  /** Normalized search tokens indexed via IndexedDB multiEntry index */
  tokens: string[];
  /** Optional custom or explicitly parsed age-specific stage guidance */
  ageGuidance?: Partial<Record<Exclude<AgeBandKey, "all">, string>>;
  isCustom?: boolean;
  ownerUserId?: string | null;
  version: number;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface ResolvedCatalogObject extends ScheduleCatalogObject {
  activeAgeBand: AgeBandConfig;
  adaptedGuidance: string;
  nextAgePreview: string | null;
  recommendedDurationMin: number;
}

export interface SchoolWindowRule {
  dayOfWeek: number; // 0 = Monday .. 6 = Sunday
  enabled: boolean;
  startMin: number;
  endMin: number;
  label: string;
}

export type PreferredAiStyle = "socratic_mentor" | "coach_direct" | "playful_story";
export type LearnerGender = "male" | "female" | "prefer_not_to_say";

export interface LearnerProfile {
  /** 26-char ULID primary key */
  id: string;
  displayName: string;
  birthDate: string; // YYYY-MM-DD (used dynamically to compute current age)
  nationality?: string; // e.g. "Indonesia", "Singapore", "United States"
  gender?: LearnerGender;
  avatarColor?: string;
  gradeLabel?: string;
  bio?: string;
  longTermGoal?: string;
  preferredAiStyle?: PreferredAiStyle;
  timezone: string; // e.g. "Asia/Makassar"
  tzOffsetHours: number; // e.g. 8 for WITA
  cityName: string;
  latitude: number;
  longitude: number;
  sabbathEnabled: boolean;
  sabbathStartDow: number; // 4 = Friday
  sabbathEndDow: number; // 5 = Saturday
  sabbathBufferMin: number;
  targetSleepHours: number;
  googleSheetWebhookUrl?: string;
  googleSheetSyncToken?: string;
  schoolWindows: SchoolWindowRule[];
  version: number;
  updatedAt: string;
}

export type RecurrenceType = "weekly" | "once";

export type SabbathPolicy = "protect" | "worship_allowed" | "rest_allowed";

/**
 * Privacy-by-design location abstraction (UU PDP / UU No. 27/2022 compliant).
 * Never stores home street addresses or child GPS coordinates — only abstract venue mode + travel minutes.
 */
export type ActivityLocationMode = "home" | "onsite" | "online";

export interface TravelBufferConflict {
  blockId: string;
  previousBlockId: string;
  previousBlockTitle: string;
  requiredGapMin: number;
  actualGapMin: number;
  shortfallMin: number;
  travelStartMin: number;
  travelEndMin: number;
  reason: "departure_before" | "return_after";
}

export interface ScheduleBlock {
  /** 26-char ULID primary key */
  id: string;
  profileId: string;
  catalogObjectId?: string | null;
  skillSlug?: string | null;
  objectTitle: string;
  /** Tier-1 native bilingual titles (Indonesian & English) for seamless /id <-> /en switching */
  i18nTitles?: { id: string; en: string };
  category: ScheduleCategory;
  recurrenceType: RecurrenceType;
  dayOfWeek: number; // 0 = Monday .. 6 = Sunday
  specificDate?: string | null; // YYYY-MM-DD when recurrenceType === "once"
  startMin: number; // Minutes since 00:00
  endMin: number;
  modePreset: string; // "normal" | "exam" | "holiday" | custom
  isLocked: boolean;
  sabbathPolicy: SabbathPolicy;
  /** Abstract venue type ("home" | "onsite" | "online") — zero street address or GPS stored */
  locationMode?: ActivityLocationMode;
  /** Departure/prep travel buffer before block start (minutes, 0..90) */
  travelBeforeMin?: number;
  /** Return/transition travel buffer after block end (minutes, 0..90) */
  travelAfterMin?: number;
  notes: string;
  targetAgeBand?: AgeBandKey;
  completedDates: string[]; // YYYY-MM-DD dates marked complete
  version: number;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface ScheduleActivityLog {
  /** 26-char ULID primary key */
  id: string;
  profileId: string;
  blockId: string;
  catalogObjectId?: string | null;
  skillSlug?: string | null;
  objectTitle?: string;
  category?: ScheduleCategory;
  occurredDate: string; // YYYY-MM-DD
  durationMin: number;
  learnerAgeAtTime: number;
  notes: string;
  updatedAt: string;
}

export interface OutboxMutation {
  /** 26-char ULID primary key */
  clientMutationId: string;
  entityType: "profile" | "block" | "catalog" | "activity_log" | "syllabus";
  operation: "upsert" | "delete";
  entityId: string;
  payload: unknown;
  createdAt: string;
  retryCount: number;
  lastError?: string | null;
}

export interface SyllabusModuleItem {
  id: string;
  title: string;
  objective: string;
  estimatedMin: number;
  kind: "foundation" | "core" | "practice" | "milestone" | "custom";
}

export interface LearningReference {
  title: string;
  platform: "YouTube" | "Interactive" | "Book / Paper" | "Practice Lab";
  url: string;
  reason: string;
  ageFit: string;
}

export interface ActivityMindsetSupport {
  antiBoredomTips: string[];
  antiGiveUpPrompts: string[];
  motivationalInsight: string;
  reminderPrompt: string;
}

export interface ActivityBlueprint {
  blockId: string;
  skillSlug: string | null;
  title: string;
  ageBandLabel: string;
  targetSessionMin: number;
  targetWeeklySessions: number;
  targetMasteryWeeks: number;
  measurableTarget: string;
  modules: SyllabusModuleItem[];
  references: LearningReference[];
  mindset: ActivityMindsetSupport;
  prerequisites: string[];
  unlocks: string[];
}

export interface ActivitySyllabusProgress {
  /** 26-char ULID primary key */
  id: string;
  profileId: string;
  blockId: string;
  skillSlug?: string | null;
  checkedModuleIds: string[];
  customModules: SyllabusModuleItem[];
  targetMasteryWeeks: number;
  reminderEnabled: boolean;
  reminderMinutesBefore: number;
  notes: string;
  version: number;
  updatedAt: string;
}

export interface AiClientMutation {
  type:
    | "upsert_block"
    | "delete_block"
    | "update_profile"
    | "toggle_syllabus_module"
    | "add_syllabus_module";
  payload: Record<string, unknown>;
}

export interface AiFallbackAttemptTelemetry {
  provider: string;
  modelId: string;
  ok: boolean;
  latencyMs: number;
  error?: string;
}

export interface AiAssistantTelemetry {
  engine: "vercel-ai-sdk-v6" | "deterministic-offline-agent";
  providerUsed?: string;
  modelUsed?: string;
  fallbackAttempts?: AiFallbackAttemptTelemetry[];
  kbSkillsLoaded: number;
  cagHit: boolean;
  ragHits: Array<{ id: string; title: string; kind: string }>;
  kagContext: {
    focusSkill: string | null;
    prerequisites: string[];
    unlocks: string[];
  };
  toolsExecuted: Array<{ name: string; summary: string }>;
}

export interface SunsetWindow {
  fridayDate: string;
  saturdayDate: string;
  fridaySunsetMin: number;
  saturdaySunsetMin: number;
  prepStartMin: number;
}

export interface SabbathConflict {
  blockId: string;
  severity: "high" | "warn";
  reason: string;
  suggestedEndMin?: number;
  suggestedDayOfWeek?: number;
}

export interface CatalogSearchParams {
  query: string;
  age?: number | null;
  includeAllAges?: boolean;
  phase?: number | null;
  objectKind?: CatalogObjectKind | "all";
  category?: ScheduleCategory | "all";
  cursor?: string | null;
  limit?: number;
}

export interface CatalogSearchPage {
  items: ScheduleCatalogObject[];
  nextCursor: string | null;
  hasMore: boolean;
  totalMatchedEstimate: number;
  source: "indexeddb" | "memory" | "supabase" | "hybrid";
}

export interface ActivityLogCursorPage {
  items: ScheduleActivityLog[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface SelectedWizardSkill {
  catalog: ScheduleCatalogObject;
  /** Optional explicit day(s) of week (0=Mon..6=Sun) pinned by the learner/parent (e.g. Les Berenang on Sunday) */
  preferredDays?: number[];
  /** Optional explicit start time in minutes since midnight (e.g. 540 = 09:00) */
  preferredStartMin?: number;
  /** Optional explicit duration in minutes (e.g. 60, 90, 120) */
  durationMin?: number;
}
