import type { AgeBandKey } from "@/types/schedule";
import { lookupBilingualTitle } from "./bilingual-translate";

export type SupportedLocale = "en" | "id" | "zh" | "ja";

function normLocale(locale?: string): SupportedLocale {
  if (locale === "id" || locale === "zh" || locale === "ja") return locale;
  return "en";
}

export interface LocalizedAgeBandMeta {
  label: string;
  gradeLabel: string;
  shortGrade: string;
  bloomStage: string;
  focusGuidance: string;
}

const LOCALIZED_AGE_BANDS: Record<
  Exclude<AgeBandKey, "all">,
  Record<SupportedLocale, LocalizedAgeBandMeta>
> = {
  "6-9": {
    en: {
      label: "Ages 6–9",
      gradeLabel: "Grades 1–4",
      shortGrade: "Grades 1–4",
      bloomStage: "Concrete Play & Foundational Habits",
      focusGuidance:
        "Use visual examples, Scratch/games, 5-min spoken active recall, and focused 25–30 min sessions.",
    },
    id: {
      label: "6–9 Tahun",
      gradeLabel: "SD Kelas 1–4",
      shortGrade: "Kelas 1–4",
      bloomStage: "Konkret, Bermain Terstruktur & Kebiasaan Dasar",
      focusGuidance:
        "Gunakan contoh nyata, permainan/Scratch, active recall lisan 5 menit, dan sesi pendek 25–30 menit.",
    },
    zh: {
      label: "6–9 岁",
      gradeLabel: "小学 1–4 年级",
      shortGrade: "1–4 年级",
      bloomStage: "具象探索、结构化游戏与基础习惯",
      focusGuidance: "采用直观示例、Scratch 趣味编程、5 分钟口头主动回忆以及 25–30 分钟专注训练。",
    },
    ja: {
      label: "6〜9歳",
      gradeLabel: "小学1〜4年",
      shortGrade: "小1〜4",
      bloomStage: "具体体験・遊びを通じた基礎習慣",
      focusGuidance: "身近な例・Scratch・5分の口頭アクティブリコール・25〜30分の集中セッションを活用します。",
    },
  },
  "10-12": {
    en: {
      label: "Ages 10–12",
      gradeLabel: "Grades 5–6",
      shortGrade: "Grades 5–6",
      bloomStage: "Guided Application & Mini Projects",
      focusGuidance:
        "Start Python/web basics, simple profit-loss tracking, 5-min talks, and error reflection.",
    },
    id: {
      label: "10–12 Tahun",
      gradeLabel: "SD Kelas 5–6",
      shortGrade: "Kelas 5–6",
      bloomStage: "Aplikasi Terpandu & Proyek Mini Mandiri",
      focusGuidance:
        "Mulai Python/web dasar, pencatatan untung-rugi sederhana, presentasi 5 menit, dan refleksi kesalahan.",
    },
    zh: {
      label: "10–12 岁",
      gradeLabel: "小学 5–6 年级",
      shortGrade: "5–6 年级",
      bloomStage: "引导实践与独立迷你项目",
      focusGuidance: "入门 Python 与网页基础、简单盈亏记账、5 分钟演讲和错题复盘。",
    },
    ja: {
      label: "10〜12歳",
      gradeLabel: "小学5〜6年",
      shortGrade: "小5〜6",
      bloomStage: "応用実践とミニプロジェクト",
      focusGuidance: "Python・Web基礎、簡単な収支記録、5分プレゼン、ミスの振り返りを始めます。",
    },
  },
  "13-15": {
    en: {
      label: "Ages 13–15",
      gradeLabel: "Middle School (Grades 7–9)",
      shortGrade: "Grades 7–9",
      bloomStage: "Systems Analysis, Digital Builds & Leadership",
      focusGuidance:
        "Build real projects with a Socratic AI co-pilot, compound investing sims, and BATNA negotiation.",
    },
    id: {
      label: "13–15 Tahun",
      gradeLabel: "SMP Kelas 7–9",
      shortGrade: "SMP 7–9",
      bloomStage: "Analisis Sistem, Proyek Digital & Kepemimpinan",
      focusGuidance:
        "Bangun proyek nyata dengan AI Socratic co-pilot, simulasi investasi majemuk, dan negosiasi BATNA.",
    },
    zh: {
      label: "13–15 岁",
      gradeLabel: "初中 7–9 年级",
      shortGrade: "初中",
      bloomStage: "系统分析、数字产品与领导力",
      focusGuidance: "用苏格拉底式 AI 协作完成真实项目、复利投资模拟与双赢谈判。",
    },
    ja: {
      label: "13〜15歳",
      gradeLabel: "中学1〜3年",
      shortGrade: "中学",
      bloomStage: "システム分析・デジタル開発・リーダーシップ",
      focusGuidance: "AIと対話しながら実プロジェクトを構築し、複利シミュレーションや交渉術を学びます。",
    },
  },
  "16-18": {
    en: {
      label: "Ages 16–18",
      gradeLabel: "High School (Grades 10–12)",
      shortGrade: "Grades 10–12",
      bloomStage: "Critical Evaluation, MVP Products & Global Portfolios",
      focusGuidance:
        "Ship real products/research, analyze unit economics, and lead cross-functional teams.",
    },
    id: {
      label: "16–18 Tahun",
      gradeLabel: "SMA Kelas 10–12",
      shortGrade: "SMA 10–12",
      bloomStage: "Evaluasi Kritis, MVP Produk & Portofolio Global",
      focusGuidance:
        "Rilis produk/riset nyata, analisis unit economics, persiapan olimpiade/portofolio global, dan kepemimpinan tim.",
    },
    zh: {
      label: "16–18 岁",
      gradeLabel: "高中 10–12 年级",
      shortGrade: "高中",
      bloomStage: "批判性评估、MVP 产品与全球竞赛",
      focusGuidance: "发布真实产品或研究论文、分析单位经济模型并带领团队协作。",
    },
    ja: {
      label: "16〜18歳",
      gradeLabel: "高校1〜3年",
      shortGrade: "高校",
      bloomStage: "批判的評価・MVP開発・国際ポートフォリオ",
      focusGuidance: "実プロダクトや研究を公開し、ユニットエコノミクスやチームリーダーシップを磨きます。",
    },
  },
  "19+": {
    en: {
      label: "Ages 19–25+",
      gradeLabel: "University & Global Builder",
      shortGrade: "University+",
      bloomStage: "Large-Scale Creation, Capital/AI Leverage & Mentoring",
      focusGuidance:
        "Scale distribution systems, capital allocation, deep research, and mentor the next generation.",
    },
    id: {
      label: "19–25+ Tahun",
      gradeLabel: "Universitas & Builder Global",
      shortGrade: "Universitas+",
      bloomStage: "Kreasi Skala Besar, Leverage Modal/AI & Mentoring",
      focusGuidance:
        "Skalakan sistem distribusi, alokasi modal, riset mendalam, negosiasi lintas budaya, dan membimbing generasi berikutnya.",
    },
    zh: {
      label: "19–25+ 岁",
      gradeLabel: "大学与全球创造者",
      shortGrade: "大学+",
      bloomStage: "规模化创造、AI/资本杠杆与导师传承",
      focusGuidance: "扩展分发系统、优化资本配置、深入前沿研究并指导下一代学习者。",
    },
    ja: {
      label: "19〜25歳+",
      gradeLabel: "大学・グローバルビルダー",
      shortGrade: "大学+",
      bloomStage: "大規模創造・AI/資本レバレッジ・メンタリング",
      focusGuidance: "配信システムと資本配分を拡張し、深い研究と次世代育成に取り組みます。",
    },
  },
};

export function localizeAgeBand(
  bandKey: AgeBandKey,
  locale?: string
): LocalizedAgeBandMeta {
  const loc = normLocale(locale);
  const safeKey = bandKey === "all" ? "6-9" : bandKey;
  return LOCALIZED_AGE_BANDS[safeKey][loc];
}

// Exact translation dictionary for all built-in schedule template event titles
const EXACT_EVENT_TITLES: Record<string, Record<SupportedLocale, string>> = {
  "Doa Pagi & Sarapan": {
    en: "Morning Prayer & Breakfast",
    id: "Doa Pagi & Sarapan",
    zh: "晨祷与早餐",
    ja: "朝の祈りと朝食",
  },
  "Lab Produk Digital & Coding": {
    en: "Digital Product & Coding Lab",
    id: "Lab Produk Digital & Coding",
    zh: "数字产品与编程实验室",
    ja: "デジタル製品・プログラミング実験",
  },
  "Eksperimen Bisnis Mini & Keuangan": {
    en: "Mini Business & Finance Lab",
    id: "Eksperimen Bisnis Mini & Keuangan",
    zh: "迷你商业与财商实验",
    ja: "ミニビジネス・金融実験",
  },
  "Sprint Active Recall & Membaca": {
    en: "Active Recall & Reading Sprint",
    id: "Sprint Active Recall & Membaca",
    zh: "主动回忆与阅读冲刺",
    ja: "アクティブリコール・読書スプリント",
  },
  "Negosiasi Win-Win & Storytelling": {
    en: "Win-Win Negotiation & Storytelling",
    id: "Negosiasi Win-Win & Storytelling",
    zh: "双赢谈判与故事表达",
    ja: "Win-Win交渉とストーリーテリング",
  },
  "Tantangan Inovasi SCAMPER": {
    en: "SCAMPER Innovation Challenge",
    id: "Tantangan Inovasi SCAMPER",
    zh: "SCAMPER 创新挑战",
    ja: "SCAMPER発想チャレンジ",
  },
  "Literasi AI, Logika & Coding Socratic": {
    en: "AI Literacy, Logic & Socratic Coding",
    id: "Literasi AI, Logika & Coding Socratic",
    zh: "AI 素养、逻辑与苏格拉底编程",
    ja: "AIリテラシー・論理・ソクラテス式コーディング",
  },
  "Literasi Keuangan & Kewirausahaan": {
    en: "Financial Literacy & Entrepreneurship",
    id: "Literasi Keuangan & Kewirausahaan",
    zh: "财商素养与创业实践",
    ja: "金融リテラシーと起業基礎",
  },
  "Olahraga / Badminton": {
    en: "Sports / Badminton",
    id: "Olahraga / Badminton",
    zh: "体育 / 羽毛球",
    ja: "スポーツ・バドミントン",
  },
  "Komunikasi, Storytelling & Presentasi 5m": {
    en: "Communication, Storytelling & 5m Pitch",
    id: "Komunikasi, Storytelling & Presentasi 5m",
    zh: "沟通表达、讲故事与 5 分钟演讲",
    ja: "コミュニケーション・5分プレゼン",
  },
  "Active Recall & Spaced Repetition": {
    en: "Active Recall & Spaced Repetition",
    id: "Active Recall & Spaced Repetition",
    zh: "主动回忆与间隔重复",
    ja: "アクティブリコール＆間隔反復",
  },
  "Negosiasi Win-Win, Empati & Sosial": {
    en: "Win-Win Negotiation, Empathy & Social",
    id: "Negosiasi Win-Win, Empati & Sosial",
    zh: "双赢谈判、共情与社交力",
    ja: "Win-Win交渉・共感・社会性",
  },
  "Piano Relaksasi (30m)": {
    en: "Relaxed Piano Practice (30m)",
    id: "Piano Relaksasi (30m)",
    zh: "轻松钢琴练习 (30分)",
    ja: "リラックスピアノ練習 (30分)",
  },
  "Berpikir Kritis & Inovasi SCAMPER": {
    en: "Critical Thinking & SCAMPER Innovation",
    id: "Berpikir Kritis & Inovasi SCAMPER",
    zh: "批判性思维与 SCAMPER 创新",
    ja: "批判的思考・SCAMPER発想",
  },
  "Piano & Musik (30m)": {
    en: "Piano & Music Practice (30m)",
    id: "Piano & Musik (30m)",
    zh: "钢琴与音乐练习 (30分)",
    ja: "ピアノ・音楽練習 (30分)",
  },
  "Piano (30m)": {
    en: "Piano Practice (30m)",
    id: "Piano (30m)",
    zh: "钢琴练习 (30分)",
    ja: "ピアノ練習 (30分)",
  },
  "Piano Kreatif (30m)": {
    en: "Creative Piano Session (30m)",
    id: "Piano Kreatif (30m)",
    zh: "创意钢琴练习 (30分)",
    ja: "クリエイティブピアノ (30分)",
  },
  "Active Recall & Spaced Review Ujian": {
    en: "Exam Active Recall & Spaced Review",
    id: "Active Recall & Spaced Review Ujian",
    zh: "考前主动回忆与间隔复习",
    ja: "試験対策アクティブリコール復習",
  },
  "Sunset: Ibadah Pembukaan Sabat": {
    en: "Sunset: Sabbath Opening Worship",
    id: "Sunset: Ibadah Pembukaan Sabat",
    zh: "日落：安息日开启敬拜",
    ja: "日没：安息日開始礼拝",
  },
  "Sekolah Sabat & Kebaktian Advent": {
    en: "Sabbath School & Worship Service",
    id: "Sekolah Sabat & Kebaktian Advent",
    zh: "安息日学与教会崇拜",
    ja: "安息日学校・礼拝",
  },
  "Istirahat Sabat & Alam": {
    en: "Sabbath Rest & Nature Walk",
    id: "Istirahat Sabat & Alam",
    zh: "安息日静修与亲近自然",
    ja: "安息日の休息と自然散策",
  },
  "Sunset: Penutupan Sabat": {
    en: "Sunset: Sabbath Closing Worship",
    id: "Sunset: Penutupan Sabat",
    zh: "日落：安息日结束敬拜",
    ja: "日没：安息日終了礼拝",
  },
  "Kebersamaan Keluarga & Bahasa Inggris Santai": {
    en: "Family Time & Casual English",
    id: "Kebersamaan Keluarga & Bahasa Inggris Santai",
    zh: "亲子时光与轻松英语",
    ja: "家族の時間・リラックス英語",
  },
  "Bahasa Inggris & Presentasi 5 Menit": {
    en: "English & 5-Minute Presentation",
    id: "Bahasa Inggris & Presentasi 5 Menit",
    zh: "英语与 5 分钟主题演讲",
    ja: "英語＆5分プレゼンテーション",
  },
  "Review Mingguan, 4-Pos Keuangan & Inovasi": {
    en: "Weekly Review, 4-Jar Finance & Innovation",
    id: "Review Mingguan, 4-Pos Keuangan & Inovasi",
    zh: "每周复盘、四罐财商与创新思考",
    ja: "週次振り返り・4分割家計＆発想",
  },
};

function mapGradeSnippet(raw: string, loc: SupportedLocale): string {
  const clean = raw.replace(/^\(|\)$/g, "").trim();
  if (!clean) return "";

  // Preserve exact user-entered single grade (e.g. "Kelas 4", "SD Kelas 4", "SD 4", "Grade 4", "4", "SMP 8")
  const hasRange = /\d+\s*[-–—]\s*\d+/.test(clean);
  if (!hasRange) {
    const exactGrade =
      /^(?:(sd|smp|sma)\s+)?(?:kelas|kls|grade|gr\.?)\s*(\d{1,2})\b(.*)$/i.exec(clean);
    if (exactGrade) {
      const level = exactGrade[1] ? `${exactGrade[1].toUpperCase()} ` : "";
      const num = exactGrade[2];
      const suffix = exactGrade[3]?.trim() ? ` ${exactGrade[3].trim()}` : "";
      if (loc === "id") return `${level}Kelas ${num}${suffix}`.trim();
      if (loc === "en") return `Grade ${num}${suffix}`.trim();
      if (loc === "zh") return `${num}年级${suffix}`.trim();
      if (loc === "ja") return `${num}年${suffix}`.trim();
    }
    const levelNum = /^(sd|smp|sma)\s*(\d{1,2})\b(.*)$/i.exec(clean);
    if (levelNum) {
      const level = levelNum[1].toUpperCase();
      const num = levelNum[2];
      const suffix = levelNum[3]?.trim() ? ` ${levelNum[3].trim()}` : "";
      if (loc === "id") return `${level} Kelas ${num}${suffix}`.trim();
      if (loc === "en") return `Grade ${num}${suffix}`.trim();
      if (loc === "zh") return `${num}年级${suffix}`.trim();
      if (loc === "ja") return `${num}年${suffix}`.trim();
    }
    const numOnly = /^(\d{1,2})(?:\s*(sd|smp|sma))?$/i.exec(clean);
    if (numOnly) {
      const num = numOnly[1];
      const level = numOnly[2] ? `${numOnly[2].toUpperCase()} ` : "";
      if (loc === "id") return `${level}Kelas ${num}`.trim();
      if (loc === "en") return `Grade ${num}`;
      if (loc === "zh") return `${num}年级`;
      if (loc === "ja") return `${num}年`;
    }
    // Preserve any other custom user grade label verbatim (e.g. "TK B", "Homeschool Year 4")
    if (!/awal|akhir|universit/i.test(clean)) {
      return clean;
    }
  }

  const low = clean.toLowerCase();
  if (low.includes("1–4") || low.includes("1-4") || low.includes("awal")) {
    return LOCALIZED_AGE_BANDS["6-9"][loc].shortGrade;
  }
  if (low.includes("5–6") || low.includes("5-6") || low.includes("akhir")) {
    return LOCALIZED_AGE_BANDS["10-12"][loc].shortGrade;
  }
  if (low.includes("7–9") || low.includes("7-9") || low.includes("smp") || low.includes("middle")) {
    return LOCALIZED_AGE_BANDS["13-15"][loc].shortGrade;
  }
  if (low.includes("10–12") || low.includes("10-12") || low.includes("sma") || low.includes("high")) {
    return LOCALIZED_AGE_BANDS["16-18"][loc].shortGrade;
  }
  if (low.includes("universit") || low.includes("19")) {
    return LOCALIZED_AGE_BANDS["19+"][loc].shortGrade;
  }
  return clean;
}

/**
 * Format an explicit user-entered grade input cleanly without ever reverting to age-band ranges.
 * Examples:
 *   "4" -> "Kelas 4" (id) | "Grade 4" (en)
 *   "Kelas 4" -> "Kelas 4" (id) | "Grade 4" (en)
 *   "SD 4" -> "SD Kelas 4" (id) | "Grade 4" (en)
 */
export function formatUserGradeLabel(
  rawGrade?: string | null,
  locale?: string
): string {
  const clean = (rawGrade || "").trim();
  if (!clean) return "";
  return mapGradeSnippet(clean, normLocale(locale));
}

/**
 * Infer a single concrete school grade label from an exact learner age (never a confusing range like "Kelas 1–4").
 */
export function inferExactGradeForAge(age: number, locale?: string): string {
  const loc = normLocale(locale);
  const a = Math.max(4, Math.min(99, Math.round(age)));
  if (a <= 5) {
    if (loc === "id") return "TK / PAUD";
    if (loc === "zh") return "幼儿园";
    if (loc === "ja") return "幼稚園";
    return "Pre-K";
  }
  if (a >= 6 && a <= 11) {
    const g = a - 5; // 6->1, 7->2, 8->3, 9->4, 10->5, 11->6
    if (loc === "id") return `Kelas ${g}`;
    if (loc === "zh") return `小学 ${g} 年级`;
    if (loc === "ja") return `小学${g}年`;
    return `Grade ${g}`;
  }
  if (a >= 12 && a <= 14) {
    const g = a - 5; // 12->7, 13->8, 14->9
    if (loc === "id") return `SMP Kelas ${g}`;
    if (loc === "zh") return `初中 ${g} 年级`;
    if (loc === "ja") return `中学${g - 6}年`;
    return `Grade ${g}`;
  }
  if (a >= 15 && a <= 17) {
    const g = a - 5; // 15->10, 16->11, 17->12
    if (loc === "id") return `SMA Kelas ${g}`;
    if (loc === "zh") return `高中 ${g} 年级`;
    if (loc === "ja") return `高校${g - 9}年`;
    return `Grade ${g}`;
  }
  if (a <= 22) {
    if (loc === "id") return "Kuliah / Mahasiswa";
    if (loc === "zh") return "大学阶段";
    if (loc === "ja") return "大学";
    return "University";
  }
  if (loc === "id") return "Profesional";
  if (loc === "zh") return "职场专业";
  if (loc === "ja") return "社会人";
  return "Professional";
}

/**
 * Localizes built-in & custom Tier-1 bilingual schedule block titles cleanly across /id and /en.
 * School blocks ALWAYS resolve BEFORE cached i18nTitles so user-entered `profileGradeLabel`
 * (or exact age grade via `fallbackAge`) immediately replaces legacy range labels like "Kelas 1–4".
 */
export function localizeScheduleBlockTitle(
  rawTitle: string,
  locale?: string,
  i18nTitles?: { id?: string; en?: string },
  profileGradeLabel?: string | null,
  fallbackAge?: number
): string {
  const loc = normLocale(locale);
  const title = rawTitle.trim();
  if (!title) return title;

  const exactUserGrade =
    formatUserGradeLabel(profileGradeLabel, loc) ||
    (typeof fallbackAge === "number" ? inferExactGradeForAge(fallbackAge, loc) : "");

  // 0a. Friday School: ALWAYS respect explicit user grade / exact age BEFORE stale cached i18nTitles
  const friSchool = /^(?:Sekolah\s*\(Jumat\)|Sekolah\s+Jumat|Friday\s+School|School\s*\(Fri\))\s*(?:·\s*|\()?(.*)$/i.exec(title);
  if (friSchool) {
    const grade = exactUserGrade || mapGradeSnippet(friSchool[1] || "", loc);
    if (loc === "id") return grade ? `Sekolah Jumat · ${grade}` : "Sekolah Jumat";
    if (loc === "zh") return grade ? `周五学校 · ${grade}` : "周五学校";
    if (loc === "ja") return grade ? `金曜学校 · ${grade}` : "金曜学校";
    return grade ? `Friday School · ${grade}` : "Friday School";
  }

  // 0b. Regular School: ALWAYS respect explicit user grade / exact age BEFORE stale cached i18nTitles
  const regSchool = /^(?:Sekolah|School)\s*(?:·\s*|\()(.+)$/i.exec(title);
  if (regSchool) {
    const grade = exactUserGrade || mapGradeSnippet(regSchool[1] || "", loc);
    if (loc === "id") return `Sekolah · ${grade}`;
    if (loc === "zh") return `学校 · ${grade}`;
    if (loc === "ja") return `学校 · ${grade}`;
    return `School · ${grade}`;
  }

  // 1. Explicit Tier-1 bilingual title pair or registered custom course (e.g. "Les Berenang" <-> "Swimming Lesson")
  const bilingualHit = lookupBilingualTitle(title, loc, i18nTitles);
  if (bilingualHit) return bilingualHit;

  // 2. Exact built-in match
  const exact = EXACT_EVENT_TITLES[title];
  if (exact) return exact[loc];

  // 4. Math Exploration: "Matematika Eksplorasi (30m)"
  const mathExp = /^Matematika Eksplorasi\s*\((\d+m)\)$/i.exec(title);
  if (mathExp) {
    const dur = mathExp[1];
    if (loc === "id") return `Matematika Eksplorasi (${dur})`;
    if (loc === "zh") return `数学探索 (${dur})`;
    if (loc === "ja") return `数学探究 (${dur})`;
    return `Math Exploration (${dur})`;
  }

  // 5. Math: "Matematika (30m)"
  const mathStd = /^Matematika\s*\((\d+m)\)$/i.exec(title);
  if (mathStd) {
    const dur = mathStd[1];
    if (loc === "id") return `Matematika (${dur})`;
    if (loc === "zh") return `数学训练 (${dur})`;
    if (loc === "ja") return `数学 (${dur})`;
    return `Mathematics (${dur})`;
  }

  // 6. Swimming: "Berenang (09:00–11:00)" or "Berenang"
  const swim = /^Berenang(?:\s*\(([^)]+)\))?$/i.exec(title);
  if (swim) {
    const suffix = swim[1] ? ` (${swim[1]})` : "";
    if (loc === "id") return `Berenang${suffix}`;
    if (loc === "zh") return `游泳训练${suffix}`;
    if (loc === "ja") return `水泳${suffix}`;
    return `Swimming${suffix}`;
  }

  // 7. Badminton: "Badminton (15:00–18:00)"
  const badm = /^Badminton(?:\s*\(([^)]+)\))?$/i.exec(title);
  if (badm) {
    const suffix = badm[1] ? ` (${badm[1]})` : "";
    if (loc === "zh") return `羽毛球训练${suffix}`;
    if (loc === "ja") return `バドミントン${suffix}`;
    return `Badminton${suffix}`;
  }

  // 8. Night Sleep: "Tidur Malam (9j Energi Optimal)"
  const sleep = /^Tidur Malam\s*\(([\d.]+)[jh]\s*[^)]*\)$/i.exec(title);
  if (sleep) {
    const hrs = sleep[1];
    if (loc === "id") return `Tidur Malam (${hrs}j Optimal)`;
    if (loc === "zh") return `夜间睡眠 (${hrs}小时最佳恢复)`;
    if (loc === "ja") return `夜間睡眠 (${hrs}時間最適回復)`;
    return `Night Sleep (${hrs}h Optimal)`;
  }

  // Custom user title — preserve verbatim
  return title;
}
