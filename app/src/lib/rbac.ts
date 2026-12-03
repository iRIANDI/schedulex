/**
 * Professional SaaS RBAC (Role-Based Access Control) & Tier Entitlement Engine
 * Tailored for Kids (5-12), Teens (13-18), and Young Adults (19-35) upgrading skills in the AI Era.
 */

export type RbacRole = "member" | "mentor" | "moderator" | "super_admin";
export type PlanTier = "free" | "basic" | "pro" | "admin";

export type Permission =
  | "admin:access"
  | "admin:ai"
  | "admin:security"
  | "admin:seo"
  | "admin:branding"
  | "admin:quiz_bank"
  | "admin:payments"
  | "admin:rbac"
  | "admin:reset_schedule"
  | "quiz:play_arena"
  | "quiz:play_solo_basic"
  | "quiz:play_solo_pro"
  | "quiz:generate_ai"
  | "ai:mentor_crud"
  | "schedule:multi_profile"
  | "export:pdf_sheets";

export interface RoleDefinition {
  role: RbacRole;
  labelId: string;
  labelEn: string;
  badgeColor: string;
  descriptionId: string;
  descriptionEn: string;
  permissions: Permission[];
}

export const ROLE_DEFINITIONS: Record<RbacRole, RoleDefinition> = {
  member: {
    role: "member",
    labelId: "Anggota (Pembelajar)",
    labelEn: "Member (Learner)",
    badgeColor: "var(--phase-1-accent)",
    descriptionId: "Pengguna standar (Anak, Remaja, Dewasa Muda) dengan hak fitur sesuai paket SaaS aktif (Explorer / Scholar / Mastery Pro).",
    descriptionEn: "Standard learner account with feature entitlements governed by active SaaS tier (Explorer / Scholar / Mastery Pro).",
    permissions: ["quiz:play_arena", "ai:mentor_crud"],
  },
  mentor: {
    role: "mentor",
    labelId: "Mentor Kurikulum",
    labelEn: "Curriculum Mentor",
    badgeColor: "var(--phase-2-accent)",
    descriptionId: "Pengajar/Orang Tua/Coach yang berhak menyusun dan mengkurasi Bank Soal AI, Katalog Skill, dan memantau progres peserta.",
    descriptionEn: "Educator/Coach authorized to curate AI Question Banks, Skill Catalog items, and guide learners.",
    permissions: [
      "admin:access",
      "admin:quiz_bank",
      "quiz:play_arena",
      "quiz:play_solo_basic",
      "quiz:play_solo_pro",
      "quiz:generate_ai",
      "ai:mentor_crud",
      "schedule:multi_profile",
      "export:pdf_sheets",
    ],
  },
  moderator: {
    role: "moderator",
    labelId: "Moderator Operasional",
    labelEn: "Operations Moderator",
    badgeColor: "var(--phase-3-accent)",
    descriptionId: "Staf operasional untuk mengelola Bank Soal, SEO & GEO, katalog global, dan memantau transaksi & keamanan.",
    descriptionEn: "Operations staff managing Question Banks, SEO & GEO, global catalog, and reviewing orders & security logs.",
    permissions: [
      "admin:access",
      "admin:quiz_bank",
      "admin:seo",
      "admin:security",
      "admin:payments",
      "quiz:play_arena",
      "quiz:play_solo_basic",
      "quiz:play_solo_pro",
      "quiz:generate_ai",
      "ai:mentor_crud",
      "schedule:multi_profile",
      "export:pdf_sheets",
    ],
  },
  super_admin: {
    role: "super_admin",
    labelId: "Super Admin (Pemilik)",
    labelEn: "Super Admin (Owner)",
    badgeColor: "var(--phase-0-accent)",
    descriptionId: "Kendali penuh seluruh sistem: Model AI & API Key, Logo & Brand, Pembayaran Neriah Pro QRIS, RBAC, Keamanan, dan Reset Data.",
    descriptionEn: "Full system control: AI Models & API Keys, Brand Identity, Neriah Pro QRIS Payments, RBAC, Security, and Data Reset.",
    permissions: [
      "admin:access",
      "admin:ai",
      "admin:security",
      "admin:seo",
      "admin:branding",
      "admin:quiz_bank",
      "admin:payments",
      "admin:rbac",
      "admin:reset_schedule",
      "quiz:play_arena",
      "quiz:play_solo_basic",
      "quiz:play_solo_pro",
      "quiz:generate_ai",
      "ai:mentor_crud",
      "schedule:multi_profile",
      "export:pdf_sheets",
    ],
  },
};

export interface SaasTierSpec {
  id: "free" | "basic" | "pro";
  nameId: string;
  nameEn: string;
  taglineId: string;
  taglineEn: string;
  audienceId: string;
  audienceEn: string;
  popular?: boolean;
  defaultMonthlyIdr: number;
  defaultAnnualIdr: number;
  maxProfiles: number;
  dailyAiMessages: number; // Infinity for unlimited
  maxQuizLevel: number; // 1..10
  dailyAiQuizGenerations: number;
  canExportPdfSheets: boolean;
  maxLeagueDivisionId: string;
  maxLeagueDivisionEn: string;
  featuresId: string[];
  featuresEn: string[];
}

export const SAAS_TIERS: SaasTierSpec[] = [
  {
    id: "free",
    nameId: "Explorer (Gratis)",
    nameEn: "Explorer (Free)",
    taglineId: "Mulai bangun ritme belajar & coba 37 skill era AI tanpa kartu kredit.",
    taglineEn: "Build daily learning rhythm and explore 37 AI-era skills with zero friction.",
    audienceId: "Pelajar pemula & coba mandiri",
    audienceEn: "First-time learners & self-starters",
    defaultMonthlyIdr: 0,
    defaultAnnualIdr: 0,
    maxProfiles: 1,
    dailyAiMessages: 15,
    maxQuizLevel: 2,
    dailyAiQuizGenerations: 2,
    canExportPdfSheets: false,
    maxLeagueDivisionId: "Perunggu – Perak",
    maxLeagueDivisionEn: "Bronze – Silver",
    featuresId: [
      "1 Profil Pembelajar + Jadwal Dinamis Offline PWA",
      "Akses penuh Pohon Skill 37 Disiplin (Fase 0–6)",
      "Bank Soal Gratis Level 1–2 (Mode Arena Countdown & Latihan)",
      "15 pesan AI Mentor/hari + Pelindung Sabat Astronomis",
      "Papan Skor Liga Mingguan (Divisi Perunggu & Perak)",
    ],
    featuresEn: [
      "1 Learner Profile + Offline-First Dynamic Schedule PWA",
      "Full 37-Discipline Human Skill Tree (Phases 0–6)",
      "Free Question Bank Levels 1–2 (Countdown Arena & Solo Mode)",
      "15 AI Mentor chats/day + Astronomical Sabbath Guard",
      "Weekly League Scoreboard (Bronze & Silver Divisions)",
    ],
  },
  {
    id: "basic",
    nameId: "Scholar",
    nameEn: "Scholar",
    taglineId: "Untuk anak SD–SMA & remaja yang butuh disiplin terukur, latihan soal adaptif, dan laporan rapi.",
    taglineEn: "For K-12 students, parents & teens needing measurable mastery and crisp exports.",
    audienceId: "Anak SD–SMA, Remaja & Orang Tua",
    audienceEn: "K-12 Students, Teens & Parents",
    defaultMonthlyIdr: 49000,
    defaultAnnualIdr: 470000,
    maxProfiles: 3,
    dailyAiMessages: 120,
    maxQuizLevel: 5,
    dailyAiQuizGenerations: 15,
    canExportPdfSheets: true,
    maxLeagueDivisionId: "Hingga Berlian",
    maxLeagueDivisionEn: "Up to Diamond",
    featuresId: [
      "Hingga 3 Profil Pembelajar (kakak-adik / keluarga)",
      "Bank Soal AI Level 1–5 (Kurikulum TK, SD, SMP, SMA & Olimpiade Dasar)",
      "120 pesan AI Mentor/hari + Auto-CRUD Jadwal Cerdas",
      "Ekspor PDF Desainer, ICS Kalender & Google Sheets 2-Arah",
      "Liga Kompetitif hingga Divisi Berlian + Riwayat Skor Detail",
    ],
    featuresEn: [
      "Up to 3 Learner Profiles (siblings or multi-track)",
      "AI Question Bank Levels 1–5 (Pre-K through High School & Olympiad Prep)",
      "120 AI Mentor chats/day + Smart Schedule Auto-CRUD",
      "Designer PDF Export, Calendar ICS & 2-Way Google Sheets Bridge",
      "Competitive Leagues up to Diamond + Detailed Score History",
    ],
  },
  {
    id: "pro",
    nameId: "Mastery Pro",
    nameEn: "Mastery Pro",
    taglineId: "Akselerasi penuh untuk remaja berprestasi, mahasiswa, keluarga besar & profesional muda di era AI.",
    taglineEn: "Full acceleration for high-achieving teens, university students, families & AI-era young pros.",
    audienceId: "Mahasiswa, Profesional Muda & Keluarga",
    audienceEn: "University, Young Pros & Families",
    popular: true,
    defaultMonthlyIdr: 129000,
    defaultAnnualIdr: 1190000,
    maxProfiles: 99,
    dailyAiMessages: Infinity,
    maxQuizLevel: 10,
    dailyAiQuizGenerations: 200,
    canExportPdfSheets: true,
    maxLeagueDivisionId: "Master & Grandmaster",
    maxLeagueDivisionEn: "Master & Grandmaster",
    featuresId: [
      "Profil Pembelajar Tanpa Batas (Keluarga + Mentor + Grup)",
      "Semua Bank Soal Level 1–10 (TK → Kuliah → Karier & AI Mastery)",
      "AI Mentor & Generator Soal On-Demand Tanpa Batas Harian",
      "Akses penuh Liga Master & Grandmaster + Analitik Penguasaan Skill",
      "Prioritas Multi-Model AI Failover + Ekspor PDF & Google Sheets Penuh",
    ],
    featuresEn: [
      "Unlimited Learner Profiles (Family + Coaching + Multi-track)",
      "All Question Bank Levels 1–10 (Pre-K → University → AI-Era Career)",
      "Unlimited Daily AI Mentor & On-Demand AI Question Generator",
      "Full Master & Grandmaster League Access + Skill Mastery Analytics",
      "Priority Multi-Model AI Failover + Full PDF & Google Sheets Sync",
    ],
  },
];

export function normalizePlanTier(plan?: string | null): PlanTier {
  if (plan === "basic" || plan === "pro" || plan === "admin") return plan;
  return "free";
}

export function normalizeRbacRole(role?: string | null, plan?: string | null, isEnvAdmin = false): RbacRole {
  if (isEnvAdmin || plan === "admin" || role === "super_admin") return "super_admin";
  if (role === "moderator" || role === "mentor") return role;
  return "member";
}

export function hasPermission(
  role: RbacRole,
  plan: PlanTier,
  permission: Permission
): boolean {
  if (role === "super_admin" || plan === "admin") return true;
  if (ROLE_DEFINITIONS[role]?.permissions.includes(permission)) return true;

  // Plan-derived entitlements for regular members
  if (permission === "quiz:play_solo_basic" && (plan === "basic" || plan === "pro")) return true;
  if (permission === "quiz:play_solo_pro" && plan === "pro") return true;
  if (permission === "quiz:generate_ai" && (plan === "basic" || plan === "pro")) return true;
  if (permission === "schedule:multi_profile" && (plan === "basic" || plan === "pro")) return true;
  if (permission === "export:pdf_sheets" && (plan === "basic" || plan === "pro")) return true;

  return false;
}

export function getMaxQuizLevelForPlan(plan: PlanTier, role: RbacRole = "member"): number {
  if (role === "super_admin" || role === "moderator" || role === "mentor" || plan === "admin") {
    return 10;
  }
  if (plan === "pro") return 10;
  if (plan === "basic") return 5;
  return 2;
}

export function getRequiredPlanForLevel(level: number): "free" | "basic" | "pro" {
  if (level <= 2) return "free";
  if (level <= 5) return "basic";
  return "pro";
}

export function getMaxProfilesForPlan(plan: PlanTier, role: RbacRole = "member"): number {
  if (role === "super_admin" || plan === "admin" || plan === "pro") return 99;
  if (plan === "basic") return 3;
  return 1;
}

export function getDailyAiLimitForPlan(plan: PlanTier, role: RbacRole = "member"): number {
  if (role === "super_admin" || plan === "admin" || plan === "pro") return Infinity;
  if (plan === "basic") return 120;
  return 15;
}

export function formatIdr(amount: number): string {
  if (amount <= 0) return "Rp 0";
  return `Rp ${Math.round(amount).toLocaleString("id-ID")}`;
}
