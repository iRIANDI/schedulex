import type {
  ActivityBlueprint,
  ActivityMindsetSupport,
  LearningReference,
  ScheduleBlock,
  ScheduleCategory,
  SyllabusModuleItem,
} from "@/types/schedule";
import type { Skill } from "@/types/skill";
import { getSkillBySlug } from "./skills";
import { getAgeBandForAge } from "./age-progression";
import { formatUserGradeLabel, localizeAgeBand, localizeScheduleBlockTitle } from "./schedule-i18n";
import { SKILL_GRAPH_MAP } from "./tree-config";

function slugifyId(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
}

function extractInstructionModules(skill: Skill): SyllabusModuleItem[] {
  const modules: SyllabusModuleItem[] = [];
  const lines = skill.instructions.replace(/\r\n/g, "\n").split("\n");
  let idx = 0;

  for (let i = 0; i < lines.length; i++) {
    const m = /^#{3,4}\s+(.+)$/.exec(lines[i].trim());
    if (!m) continue;
    const rawTitle = m[1].replace(/\*\*/g, "").trim();
    const low = rawTitle.toLowerCase();
    if (
      low.includes("core principles") ||
      low.includes("core behavior") ||
      low.includes("what not to do") ||
      low.includes("progress tracking")
    ) {
      continue;
    }

    const snippet: string[] = [];
    for (let j = i + 1; j < Math.min(lines.length, i + 5); j++) {
      const nxt = lines[j].trim();
      if (nxt.startsWith("#")) break;
      if (nxt) snippet.push(nxt.replace(/\*\*/g, ""));
    }

    modules.push({
      id: `mod-${idx}-${slugifyId(rawTitle)}`,
      title: rawTitle,
      objective: snippet.join(" ").slice(0, 180) || `Kuasai tahap ${rawTitle}`,
      estimatedMin: 30,
      kind: idx === 0 ? "foundation" : idx < 4 ? "core" : "practice",
    });
    idx++;
    if (modules.length >= 6) break;
  }

  return modules;
}

function extractMethodologyModules(skill: Skill, maxCount: number): SyllabusModuleItem[] {
  const items: SyllabusModuleItem[] = [];
  const lines = skill.methodology.replace(/\r\n/g, "\n").split("\n");
  let idx = 0;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line.startsWith("- ")) continue;
    const body = line.slice(2).trim();
    const bold = /^\*\*([^*]+)\*\*\s*(?:(?:[—–:]|\s-\s)\s*)?(.*)$/.exec(body);
    const title = bold ? bold[1].trim() : body.split(/(?:\s+[—–-]\s+|:\s+)/)[0].trim();
    const obj = bold ? (bold[2] || bold[1]).trim() : body;
    items.push({
      id: `meth-${idx}-${slugifyId(title)}`,
      title: `Praktik: ${title.slice(0, 64)}`,
      objective: obj.slice(0, 180),
      estimatedMin: 25,
      kind: "practice",
    });
    idx++;
    if (items.length >= maxCount) break;
  }

  return items;
}

function extractAgeMilestoneText(skill: Skill, age: number): string | null {
  if (!skill.ageProgression) return null;
  const band = getAgeBandForAge(age);
  const patternMap: Record<string, RegExp> = {
    "6-9": /\b6\s*[-–]\s*9\b/,
    "10-12": /\b10\s*[-–]\s*12\b/,
    "13-15": /\b13\s*[-–]\s*15\b/,
    "16-18": /\b16\s*[-–]\s*18\b/,
    "19+": /\b19\s*(?:[-–]\s*25)?\+/,
  };
  const pat = patternMap[band.key];
  if (!pat) return null;

  for (const raw of skill.ageProgression.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith("- ") && pat.test(line)) {
      return line
        .replace(/^-\s*\*\*[^*]+\*\*\s*:?\s*/, "")
        .replace(/^-\s*/, "")
        .trim();
    }
  }
  return null;
}

function parseBookReferences(skill: Skill | undefined, ageBandLabel: string): LearningReference[] {
  if (!skill?.references) return [];
  const refs: LearningReference[] = [];
  for (const raw of skill.references.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line.startsWith("- ")) continue;
    const clean = line.slice(2).replace(/\*/g, "").trim();
    const q = encodeURIComponent(clean.slice(0, 80));
    refs.push({
      title: clean.slice(0, 110),
      platform: "Book / Paper",
      url: `https://scholar.google.com/scholar?q=${q}`,
      reason: "Referensi ilmiah & fondasi kurikulum resmi Human Skill Tree.",
      ageFit: ageBandLabel,
    });
    if (refs.length >= 2) break;
  }
  return refs;
}

function curatedCategoryReferences(
  category: ScheduleCategory,
  title: string,
  age: number
): LearningReference[] {
  const band = getAgeBandForAge(age);
  const isChild = age <= 12;
  const qTopic = encodeURIComponent(
    isChild ? `${title} for kids beginner tutorial` : `${title} structured mastery tutorial`
  );

  const refs: LearningReference[] = [
    {
      title: `Video Panduan Visual: ${title} (${band.label})`,
      platform: "YouTube",
      url: `https://www.youtube.com/results?search_query=${qTopic}`,
      reason: "Video demonstrasi langkah demi langkah untuk mempercepat pemahaman visual (Dual Coding).",
      ageFit: band.label,
    },
  ];

  const byCat: Record<ScheduleCategory, LearningReference[]> = {
    math: [
      {
        title: isChild
          ? "Khan Academy Kids & Grade Math (Visual Practice)"
          : "Khan Academy & 3Blue1Brown Conceptual Math",
        platform: "Interactive",
        url: isChild
          ? "https://www.khanacademy.org/math/cc-fourth-grade-math"
          : "https://www.youtube.com/@3blue1brown",
        reason: "Latihan adaptif berbasis penguasaan konsep + visualisasi intuisi matematika.",
        ageFit: band.label,
      },
    ],
    music: [
      {
        title: "MusicTheory.net — Latihan Ritme, Tangga Nada & Sight Reading",
        platform: "Practice Lab",
        url: "https://www.musictheory.net/exercises",
        reason: "Latihan telinga, interval, dan membaca not balok 5 menit setiap sebelum main piano.",
        ageFit: band.label,
      },
      {
        title: "YouTube Piano Technique & Scales Routine",
        platform: "YouTube",
        url: "https://www.youtube.com/results?search_query=beginner+piano+finger+warmup+scales+practice",
        reason: "Pemanasan jari & ritme metronom agar latihan 30 menit lebih terstruktur.",
        ageFit: band.label,
      },
    ],
    sports: [
      {
        title: "BWF Shuttle Time — Badminton Footwork & Technique Drills",
        platform: "YouTube",
        url: "https://www.youtube.com/results?search_query=BWF+Shuttle+Time+badminton+footwork+drills",
        reason: "Kurikulum resmi Federasi Bulutangkis Dunia (BWF) untuk grip, split-step, dan 6-corner footwork.",
        ageFit: band.label,
      },
      {
        title: "Effortless Swimming — Breathing & Freestyle Mechanics",
        platform: "YouTube",
        url: "https://www.youtube.com/results?search_query=Effortless+Swimming+freestyle+breathing+drills",
        reason: "Teknik pernapasan bilateral, posisi streamline, dan efisiensi kayuhan di air.",
        ageFit: band.label,
      },
    ],
    ai_tech: [
      {
        title: isChild
          ? "MIT Scratch — Bangun Game & Logika Blok Interaktif"
          : "CS50 / Python Interactive Labs & Prompt Engineering",
        platform: "Interactive",
        url: isChild ? "https://scratch.mit.edu/ideas" : "https://cs50.harvard.edu/python/",
        reason: "Belajar berpikir komputasional & membangun produk digital nyata langkah demi langkah.",
        ageFit: band.label,
      },
      {
        title: "Video Literasi AI Socratic & Cara Kerja AI",
        platform: "YouTube",
        url: "https://www.youtube.com/results?search_query=how+AI+works+explained+visually+for+students",
        reason: "Memahami cara kerja AI secara intuitif agar menjadi AI Builder, bukan sekadar pengguna pasif.",
        ageFit: band.label,
      },
    ],
    finance_biz: [
      {
        title: isChild
          ? "Video Animasi: Compound Interest, Aset vs Liabilitas & Bisnis Mini"
          : "Unit Economics, Investing & Entrepreneurship Case Studies",
        platform: "YouTube",
        url: isChild
          ? "https://www.youtube.com/results?search_query=financial+literacy+for+kids+compound+interest+assets+liabilities"
          : "https://www.youtube.com/results?search_query=Y+Combinator+startup+school+unit+economics",
        reason: "Memahami kekuatan waktu (compound interest) dan pembagian 4 pos uang sejak dini.",
        ageFit: band.label,
      },
    ],
    communication: [
      {
        title: "TED-Ed & Storytelling 5-Minute Presentation Skills",
        platform: "YouTube",
        url: "https://www.youtube.com/results?search_query=TED+Ed+public+speaking+storytelling+tips+for+students",
        reason: "Teknik membuka cerita dengan kuat, kontak mata, intonasi, dan negosiasi win-win.",
        ageFit: band.label,
      },
    ],
    learning_meta: [
      {
        title: "Active Recall, Feynman Technique & SCAMPER Innovation",
        platform: "YouTube",
        url: "https://www.youtube.com/results?search_query=active+recall+feynman+technique+spaced+repetition+explained",
        reason: "Cara belajar 3x lebih cepat dan tahan lama dibanding sekadar membaca ulang catatan.",
        ageFit: band.label,
      },
    ],
    wellness: [
      {
        title: "Sleep Science & Brain Recovery for Peak Focus",
        platform: "YouTube",
        url: "https://www.youtube.com/results?search_query=TED+Ed+benefits+of+a+good+night+sleep+brain",
        reason: "Memahami bagaimana tidur 9 jam mengunci memori belajar, teknik piano, dan otot olahraga.",
        ageFit: band.label,
      },
    ],
    school: [
      {
        title: "Strategi Belajar Aktif & Persiapan Ujian Tanpa Panik",
        platform: "YouTube",
        url: "https://www.youtube.com/results?search_query=study+smart+active+recall+exam+preparation+students",
        reason: "Latihan mengingat aktif sebelum ujian agar nilai stabil tanpa begadang.",
        ageFit: band.label,
      },
    ],
    sabbath: [
      {
        title: "Inspirasi Ibadah Sabat, Alam & Refleksi Syukur Keluarga",
        platform: "YouTube",
        url: "https://www.youtube.com/results?search_query=sabbath+nature+reflection+family+worship+music",
        reason: "Menjaga ritme istirahat spiritual dan kedamaian mental setiap Jumat–Sabtu sunset.",
        ageFit: band.label,
      },
    ],
    play: [
      {
        title: "Ide Permainan Strategi & Board Game Logika Keluarga",
        platform: "Interactive",
        url: "https://www.youtube.com/results?search_query=family+strategy+board+games+critical+thinking+kids",
        reason: "Melatih strategi, sportivitas, dan empati sambil bersenang-senang bersama keluarga.",
        ageFit: band.label,
      },
    ],
    rest: [
      {
        title: "Rutinitas Pagi & Wind-Down Malam Bebas Layar",
        platform: "YouTube",
        url: "https://www.youtube.com/results?search_query=healthy+sleep+routine+kids+and+teens+tips",
        reason: "Menjaga ritme sirkadian agar pagi hari segar dan siap menyerap ilmu baru.",
        ageFit: band.label,
      },
    ],
  };

  return [...refs, ...(byCat[category] ?? [])];
}

function buildMindsetSupport(
  category: ScheduleCategory,
  title: string,
  age: number,
  longTermGoal?: string,
  locale: string = "en"
): ActivityMindsetSupport {
  const isId = locale === "id";
  if (!isId) {
    const goalTieEn = longTermGoal?.trim()
      ? `Every "${title}" session is a direct building block toward your goal: "${longTermGoal.trim()}".`
      : `At age ${age}, your biggest superpower is TIME — small consistent habits today compound dramatically over the next 10–15 years.`;

    const specificEn: Partial<Record<ScheduleCategory, string[]>> = {
      math: [
        "Play 'Speed Boss' mode: solve the first 3 problems without peeking at notes, then grade yourself.",
        "Close the book for 3 minutes and explain 1 concept out loud using a drawing or story (Feynman Challenge).",
        "Mix 1 warm-up problem with 1 stretch problem (Interleaving) to keep your brain engaged.",
      ],
      music: [
        "Break tough passages into 2–4 bars (Micro-Chunking) and play slowly 3 clean times in a row.",
        "Record 30 seconds of today's playing and compare it with last week to hear real improvement.",
        "End the final 5 minutes by playing a favorite melody or improvising as a reward.",
      ],
      sports: [
        "Turn footwork drills or swim laps into a beat-your-own-record mini-game (e.g., 3 crisp sets).",
        "Focus on ONE technical detail per session (split-step or bilateral breathing) like leveling up a skill.",
        "Hydrate every 20 minutes and take slow nasal breaths between sets.",
      ],
      ai_tech: [
        "Build a tiny tool you actually use (like a badminton score tracker or math quiz).",
        "Ask AI for 1 Socratic hint first — feel the win of solving the bug yourself before checking answers.",
        "Give a 2-minute live demo of what you built today to your family.",
      ],
      finance_biz: [
        "Turn numbers into a real mini-game: calculate cost, price, and profit for 1 product idea around you.",
        "Simulate the 10-year snowball effect of compound savings to see small discipline turn into real assets.",
        "Spot 1 small everyday problem today and brainstorm 3 practical solutions.",
      ],
    };

    const defaultEn = [
      "2-Minute Rule: when motivation feels low, commit to just 2 minutes — momentum usually kicks in fast.",
      "Split the session into two crisp sprints (12m deep focus + 2m stretch + 12m active practice).",
      "Close with 3 minutes of Active Recall: close notes and list 3 takeaways you just mastered.",
    ];

    return {
      antiBoredomTips: specificEn[category] ?? defaultEn,
      antiGiveUpPrompts: [
        "When it feels tough, your brain is actively wiring new neural pathways (Desirable Difficulty). Mistakes are a map, not a stop sign.",
        "Zoom in one notch: shrink today's target into one tiny step you can finish in 5 minutes.",
        "Never compare your Day 1 to someone else's Day 1000 — compare today's you with last week's you.",
      ],
      motivationalInsight: goalTieEn,
      reminderPrompt: `15-minute heads-up before "${title}": set up your tools, drink water, and pick 1 checklist module to finish.`,
    };
  }

  const goalTie = longTermGoal?.trim()
    ? `Setiap sesi "${title}" adalah batu bata langsung menuju targetmu: "${longTermGoal.trim()}".`
    : `Di usia ${age} tahun, keunggulan terbesarmu adalah WAKTU — kebiasaan kecil yang konsisten hari ini berlipat ganda (compounding) 10–15 tahun ke depan.`;

  const specificAntiBoredom: Partial<Record<ScheduleCategory, string[]>> = {
    math: [
      "Gunakan mode 'Speed Boss': selesaikan 3 soal pertama tanpa melihat catatan, lalu cek sendiri skornya.",
      "Tutup buku selama 3 menit dan jelaskan 1 konsep ke orang tua dengan gambar/cerita (Feynman Challenge).",
      "Campur 1 soal mudah untuk pemanasan + 1 soal menantang (Interleaving) agar otak tidak jenuh.",
    ],
    music: [
      "Pecah lagu sulit menjadi 2–4 birama saja (Micro-Chunking); mainkan lambat 3 kali bersih berturut-turut.",
      "Rekam 30 detik permainanmu hari ini lalu bandingkan dengan rekaman minggu lalu untuk melihat progres nyata.",
      "Akhiri 5 menit terakhir dengan improvisasi bebas atau memainkan bagian lagu favorit sebagai hadiah.",
    ],
    sports: [
      "Ubah drill footwork atau lap renang menjadi tantangan beat-your-own-record (mis. 3 set tanpa salah ritme).",
      "Fokus pada SATU detail teknik saja per sesi (mis. split-step atau napas bilateral) supaya terasa seperti naik level game.",
      "Jaga hidrasi tiap 20 menit dan lakukan napas hidung perlahan saat istirahat antar-set.",
    ],
    ai_tech: [
      "Bangun proyek mini yang langsung dipakai sendiri (mis. kalkulator skor badminton atau kuis matematika).",
      "Minta AI memberi 1 petunjuk Socratic dulu — rasakan kepuasan menemukan bug sendiri sebelum melihat solusi.",
      "Tunjukkan demo mini hasil coding hari ini selama 2 menit ke keluarga.",
    ],
    finance_biz: [
      "Ubah angka menjadi permainan nyata: simulasikan modal, biaya, dan keuntungan dari 1 ide produk di sekitarmu.",
      "Hitung 'Efek Bola Salju' tabungan/investasi 10 tahun ke depan untuk melihat bagaimana disiplin kecil berubah jadi aset besar.",
      "Catat 1 masalah kecil di sekolah/rumah hari ini lalu cari 3 ide solusi kreatif.",
    ],
  };

  const defaultAntiBoredom = [
    "Aturan 2 Menit: jika malas memulai, berjanjilah hanya mulai 2 menit saja — biasanya momentum langsung muncul.",
    "Ubah sesi menjadi 2 sprint pendek (12 menit fokus + 2 menit peregangan + 12 menit praktik aktif).",
    "Akhiri sesi dengan 3 menit Active Recall: tutup semua catatan dan sebutkan 3 hal baru yang baru saja dikuasai.",
  ];

  return {
    antiBoredomTips: specificAntiBoredom[category] ?? defaultAntiBoredom,
    antiGiveUpPrompts: [
      "Saat terasa sulit atau gagal, otakmu sebenarnya sedang membentuk jalur saraf baru (Desirable Difficulty). Kesalahan bukan tanda tidak bisa — itu peta bagian mana yang perlu dilatih.",
      "Turunkan tingkat kesulitan 1 langkah (Zoom-In): pecah target hari ini menjadi 1 langkah terkecil yang pasti bisa diselesaikan dalam 5 menit.",
      "Jangan bandingkan hari ke-1 kamu dengan hari ke-1000 orang lain. Bandingkan kamu hari ini dengan dirimu 1 minggu lalu!",
    ],
    motivationalInsight: goalTie,
    reminderPrompt: `Pengingat 15 menit sebelum "${title}": siapkan alat/catatan, minum segelas air, dan tentukan 1 modul checklist target sesi ini.`,
  };
}

/**
 * Dynamically build a measurable, age-calibrated Activity Blueprint for ANY schedule cell.
 */
export function buildActivityBlueprint(
  block: ScheduleBlock,
  learnerAge: number,
  longTermGoal?: string,
  locale: string = "en",
  gradeLabel?: string | null
): ActivityBlueprint {
  const band = getAgeBandForAge(learnerAge);
  const locBand = localizeAgeBand(band.key, locale);
  const localizedTitle = localizeScheduleBlockTitle(
    block.objectTitle,
    locale,
    block.i18nTitles,
    gradeLabel
  );
  const skill = block.skillSlug ? getSkillBySlug(block.skillSlug, locale) : undefined;
  const sessionMin = Math.max(15, block.endMin - block.startMin);

  const isId = locale === "id";
  let modules: SyllabusModuleItem[] = [];
  if (skill) {
    const ageMilestone = extractAgeMilestoneText(skill, learnerAge);
    if (ageMilestone) {
      modules.push({
        id: `milestone-${band.key}-${skill.slug}`,
        title: isId ? `Target Tahap Umur ${locBand.label}` : `Age Stage Target (${locBand.label})`,
        objective: ageMilestone,
        estimatedMin: sessionMin,
        kind: "milestone",
      });
    }
    const instrMods = extractInstructionModules(skill);
    const methMods = extractMethodologyModules(skill, Math.max(2, 6 - instrMods.length));
    modules = [...modules, ...instrMods, ...methMods].slice(0, 7);
  }

  if (modules.length === 0) {
    modules = isId
      ? [
          {
            id: `step-1-prep`,
            title: "Pemanasan & Tujuan Sesi (5 menit)",
            objective: `Tentukan 1 hasil konkret yang ingin dicapai dalam sesi "${localizedTitle}".`,
            estimatedMin: 5,
            kind: "foundation",
          },
          {
            id: `step-2-focus`,
            title: "Latihan Inti Terstruktur (Deliberate Practice)",
            objective:
              block.notes || `Fokus berlatih bagian paling menantang dari "${localizedTitle}" tanpa distraksi.`,
            estimatedMin: Math.max(15, sessionMin - 10),
            kind: "core",
          },
          {
            id: `step-3-recall`,
            title: "Active Recall & Evaluasi 5 Menit",
            objective: "Tutup catatan/alat, rangkum 1 hal yang meningkat & 1 target untuk sesi berikutnya.",
            estimatedMin: 5,
            kind: "milestone",
          },
        ]
      : [
          {
            id: `step-1-prep`,
            title: "Warm-Up & Session Goal (5 min)",
            objective: `Pick 1 concrete outcome to achieve during "${localizedTitle}".`,
            estimatedMin: 5,
            kind: "foundation",
          },
          {
            id: `step-2-focus`,
            title: "Structured Core Deliberate Practice",
            objective:
              block.notes || `Focus deeply on the highest-leverage part of "${localizedTitle}" with zero distractions.`,
            estimatedMin: Math.max(15, sessionMin - 10),
            kind: "core",
          },
          {
            id: `step-3-recall`,
            title: "5-Minute Active Recall & Debrief",
            objective: "Close your notes, recap 1 win from today, and set 1 target for next session.",
            estimatedMin: 5,
            kind: "milestone",
          },
        ];
  }

  const graphRel = block.skillSlug ? SKILL_GRAPH_MAP[block.skillSlug] : undefined;
  const prerequisites = (graphRel?.prerequisites ?? [])
    .map((slug) => getSkillBySlug(slug, locale)?.title || slug)
    .slice(0, 4);
  const unlocks = (graphRel?.unlocks ?? [])
    .map((slug) => getSkillBySlug(slug, locale)?.title || slug)
    .slice(0, 4);

  const references = [
    ...curatedCategoryReferences(block.category, localizedTitle, learnerAge),
    ...parseBookReferences(skill, locBand.label),
  ];

  const targetMasteryWeeks =
    block.category === "sabbath" || block.category === "rest"
      ? 52
      : learnerAge <= 12
      ? 6
      : 8;

  const targetWeeklySessions =
    block.category === "math" || block.category === "music"
      ? 5
      : block.category === "sports"
      ? 3
      : 2;

  const formattedUserGrade = formatUserGradeLabel(gradeLabel, locale);

  return {
    blockId: block.id,
    skillSlug: block.skillSlug ?? null,
    title: localizedTitle,
    ageBandLabel: formattedUserGrade
      ? `${locBand.label} · ${formattedUserGrade}`
      : `${locBand.label} · ${locBand.gradeLabel}`,
    targetSessionMin: sessionMin,
    targetWeeklySessions,
    targetMasteryWeeks,
    measurableTarget: isId
      ? `Selesaikan ${modules.length} modul silabus dalam ${targetMasteryWeeks} minggu (${targetWeeklySessions}x/minggu × ${sessionMin} menit).`
      : `Complete ${modules.length} syllabus modules in ${targetMasteryWeeks} weeks (${targetWeeklySessions}x/week × ${sessionMin} min).`,
    modules,
    references,
    mindset: buildMindsetSupport(block.category, localizedTitle, learnerAge, longTermGoal, locale),
    prerequisites,
    unlocks,
  };
}
