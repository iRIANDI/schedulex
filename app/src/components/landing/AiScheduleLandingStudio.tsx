"use client";

import { useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  ChevronDown,
  Clock,
  Eye,
  FileCode2,
  FileText,
  Globe,
  Image as ImageIcon,
  Layers,
  Loader2,
  Network,
  ScanText,
  Search,
  Sparkles,
  Upload,
  User,
  Wand2,
  X,
} from "lucide-react";
import { calculateAgeYears, getAgeBandForAge } from "@/lib/age-progression";
import { CATEGORY_THEME, getCategoryCssVars } from "@/lib/category-theme";
import {
  MAX_OCR_IMAGE_BYTES,
  runImageOcrExtraction,
  SUPPORTED_IMAGE_EXTENSIONS,
  type ImageOcrResult,
} from "@/lib/image-ocr-engine";
import {
  SUPPORTED_DOCUMENT_EXTENSIONS,
  type MarkItDownResult,
} from "@/lib/markitdown-converter";
import { inferExactGradeForAge, localizeAgeBand } from "@/lib/schedule-i18n";
import { getSkillIndex, type SkillIndexEntry } from "@/lib/skills-index";
import { minutesToHHMM } from "@/lib/sunset-sabbath";
import { useStaggerEntrance } from "@/lib/motion";
import { ActionButton } from "@/components/ui/action-button";
import { notify } from "@/components/ui/toast";
import { useAuth } from "@/components/auth/auth-provider";
import { triggerLoginModal } from "@/components/auth/login-button";
import type { LearnerGender } from "@/types/schedule";
import type { GeneratedLandingPlan } from "@/types/landing-studio";

export const LANDING_STUDIO_DRAFT_KEY = "hst:landing-studio-draft:v1";

type LevelPackageId = "explorer" | "scholar" | "mastery";
type TimeWindowId = "morning" | "afternoon" | "evening" | "weekend";

interface StudioAttachment {
  id: string;
  filename: string;
  source: "markitdown" | "ocr";
  markdown: string;
  wordCount: number;
  badgeText: string;
  warnings: string[];
  previewOpen: boolean;
}

const COUNTRIES = [
  "Indonesia",
  "Singapore",
  "Malaysia",
  "Brunei",
  "Philippines",
  "Thailand",
  "Vietnam",
  "Australia",
  "New Zealand",
  "Japan",
  "South Korea",
  "Taiwan",
  "China",
  "India",
  "United States",
  "Canada",
  "United Kingdom",
  "Germany",
  "Netherlands",
  "France",
  "Switzerland",
  "United Arab Emirates",
  "Saudi Arabia",
  "Brazil",
  "Other / International",
] as const;

const PHASE_LABELS: Record<number, { id: string; en: string }> = {
  0: { id: "Meta-Belajar", en: "Meta-Learning" },
  1: { id: "K-12 Sekolah", en: "K-12 Core" },
  2: { id: "Universitas & AI", en: "University & AI" },
  3: { id: "Riset & Data", en: "Research & Data" },
  4: { id: "Karier & Profesi", en: "Career & Tracks" },
  5: { id: "Komunikasi & EQ", en: "Communication & EQ" },
  6: { id: "Kreativitas & Finansial", en: "Creativity & Finance" },
};

const DAY_NAMES_ID = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];
const DAY_NAMES_EN = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function recommendSkillsForAge(age: number): string[] {
  if (age <= 12) {
    return ["00-learning-how-to-learn", "01-k12-mathematics", "02-music-arts", "02-ai-ml-learning"];
  }
  if (age <= 18) {
    return ["00-learning-how-to-learn", "01-k12-sciences", "02-ai-ml-learning", "05-communication-skills"];
  }
  return ["02-ai-ml-learning", "03-data-analysis-stats", "04-tech-career", "06-financial-literacy"];
}

export function AiScheduleLandingStudio() {
  const locale = useLocale();
  const isId = locale === "id";
  const tSchedule = useTranslations("schedule");
  const router = useRouter();
  const { user } = useAuth();
  const containerRef = useRef<HTMLDivElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);
  const imgInputRef = useRef<HTMLInputElement>(null);
  const resultRef = useRef<HTMLElement>(null);

  useStaggerEntrance(containerRef, "[data-studio-reveal]", [], {
    staggerMs: 55,
    duration: 420,
    y: 12,
  });

  // Step 1 — Learner Profile Wizard state
  const [displayName, setDisplayName] = useState("");
  const [birthDate, setBirthDate] = useState("2015-05-12");
  const [nationality, setNationality] = useState("Indonesia");
  const [gender, setGender] = useState<LearnerGender>("prefer_not_to_say");

  // Step 2 — Multi-Skill Tree & Level Package state
  const [levelPackage, setLevelPackage] = useState<LevelPackageId>("scholar");
  const [selectedSlugs, setSelectedSlugs] = useState<string[]>([
    "00-learning-how-to-learn",
    "01-k12-mathematics",
    "02-ai-ml-learning",
  ]);
  const [phaseFilter, setPhaseFilter] = useState<number | "all">("all");
  const [skillQuery, setSkillQuery] = useState("");

  // Step 3 — Prompt, Weekly Hours & MarkItDown / OCR Attachments
  const [prompt, setPrompt] = useState("");
  const [weeklyHours, setWeeklyHours] = useState(6);
  const [preferredWindows, setPreferredWindows] = useState<TimeWindowId[]>([
    "afternoon",
    "weekend",
  ]);
  const [attachments, setAttachments] = useState<StudioAttachment[]>([]);
  const [dragging, setDragging] = useState(false);
  const [processingFile, setProcessingFile] = useState<{
    name: string;
    mode: "markitdown" | "ocr";
    progress: number;
    stage: string;
  } | null>(null);

  // Generation result state
  const [generating, setGenerating] = useState(false);
  const [generatedPlan, setGeneratedPlan] = useState<GeneratedLandingPlan | null>(null);
  const [resultTab, setResultTab] = useState<"syllabus" | "schedule">("syllabus");

  const computedAge = useMemo(() => calculateAgeYears(birthDate), [birthDate]);
  const ageBand = useMemo(() => getAgeBandForAge(computedAge), [computedAge]);
  const localizedBand = useMemo(
    () => localizeAgeBand(ageBand.key, locale),
    [ageBand.key, locale]
  );
  const exactGrade = useMemo(
    () => inferExactGradeForAge(computedAge, locale),
    [computedAge, locale]
  );

  const allSkills: SkillIndexEntry[] = useMemo(() => getSkillIndex(locale), [locale]);
  const filteredSkills = useMemo(() => {
    const q = skillQuery.trim().toLowerCase();
    return allSkills.filter((sk) => {
      if (phaseFilter !== "all" && sk.phase !== phaseFilter) return false;
      if (!q) return true;
      return (
        sk.title.toLowerCase().includes(q) ||
        sk.description.toLowerCase().includes(q) ||
        sk.slug.toLowerCase().includes(q)
      );
    });
  }, [allSkills, phaseFilter, skillQuery]);

  const toggleSkill = (slug: string) => {
    setSelectedSlugs((prev) => {
      if (prev.includes(slug)) return prev.filter((s) => s !== slug);
      if (prev.length >= 12) {
        notify.info(isId ? "Maksimal 12 skill dipilih sekaligus." : "Up to 12 skills can be selected at once.");
        return prev;
      }
      return [...prev, slug];
    });
  };

  const toggleTimeWindow = (win: TimeWindowId) => {
    setPreferredWindows((prev) => {
      if (prev.includes(win)) {
        return prev.length > 1 ? prev.filter((w) => w !== win) : prev;
      }
      return [...prev, win];
    });
  };

  const handleFilesSelected = async (files: FileList | File[]) => {
    const list = Array.from(files);
    for (const file of list) {
      if (attachments.length >= 5) {
        notify.info(isId ? "Maksimal 5 file lampiran." : "Maximum 5 attachments reached.");
        break;
      }

      const lower = file.name.toLowerCase();
      const isImage = SUPPORTED_IMAGE_EXTENSIONS.some((ext) => lower.endsWith(ext));
      const isDoc = SUPPORTED_DOCUMENT_EXTENSIONS.some((ext) => lower.endsWith(ext));

      if (isImage) {
        if (file.size > MAX_OCR_IMAGE_BYTES) {
          notify.error(
            isId
              ? `${file.name} melebihi batas 5MB untuk OCR.`
              : `${file.name} exceeds the 5MB OCR image limit.`
          );
          continue;
        }
        setProcessingFile({
          name: file.name,
          mode: "ocr",
          progress: 10,
          stage: isId ? "Pra-proses kontras & resolusi..." : "Preprocessing contrast & DPI...",
        });
        try {
          const ocr: ImageOcrResult = await runImageOcrExtraction(file, (pct, stage) => {
            const stageLabel =
              stage === "preprocessing"
                ? isId
                  ? "Pra-proses kontras & DPI..."
                  : "Preprocessing contrast & DPI..."
                : stage === "loading_ocr"
                  ? isId
                    ? "Memuat mesin Tesseract OCR (ID+EN)..."
                    : "Loading Tesseract OCR (ID+EN)..."
                  : stage === "multi_pass"
                    ? isId
                      ? "Multi-pass Otsu & PSM-6..."
                      : "Running multi-pass Otsu & PSM-6..."
                    : isId
                      ? "Mengekstrak teks dari gambar..."
                      : "Extracting text from image...";
            setProcessingFile({ name: file.name, mode: "ocr", progress: pct, stage: stageLabel });
          });

          if (!ocr.success || !ocr.extracted_text.trim()) {
            notify.error(
              ocr.warnings[0] ||
                (isId
                  ? `Tidak ada teks terbaca di ${file.name}.`
                  : `No readable text detected in ${file.name}.`)
            );
            continue;
          }

          const confLabel =
            ocr.confidence === "high"
              ? isId
                ? "Akurasi Tinggi"
                : "High Conf."
              : ocr.confidence === "medium"
                ? isId
                  ? "Akurasi Sedang"
                  : "Medium Conf."
                : isId
                  ? "Akurasi Rendah"
                  : "Low Conf.";

          const wordCount = ocr.extracted_text.split(/\s+/).filter(Boolean).length;
          setAttachments((prev) => [
            ...prev,
            {
              id: `ocr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              filename: file.name,
              source: "ocr",
              markdown: ocr.markdown,
              wordCount,
              badgeText: `OCR · ${confLabel} (${Math.round(ocr.average_confidence)}%)`,
              warnings: ocr.warnings,
              previewOpen: false,
            },
          ]);
          notify.created(
            isId
              ? `OCR selesai: ${file.name} (${wordCount} kata → Markdown)`
              : `OCR complete: ${file.name} (${wordCount} words → Markdown)`
          );
        } catch (err) {
          notify.error(err instanceof Error ? err.message : "OCR failed");
        } finally {
          setProcessingFile(null);
        }
      } else if (isDoc) {
        setProcessingFile({
          name: file.name,
          mode: "markitdown",
          progress: 35,
          stage: isId
            ? "Mengonversi dokumen ke Markdown (MarkItDown)..."
            : "Converting document to Markdown (MarkItDown)...",
        });
        try {
          const fd = new FormData();
          fd.append("file", file);
          const res = await fetch("/api/convert/document", {
            method: "POST",
            body: fd,
          });
          const data = (await res.json()) as MarkItDownResult & { error?: string };
          if (!res.ok || !data.ok) {
            notify.error(
              data.error ||
                data.warnings?.[0] ||
                (isId ? `Gagal mengonversi ${file.name}.` : `Failed to convert ${file.name}.`)
            );
            continue;
          }
          setAttachments((prev) => [
            ...prev,
            {
              id: `md-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              filename: data.filename,
              source: "markitdown",
              markdown: data.markdown,
              wordCount: data.stats.wordCount,
              badgeText: isId
                ? `MarkItDown · Hemat ${data.stats.tokenSavingsPct}% token`
                : `MarkItDown · Saves ${data.stats.tokenSavingsPct}% tokens`,
              warnings: data.warnings,
              previewOpen: false,
            },
          ]);
          notify.created(
            isId
              ? `${file.name} dikonversi ke Markdown (${data.stats.wordCount} kata, hemat ${data.stats.tokenSavingsPct}% token AI)`
              : `${file.name} converted to Markdown (${data.stats.wordCount} words, saves ${data.stats.tokenSavingsPct}% AI tokens)`
          );
        } catch {
          notify.error(
            isId ? "Gagal mengonversi dokumen." : "Document conversion failed."
          );
        } finally {
          setProcessingFile(null);
        }
      } else {
        notify.error(
          isId
            ? `Format ${file.name} belum didukung. Gunakan dokumen (PDF, DOCX, PPTX, XLSX, CSV, HTML, MD, TXT) atau gambar (JPG, PNG, WEBP).`
            : `Unsupported file ${file.name}. Use documents (PDF, DOCX, PPTX, XLSX, CSV, HTML, MD, TXT) or images (JPG, PNG, WEBP).`
        );
      }
    }
  };

  const handleGeneratePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedSlugs.length === 0 && !prompt.trim() && attachments.length === 0) {
      notify.error(
        isId
          ? "Pilih minimal 1 skill, tuliskan ide belajar, atau unggah dokumen/gambar terlebih dahulu."
          : "Pick at least 1 skill, write a learning idea, or attach a document/image first."
      );
      return;
    }
    setGenerating(true);
    try {
      const res = await fetch("/api/landing/generate-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: displayName.trim(),
          birthDate,
          nationality,
          gender,
          selectedSkillSlugs: selectedSlugs,
          levelPackage,
          weeklyHours,
          preferredWindows,
          prompt: prompt.trim(),
          attachments: attachments.map((a) => ({
            filename: a.filename,
            source: a.source,
            markdown: a.markdown,
          })),
          locale: isId ? "id" : "en",
        }),
      });
      const json = (await res.json()) as GeneratedLandingPlan & { error?: string };
      if (!res.ok || !json.syllabus) {
        notify.error(json.error || (isId ? "Gagal menyusun silabus & jadwal." : "Failed to generate plan."));
        return;
      }
      setGeneratedPlan(json);
      setResultTab("syllabus");
      notify.created(
        isId
          ? "Silabus & jadwal mingguan siap ditinjau!"
          : "Syllabus & weekly schedule ready to review!"
      );
      window.setTimeout(() => {
        resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 120);
    } catch {
      notify.error(isId ? "Koneksi terputus, silakan coba lagi." : "Network error, please try again.");
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveAndOpenWorkspace = () => {
    if (!generatedPlan) return;
    try {
      window.localStorage.setItem(
        LANDING_STUDIO_DRAFT_KEY,
        JSON.stringify({
          createdAt: new Date().toISOString(),
          profile: {
            displayName: displayName.trim() || (isId ? "Pelajar Baru" : "New Learner"),
            birthDate,
            nationality,
            gender,
          },
          plan: generatedPlan,
        })
      );
    } catch {
      /* ignore storage errors */
    }
    if (!user) {
      notify.info(
        isId
          ? "Draft silabus & jadwal disimpan sementara. Masuk agar tersinkron ke cloud."
          : "Draft syllabus & schedule saved locally. Sign in to sync to cloud."
      );
      triggerLoginModal();
      return;
    }
    router.push("/schedule");
  };

  const levelPackages: Array<{
    id: LevelPackageId;
    title: string;
    range: string;
    desc: string;
    accentVar: string;
    tintVar: string;
    borderVar: string;
  }> = [
    {
      id: "explorer",
      title: "Explorer",
      range: "Level 1–2",
      desc: isId
        ? "Fondasi inti, pengenalan konsep, dan kebiasaan belajar ringan."
        : "Core foundations, gentle concept onboarding, and starter habits.",
      accentVar: "var(--phase-1-accent)",
      tintVar: "var(--phase-1-tint)",
      borderVar: "var(--phase-1-border)",
    },
    {
      id: "scholar",
      title: "Scholar",
      range: "Level 1–5",
      desc: isId
        ? "Kurikulum progresif, latihan terpandu, kuis adaptif, & proyek mini."
        : "Progressive curriculum, guided drills, adaptive quizzes & mini projects.",
      accentVar: "var(--phase-0-accent)",
      tintVar: "var(--phase-0-tint)",
      borderVar: "var(--phase-0-border)",
    },
    {
      id: "mastery",
      title: "Mastery Pro",
      range: "Level 1–10",
      desc: isId
        ? "Kedalaman penuh hingga olimpiade, riset universitas, & karier era AI."
        : "Full depth up to olympiad, university research, and AI-era career mastery.",
      accentVar: "var(--phase-2-accent)",
      tintVar: "var(--phase-2-tint)",
      borderVar: "var(--phase-2-border)",
    },
  ];

  const promptPresets = isId
    ? [
        {
          label: "Anak SD (Matematika + Piano + AI)",
          text: "Anak saya ingin menguasai logika Matematika dasar, latihan Piano rutin 30 menit, dan pengenalan AI seru selama 6 jam per minggu di sore hari.",
        },
        {
          label: "Remaja SMP/SMA (Sains + Coding + Bahasa)",
          text: "Saya ingin persiapan olimpiade Sains, belajar Python & AI builder, serta meningkatkan speaking Bahasa Inggris 8 jam seminggu setiap sore dan akhir pekan.",
        },
        {
          label: "Mahasiswa / Karier (AI + Data + Finansial)",
          text: "Susun silabus intensif AI/ML praktis, analisis data statistik, dan literasi keuangan pribadi 10 jam per minggu di malam hari dan akhir pekan.",
        },
      ]
    : [
        {
          label: "Kids (Math + Piano + AI)",
          text: "Build a fun 6-hour/week afternoon plan combining elementary Math logic, 30-min Piano drills, and age-safe AI literacy.",
        },
        {
          label: "Teens (STEM + Coding + Languages)",
          text: "Prepare an 8-hour/week afternoon & weekend roadmap for Science olympiads, Python AI building, and English speaking confidence.",
        },
        {
          label: "University / Career (AI + Data + Finance)",
          text: "Design a 10-hour/week evening & weekend mastery syllabus for practical AI/ML, data statistics, and personal financial strategy.",
        },
      ];

  const dayNames = isId ? DAY_NAMES_ID : DAY_NAMES_EN;

  return (
    <div
      ref={containerRef}
      className="mx-auto max-w-[1160px] space-y-8 px-4 py-7 pb-24 sm:px-6 sm:py-10 md:pb-14"
    >
      {/* Editorial Hero Header — Clear Value Prop Without Any Cluttered Pre-Filled Table */}
      <section
        data-studio-reveal
        data-landing-hero
        className="flex flex-col justify-between gap-5 lg:flex-row lg:items-end"
      >
        <div className="max-w-2xl space-y-3">
          <h1 className="text-2xl font-extrabold tracking-[-0.03em] text-foreground sm:text-4xl">
            {isId
              ? "Rancang Silabus & Jadwal Belajar Personal dari Pohon Skill Era AI"
              : "Turn Any Learning Idea & Skill Tree Track into a Personal Syllabus and Schedule"}
          </h1>
          <p className="max-w-[65ch] text-sm leading-relaxed text-muted-foreground sm:text-base">
            {isId
              ? "Pilih beberapa disiplin dari 37 Pohon Skill dan paket levelnya, atur profil usia Anda, lalu tulis ide belajar atau unggah dokumen/foto catatan — AI menyusun silabus adaptif dan jadwal mingguan siap pakai."
              : "Pick multiple disciplines from our 37-skill tree and target level package, set your learner profile, and enter your idea or attach notes/images — AI converts it into a ready-to-run syllabus and weekly schedule."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/schedule"
            className="inline-flex items-center gap-2 rounded-[9px] border border-border bg-[var(--node-surface)] px-3.5 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
          >
            <CalendarDays className="h-3.5 w-3.5 text-[var(--phase-1-accent)]" aria-hidden="true" />
            <span>{isId ? "Buka Ruang Jadwal" : "Open Schedule Workspace"}</span>
            <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
          </Link>
          <Link
            href="/tree"
            className="inline-flex items-center gap-2 rounded-[9px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] px-3.5 py-2 text-xs font-semibold text-[var(--phase-0-accent)] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-ring"
          >
            <Network className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isId ? "Lihat 37 Pohon Skill" : "Explore 37-Skill Tree"}</span>
          </Link>
        </div>
      </section>

      {/* Unified Interactive Studio Form */}
      <form onSubmit={handleGeneratePlan} className="space-y-6">
        {/* Step 1 — Learner Profile Wizard (Birth Date -> Age Adaptation, Nationality, Gender) */}
        <section
          data-studio-reveal
          data-landing-profile-wizard
          className="rounded-[14px] border border-[var(--node-border)] bg-[var(--node-surface)] p-4 sm:p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3.5">
            <div className="flex items-start gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border border-[var(--phase-1-border)] bg-[var(--phase-1-tint)] text-[var(--phase-1-accent)]">
                <User className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-foreground sm:text-base">
                  {isId ? "Profil Pelajar & Kalibrasi Usia" : "Learner Profile & Age Calibration"}
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {isId
                    ? "Tanggal lahir otomatis menghitung umur dan menyesuaikan tingkat materi, durasi sesi, dan kurikulum."
                    : "Birth date automatically calculates exact age to adapt syllabus depth, session length, and curriculum."}
                </p>
              </div>
            </div>

            {/* Live Computed Age & Stage Chip */}
            <div
              data-computed-age-badge
              className="inline-flex flex-wrap items-center gap-1.5 rounded-[8px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] px-3 py-1.5 text-xs font-semibold text-[var(--phase-0-accent)]"
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="tabular-nums">
                {isId
                  ? `Umur ${computedAge} thn (${exactGrade})`
                  : `Age ${computedAge} (${exactGrade})`}
              </span>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label
                htmlFor="studio-display-name"
                className="mb-1.5 block text-xs font-semibold text-foreground"
              >
                {isId ? "Nama Pelajar (opsional)" : "Learner Name (optional)"}
              </label>
              <input
                id="studio-display-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={isId ? "Contoh: Nadia / Maverick" : "e.g. Nadia / Alex"}
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 text-xs text-foreground outline-none transition-colors focus:border-[var(--phase-0-accent)] focus-visible:outline-2 focus-visible:outline-ring"
              />
            </div>

            <div>
              <label
                htmlFor="studio-birth-date"
                className="mb-1.5 block text-xs font-semibold text-foreground"
              >
                {isId ? "Tanggal Lahir" : "Date of Birth"}
              </label>
              <input
                id="studio-birth-date"
                data-landing-birthdate
                type="date"
                required
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="w-full rounded-[8px] border border-border bg-background px-3 py-2 text-xs text-foreground outline-none transition-colors focus:border-[var(--phase-0-accent)] focus-visible:outline-2 focus-visible:outline-ring"
              />
            </div>

            <div>
              <label
                htmlFor="studio-nationality"
                className="mb-1.5 flex items-center gap-1 text-xs font-semibold text-foreground"
              >
                <Globe className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                <span>{isId ? "Warga Negara" : "Nationality"}</span>
              </label>
              <select
                id="studio-nationality"
                data-landing-nationality
                value={nationality}
                onChange={(e) => setNationality(e.target.value)}
                className="w-full rounded-[8px] border border-border bg-background px-2.5 py-2 text-xs text-foreground outline-none transition-colors focus:border-[var(--phase-0-accent)] focus-visible:outline-2 focus-visible:outline-ring"
              >
                {COUNTRIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-semibold text-foreground">
                {isId ? "Jenis Kelamin" : "Gender"}
              </span>
              <div
                role="radiogroup"
                aria-label={isId ? "Jenis Kelamin" : "Gender"}
                className="grid grid-cols-3 gap-1 rounded-[8px] border border-border bg-secondary/45 p-1"
              >
                {(
                  [
                    { id: "male", labelId: "Laki-laki", labelEn: "Male" },
                    { id: "female", labelId: "Perempuan", labelEn: "Female" },
                    { id: "prefer_not_to_say", labelId: "Lainnya", labelEn: "Private" },
                  ] as const
                ).map((g) => {
                  const active = gender === g.id;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setGender(g.id)}
                      className={`cursor-pointer truncate rounded-[6px] px-2 py-1.5 text-[11px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
                        active
                          ? "bg-[var(--node-surface)] text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {isId ? g.labelId : g.labelEn}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <p className="mt-3 text-[11.5px] text-muted-foreground">
            <span className="font-semibold text-foreground">{localizedBand.bloomStage}:</span>{" "}
            {localizedBand.focusGuidance}
          </p>
        </section>

        {/* Step 2 — Multi-Select Skill Tree + Level Packages */}
        <section
          data-studio-reveal
          data-landing-skill-picker
          className="rounded-[14px] border border-[var(--node-border)] bg-[var(--node-surface)] p-4 sm:p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3.5">
            <div className="flex items-start gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)]">
                <Layers className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-foreground sm:text-base">
                  {isId
                    ? "Pilih Multi-Skill Pohon Ilmu & Paket Level"
                    : "Multi-Select Skill Tree & Level Package"}
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {isId
                    ? "Pilih beberapa disiplin dari 37 skill kurikulum kami dan tentukan kedalaman level yang ingin dicapai."
                    : "Choose multiple disciplines across our 37-skill curriculum and pick your target mastery level."}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                const rec = recommendSkillsForAge(computedAge);
                setSelectedSlugs(rec);
                notify.info(
                  isId
                    ? `${rec.length} skill rekomendasi untuk umur ${computedAge} thn dipilih.`
                    : `${rec.length} age-matched skills selected for age ${computedAge}.`
                );
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] px-3 py-1.5 text-[11.5px] font-semibold text-[var(--phase-0-accent)] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-ring"
            >
              <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {isId
                  ? `Pilihkan Otomatis (Umur ${computedAge} thn)`
                  : `Auto-Pick for Age ${computedAge}`}
              </span>
            </button>
          </div>

          {/* Level Package Selector */}
          <div
            role="radiogroup"
            aria-label={isId ? "Pilih Paket Level" : "Choose Level Package"}
            className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3"
          >
            {levelPackages.map((pkg) => {
              const selected = levelPackage === pkg.id;
              return (
                <button
                  key={pkg.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  data-level-package={pkg.id}
                  onClick={() => setLevelPackage(pkg.id)}
                  className={`flex cursor-pointer flex-col items-start rounded-[10px] border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
                    selected
                      ? "bg-background shadow-xs"
                      : "border-border bg-secondary/25 hover:bg-secondary/50"
                  }`}
                  style={
                    selected
                      ? {
                          borderColor: pkg.accentVar,
                          backgroundColor: pkg.tintVar,
                        }
                      : undefined
                  }
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-xs font-bold text-foreground">{pkg.title}</span>
                    <span
                      className="rounded-[5px] border px-1.5 py-0.5 font-mono text-[10px] font-bold"
                      style={{
                        borderColor: pkg.borderVar,
                        color: pkg.accentVar,
                        backgroundColor: "var(--node-surface)",
                      }}
                    >
                      {pkg.range}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
                    {pkg.desc}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Skill Tree Phase Filter & Search */}
          <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => setPhaseFilter("all")}
                className={`shrink-0 cursor-pointer rounded-[7px] border px-2.5 py-1 text-[11px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
                  phaseFilter === "all"
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-muted-foreground hover:text-foreground"
                }`}
              >
                {isId ? `Semua (${allSkills.length})` : `All (${allSkills.length})`}
              </button>
              {Object.entries(PHASE_LABELS).map(([k, labels]) => {
                const phaseNum = Number(k);
                const active = phaseFilter === phaseNum;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setPhaseFilter(phaseNum)}
                    className={`shrink-0 cursor-pointer rounded-[7px] border px-2.5 py-1 text-[11px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {isId ? labels.id : labels.en}
                  </button>
                );
              })}
            </div>

            <div className="relative w-full sm:w-56">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="search"
                value={skillQuery}
                onChange={(e) => setSkillQuery(e.target.value)}
                placeholder={isId ? "Cari skill..." : "Search skills..."}
                aria-label={isId ? "Cari daftar skill" : "Search skill list"}
                className="w-full rounded-[8px] border border-border bg-background py-1.5 pl-8 pr-3 text-xs text-foreground outline-none focus:border-[var(--phase-0-accent)] focus-visible:outline-2 focus-visible:outline-ring"
              />
            </div>
          </div>

          {/* Multi-Select Skill Grid */}
          <div className="mt-3 max-h-[250px] overflow-y-auto pr-1">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {filteredSkills.map((sk) => {
                const checked = selectedSlugs.includes(sk.slug);
                return (
                  <button
                    key={sk.slug}
                    type="button"
                    aria-pressed={checked}
                    data-skill-option={sk.slug}
                    onClick={() => toggleSkill(sk.slug)}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-[9px] border p-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
                      checked
                        ? "border-[var(--phase-0-accent)] bg-[var(--phase-0-tint)]"
                        : "border-border bg-background hover:bg-secondary/45"
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border ${
                        checked
                          ? "border-[var(--phase-0-accent)] bg-[var(--phase-0-accent)] text-[var(--phase-on-accent)]"
                          : "border-border bg-[var(--node-surface)]"
                      }`}
                    >
                      {checked && <Check className="h-3 w-3" strokeWidth={2.5} aria-hidden="true" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-bold text-foreground">
                        {sk.title}
                      </span>
                      <span className="mt-0.5 line-clamp-1 block text-[11px] text-muted-foreground">
                        {isId ? PHASE_LABELS[sk.phase]?.id : PHASE_LABELS[sk.phase]?.en}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Skills Counter Strip */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-xs">
            <span className="font-semibold text-foreground" data-selected-skills-count>
              {isId
                ? `${selectedSlugs.length} skill dipilih dari ${allSkills.length} disiplin Pohon Skill`
                : `${selectedSlugs.length} selected from ${allSkills.length} Skill Tree disciplines`}
            </span>
            {selectedSlugs.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedSlugs([])}
                className="cursor-pointer text-[11px] font-medium text-muted-foreground hover:text-foreground"
              >
                {isId ? "Kosongkan pilihan" : "Clear selection"}
              </button>
            )}
          </div>
        </section>

        {/* Step 3 — Prompt Idea Composer + Weekly Hours + Built-in MarkItDown & Image OCR */}
        <section
          data-studio-reveal
          data-landing-prompt-studio
          className="rounded-[14px] border border-[var(--node-border)] bg-[var(--node-surface)] p-4 sm:p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3.5">
            <div className="flex items-start gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] text-[var(--phase-2-accent)]">
                <BookOpen className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-foreground sm:text-base">
                  {isId
                    ? "Ide Belajar, Target Jam/Minggu & Impor Dokumen / Foto Catatan"
                    : "Learning Prompt, Weekly Hours & MarkItDown / OCR Attachments"}
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {isId
                    ? "Dokumen (PDF, Word, PPT, Excel, CSV, HTML) otomatis dikonversi ke Markdown oleh MarkItDown & gambar diekstrak lewat Tesseract OCR lokal — AI cukup baca teks Markdown super hemat token."
                    : "Documents (PDF, DOCX, PPTX, XLSX, CSV, HTML) auto-convert to Markdown via MarkItDown & images extract via local Tesseract OCR — AI reads clean Markdown only to save tokens."}
                </p>
              </div>
            </div>
          </div>

          {/* Prompt Textarea + 1-Tap Examples */}
          <div className="mt-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="studio-prompt" className="text-xs font-semibold text-foreground">
                {isId ? "Apa yang ingin Anda pelajari & capai?" : "What do you want to learn and achieve?"}
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                {promptPresets.map((ex) => (
                  <button
                    key={ex.label}
                    type="button"
                    onClick={() => setPrompt(ex.text)}
                    className="cursor-pointer rounded-[6px] border border-border bg-secondary/50 px-2 py-0.5 text-[10.5px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    {ex.label}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              id="studio-prompt"
              data-landing-prompt
              rows={4}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={
                isId
                  ? "Contoh: Saya ingin belajar Matematika olimpiade, dasar coding AI, dan latihan piano 6 jam seminggu setiap sore jam 15:30 dan Sabtu pagi. Fokus ke latihan soal bertahap..."
                  : "Example: I want to study olympiad Math, practical AI coding, and piano 6 hours per week on weekday afternoons and Saturday morning..."
              }
              className="w-full rounded-[10px] border border-border bg-background p-3.5 text-sm leading-relaxed text-foreground outline-none transition-colors focus:border-[var(--phase-0-accent)] focus-visible:outline-2 focus-visible:outline-ring"
            />
          </div>

          {/* MarkItDown Document & Image OCR Importer Bar */}
          <div
            data-attachment-dropzone
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (e.dataTransfer.files?.length) {
                void handleFilesSelected(e.dataTransfer.files);
              }
            }}
            className={`mt-3 rounded-[10px] border border-dashed p-3.5 transition-colors ${
              dragging
                ? "border-[var(--phase-0-accent)] bg-[var(--phase-0-tint)]"
                : "border-border bg-secondary/20"
            }`}
          >
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div className="flex items-start gap-2.5">
                <Upload className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div>
                  <p className="text-xs font-semibold text-foreground">
                    {isId
                      ? "Lampirkan Silabus / Catatan (Konversi Otomatis Tanpa Token AI)"
                      : "Attach Syllabus / Notes (Auto-Converted Before AI — Zero Raw-File Token Cost)"}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {isId
                      ? "Dokumen → MarkItDown (.pdf, .docx, .pptx, .xlsx, .csv, .html, .md, .txt) | Gambar → Tesseract OCR (.jpg, .png, .webp)"
                      : "Docs → MarkItDown (.pdf, .docx, .pptx, .xlsx, .csv, .html, .md, .txt) | Images → Tesseract OCR (.jpg, .png, .webp)"}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-import-doc-btn
                  disabled={Boolean(processingFile)}
                  onClick={() => docInputRef.current?.click()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] border border-[var(--phase-1-border)] bg-[var(--phase-1-tint)] px-3 py-1.5 text-xs font-semibold text-[var(--phase-1-accent)] transition-opacity hover:opacity-90 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isId ? "Impor Dokumen → MD" : "Import Doc → MD"}</span>
                </button>
                <button
                  type="button"
                  data-import-ocr-btn
                  disabled={Boolean(processingFile)}
                  onClick={() => imgInputRef.current?.click()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] px-3 py-1.5 text-xs font-semibold text-[var(--phase-2-accent)] transition-opacity hover:opacity-90 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <ScanText className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isId ? "Scan Gambar (OCR)" : "Scan Image (OCR)"}</span>
                </button>
              </div>
            </div>

            <input
              ref={docInputRef}
              type="file"
              accept={SUPPORTED_DOCUMENT_EXTENSIONS.join(",")}
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  void handleFilesSelected(e.target.files);
                  e.target.value = "";
                }
              }}
            />
            <input
              ref={imgInputRef}
              type="file"
              accept={SUPPORTED_IMAGE_EXTENSIONS.join(",")}
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  void handleFilesSelected(e.target.files);
                  e.target.value = "";
                }
              }}
            />

            {/* Active Processing Progress */}
            {processingFile && (
              <div className="mt-3 rounded-[8px] border border-border bg-[var(--node-surface)] p-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-2 font-semibold text-foreground">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--phase-0-accent)]" aria-hidden="true" />
                    <span className="truncate">{processingFile.name}</span>
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                    {processingFile.progress}%
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">{processingFile.stage}</p>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-border">
                  <div
                    className="today-path-fill h-full w-full origin-left rounded-full bg-[var(--phase-0-accent)]"
                    style={{ transform: `scaleX(${Math.max(0.05, processingFile.progress / 100)})` }}
                  />
                </div>
              </div>
            )}

            {/* Converted Markdown Attachments List */}
            {attachments.length > 0 && (
              <div className="mt-3 space-y-2">
                {attachments.map((att) => (
                  <div
                    key={att.id}
                    data-converted-attachment
                    className="rounded-[8px] border border-border bg-[var(--node-surface)] p-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        {att.source === "ocr" ? (
                          <ImageIcon className="h-4 w-4 shrink-0 text-[var(--phase-2-accent)]" aria-hidden="true" />
                        ) : (
                          <FileText className="h-4 w-4 shrink-0 text-[var(--phase-1-accent)]" aria-hidden="true" />
                        )}
                        <span className="truncate text-xs font-semibold text-foreground">
                          {att.filename}
                        </span>
                        <span className="rounded-[5px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--phase-2-accent)]">
                          {att.badgeText}
                        </span>
                        <span className="font-mono text-[10.5px] tabular-nums text-muted-foreground">
                          {att.wordCount} {isId ? "kata" : "words"}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setAttachments((prev) =>
                              prev.map((x) =>
                                x.id === att.id ? { ...x, previewOpen: !x.previewOpen } : x
                              )
                            )
                          }
                          className="inline-flex cursor-pointer items-center gap-1 rounded-[6px] border border-border bg-secondary px-2 py-1 text-[10.5px] font-semibold text-foreground hover:bg-accent"
                        >
                          <Eye className="h-3 w-3" aria-hidden="true" />
                          <span>{isId ? "Markdown" : "Markdown"}</span>
                          <ChevronDown
                            className={`h-3 w-3 transition-transform ${
                              att.previewOpen ? "rotate-180" : ""
                            }`}
                            aria-hidden="true"
                          />
                        </button>
                        <button
                          type="button"
                          aria-label={isId ? `Hapus ${att.filename}` : `Remove ${att.filename}`}
                          onClick={() =>
                            setAttachments((prev) => prev.filter((x) => x.id !== att.id))
                          }
                          className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-[6px] text-muted-foreground hover:bg-accent hover:text-foreground"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {att.previewOpen && (
                      <pre className="mt-2 max-h-44 overflow-auto rounded-[6px] border border-border bg-background p-2.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-foreground">
                        {att.markdown}
                      </pre>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Weekly Hours & Preferred Time Windows */}
          <div className="mt-4 grid grid-cols-1 gap-4 border-t border-border pt-4 lg:grid-cols-12 lg:items-center">
            <div className="space-y-2 lg:col-span-6">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                  <Clock className="h-3.5 w-3.5 text-[var(--phase-0-accent)]" aria-hidden="true" />
                  <span>{isId ? "Target Jam Belajar per Minggu" : "Weekly Study Commitment"}</span>
                </span>
                <span className="font-mono text-sm font-bold tabular-nums text-[var(--phase-0-accent)]">
                  {weeklyHours} {isId ? "jam / minggu" : "hours / week"}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min={1}
                  max={25}
                  value={weeklyHours}
                  onChange={(e) => setWeeklyHours(Number(e.target.value))}
                  aria-label={isId ? "Target jam per minggu" : "Weekly study hours"}
                  className="flex-1 accent-[var(--phase-0-accent)]"
                />
                <div className="flex items-center gap-1">
                  {[3, 6, 10, 15].map((h) => (
                    <button
                      key={h}
                      type="button"
                      onClick={() => setWeeklyHours(h)}
                      className={`cursor-pointer rounded-[6px] border px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums transition-colors ${
                        weeklyHours === h
                          ? "border-[var(--phase-0-accent)] bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)]"
                          : "border-border bg-background text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {h}{isId ? "j" : "h"}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-2 lg:col-span-6">
              <span className="block text-xs font-semibold text-foreground">
                {isId ? "Preferensi Waktu Belajar" : "Preferred Time Windows"}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: "morning", labelId: "Pagi (06:30)", labelEn: "Morning (06:30)" },
                    { id: "afternoon", labelId: "Sore (15:30)", labelEn: "Afternoon (15:30)" },
                    { id: "evening", labelId: "Malam (19:00)", labelEn: "Evening (19:00)" },
                    { id: "weekend", labelId: "Akhir Pekan", labelEn: "Weekend" },
                  ] as const
                ).map((w) => {
                  const active = preferredWindows.includes(w.id);
                  return (
                    <button
                      key={w.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleTimeWindow(w.id)}
                      className={`cursor-pointer rounded-[7px] border px-2.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {isId ? w.labelId : w.labelEn}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Submit Primary CTA */}
          <div className="mt-5 flex flex-col items-stretch justify-between gap-3 border-t border-border pt-4 sm:flex-row sm:items-center">
            <p className="text-xs text-muted-foreground">
              {isId
                ? "AI hanya membaca profil, skill terpilih, prompt, dan teks Markdown hasil konversi (nol upload biner mentah ke model)."
                : "AI only reads your profile, selected skills, prompt, and pre-converted Markdown (zero raw binaries sent to LLM)."}
            </p>
            <ActionButton
              type="submit"
              loading={generating}
              data-generate-plan-btn
              icon={<Sparkles className="h-4 w-4" aria-hidden="true" />}
              loadingLabel={isId ? "Menyusun Silabus & Jadwal..." : "Building Syllabus & Schedule..."}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-[10px] bg-[var(--phase-0-accent)] px-5 py-2.5 text-xs font-bold text-[var(--phase-on-accent)] transition-opacity hover:opacity-90 active:scale-[0.98]"
            >
              {isId ? "Susun Silabus & Jadwal dengan AI" : "Generate Syllabus & Schedule with AI"}
            </ActionButton>
          </div>
        </section>
      </form>

      {/* Generated Syllabus & Weekly Schedule Preview */}
      {generatedPlan && (
        <section
          ref={resultRef}
          data-generated-plan-result
          className="space-y-4 rounded-[14px] border border-[var(--phase-0-border)] bg-[var(--node-surface)] p-4 shadow-sm sm:p-6"
        >
          <div className="flex flex-col justify-between gap-3 border-b border-border pb-4 sm:flex-row sm:items-start">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-[5px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] px-2 py-0.5 font-mono text-[10.5px] font-bold text-[var(--phase-2-accent)]">
                  {generatedPlan.engine === "ai"
                    ? `AI · ${generatedPlan.providerUsed || "Active"}`
                    : isId
                      ? "Kurikulum Adaptif Instan"
                      : "Instant Adaptive Engine"}
                </span>
                <span className="rounded-[5px] border border-[var(--phase-1-border)] bg-[var(--phase-1-tint)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--phase-1-accent)]">
                  {isId
                    ? `Umur ${generatedPlan.computedAge} thn (${generatedPlan.gradeRecommendation})`
                    : `Age ${generatedPlan.computedAge} (${generatedPlan.gradeRecommendation})`}
                </span>
                <span className="rounded-[5px] border border-border bg-secondary px-2 py-0.5 font-mono text-[10.5px] font-semibold tabular-nums text-foreground">
                  {(generatedPlan.totalWeeklyMinutes / 60).toFixed(1)} {isId ? "jam/minggu" : "hrs/week"}
                </span>
              </div>
              <h2 className="text-lg font-extrabold tracking-[-0.02em] text-foreground">
                {generatedPlan.headline}
              </h2>
              <p className="max-w-[70ch] text-xs leading-relaxed text-muted-foreground sm:text-sm">
                {generatedPlan.summary}
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <ActionButton
                onClick={handleSaveAndOpenWorkspace}
                icon={<CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />}
                className="inline-flex items-center gap-1.5 rounded-[9px] bg-primary px-4 py-2 text-xs font-bold text-primary-foreground transition-opacity hover:opacity-90"
              >
                {isId ? "Simpan & Buka Ruang Jadwal" : "Save & Open Schedule Workspace"}
              </ActionButton>
            </div>
          </div>

          {/* Result View Switcher: Silabus vs Jadwal */}
          <div className="inline-flex items-center rounded-[8px] border border-border bg-secondary/50 p-0.5">
            <button
              type="button"
              aria-pressed={resultTab === "syllabus"}
              onClick={() => setResultTab("syllabus")}
              className={`cursor-pointer rounded-[6px] px-3 py-1.5 text-xs font-semibold transition-colors ${
                resultTab === "syllabus"
                  ? "bg-[var(--node-surface)] text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {isId
                ? `Silabus (${generatedPlan.syllabus.length} modul)`
                : `Syllabus (${generatedPlan.syllabus.length} modules)`}
            </button>
            <button
              type="button"
              aria-pressed={resultTab === "schedule"}
              onClick={() => setResultTab("schedule")}
              className={`cursor-pointer rounded-[6px] px-3 py-1.5 text-xs font-semibold transition-colors ${
                resultTab === "schedule"
                  ? "bg-[var(--node-surface)] text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {isId
                ? `Jadwal Mingguan (${generatedPlan.weeklySchedule.length} sesi)`
                : `Weekly Schedule (${generatedPlan.weeklySchedule.length} sessions)`}
            </button>
          </div>

          {resultTab === "syllabus" ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {generatedPlan.syllabus.map((mod) => (
                <article
                  key={mod.id}
                  className="flex flex-col justify-between rounded-[11px] border border-border bg-background p-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-bold text-foreground">{mod.title}</h3>
                      <span className="shrink-0 rounded-[5px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--phase-0-accent)]">
                        {mod.levelRange}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                      {mod.objective}
                    </p>
                    {mod.keyTopics.length > 0 && (
                      <ul className="mt-3 space-y-1.5 text-xs text-foreground">
                        {mod.keyTopics.map((topic) => (
                          <li key={topic} className="flex items-start gap-2">
                            <Check
                              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--phase-2-accent)]"
                              aria-hidden="true"
                            />
                            <span>{topic}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/70 pt-2.5 text-[11px] text-muted-foreground">
                    <span className="line-clamp-1">{mod.projectIdea}</span>
                    <span className="shrink-0 font-mono font-semibold tabular-nums text-foreground">
                      {mod.weeklyMinutes}m/{isId ? "mg" : "wk"}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {generatedPlan.weeklySchedule.map((slot, idx) => {
                const catMeta = CATEGORY_THEME[slot.category] ?? CATEGORY_THEME.learning_meta;
                const CatIcon = catMeta.icon;
                return (
                  <div
                    key={`${slot.dayOfWeek}-${slot.startMin}-${idx}`}
                    style={getCategoryCssVars(slot.category)}
                    className="schedule-block-card flex flex-col justify-between rounded-[10px] border p-3"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-foreground">
                          {dayNames[slot.dayOfWeek] ?? dayNames[0]}
                        </span>
                        <span className="rounded-[4px] bg-background/85 px-1.5 py-0.5 font-mono text-[10.5px] font-bold tabular-nums text-foreground">
                          {minutesToHHMM(slot.startMin)}–{minutesToHHMM(slot.endMin)}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs font-bold text-foreground">{slot.title}</p>
                      {slot.notes && (
                        <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                          {slot.notes}
                        </p>
                      )}
                    </div>
                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <span
                        className="inline-flex items-center gap-1 rounded-[5px] px-1.5 py-0.5 text-[10px] font-bold"
                        style={{
                          backgroundColor: catMeta.accentVar,
                          color: "var(--phase-on-accent)",
                        }}
                      >
                        <CatIcon className="h-2.5 w-2.5" aria-hidden="true" />
                        <span>{tSchedule(`cat_${slot.category}`)}</span>
                      </span>
                      <span className="font-mono text-[10.5px] font-semibold tabular-nums text-muted-foreground">
                        {slot.endMin - slot.startMin}m
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
