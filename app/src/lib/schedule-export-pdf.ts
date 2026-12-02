"use client";

import type {
  ActivitySyllabusProgress,
  LearnerProfile,
  ScheduleBlock,
  ScheduleCategory,
  SunsetWindow,
} from "@/types/schedule";
import { buildActivityBlueprint } from "./activity-syllabus";
import { localizeScheduleBlockTitle } from "./schedule-i18n";
import { minutesToHHMM } from "./sunset-sabbath";

interface CategoryVisual {
  accent: string;
  tint: string;
  border: string;
  svgPath: string;
}

const CATEGORY_VISUALS: Record<ScheduleCategory, CategoryVisual> = {
  math: {
    accent: "#1d4ed8",
    tint: "#eff6ff",
    border: "#bfdbfe",
    svgPath:
      '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
  },
  music: {
    accent: "#be185d",
    tint: "#fdf2f8",
    border: "#fbcfe8",
    svgPath:
      '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  },
  sports: {
    accent: "#047857",
    tint: "#ecfdf5",
    border: "#a7f3d0",
    svgPath:
      '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>',
  },
  ai_tech: {
    accent: "#0f766e",
    tint: "#f0fdfa",
    border: "#99f6e4",
    svgPath:
      '<rect width="16" height="16" x="4" y="4" rx="2"/><rect width="6" height="6" x="9" y="9" rx="1"/><path d="M15 2v2"/><path d="M15 20v2"/><path d="M2 15h2"/><path d="M2 9h2"/><path d="M20 15h2"/><path d="M20 9h2"/><path d="M9 2v2"/><path d="M9 20v2"/>',
  },
  finance_biz: {
    accent: "#b45309",
    tint: "#fffbeb",
    border: "#fde68a",
    svgPath: '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>',
  },
  communication: {
    accent: "#c2410c",
    tint: "#fff7ed",
    border: "#fed7aa",
    svgPath: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  },
  learning_meta: {
    accent: "#6d28d9",
    tint: "#f3f0ff",
    border: "#d8c7ff",
    svgPath:
      '<path d="M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z"/><path d="M12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Z"/>',
  },
  wellness: {
    accent: "#047857",
    tint: "#ecfdf5",
    border: "#a7f3d0",
    svgPath:
      '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
  },
  school: {
    accent: "#1d4ed8",
    tint: "#eff6ff",
    border: "#bfdbfe",
    svgPath:
      '<path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z"/><path d="M22 10v6"/><path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5"/>',
  },
  sabbath: {
    accent: "#6d28d9",
    tint: "#f3f0ff",
    border: "#d8c7ff",
    svgPath:
      '<path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/>',
  },
  play: {
    accent: "#0f766e",
    tint: "#f0fdfa",
    border: "#99f6e4",
    svgPath:
      '<line x1="6" x2="10" y1="11" y2="11"/><line x1="8" x2="8" y1="9" y2="13"/><line x1="15" x2="15.01" y1="12" y2="12"/><line x1="18" x2="18.01" y1="10" y2="10"/><path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z"/>',
  },
  rest: {
    accent: "#52525b",
    tint: "#f4f4f5",
    border: "#e4e4e7",
    svgPath: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  },
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderCatSvg(cat: ScheduleCategory): string {
  const vis = CATEGORY_VISUALS[cat] ?? CATEGORY_VISUALS.learning_meta;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="${vis.accent}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${vis.svgPath}</svg>`;
}

/**
 * Generates an editorial A4 Landscape Designer PDF with crisp vector SVG icons,
 * color-coded category rails, NOAA sunset badges, syllabus progress bars, and print-exact CSS.
 */
export function exportScheduleToDesignerPDF(params: {
  blocks: ScheduleBlock[];
  profile: LearnerProfile;
  syllabusMap: Record<string, ActivitySyllabusProgress>;
  sabbathWindow: SunsetWindow;
  days: string[];
  activeAge: number;
  gradeLabel: string;
  modeLabel: string;
  locale: string;
  categoryLabels: Record<ScheduleCategory, string>;
}): boolean {
  if (typeof window === "undefined") return false;
  const {
    blocks,
    profile,
    syllabusMap,
    sabbathWindow,
    days,
    activeAge,
    gradeLabel,
    modeLabel,
    locale,
    categoryLabels,
  } = params;

  let totalActiveMin = 0;
  let totalDoneMods = 0;
  const uniqueSkills = new Set<string>();
  const byCategory = new Map<ScheduleCategory, number>();

  for (const b of blocks) {
    const dur = Math.max(0, b.endMin - b.startMin);
    if (b.category !== "rest" && b.category !== "school") {
      totalActiveMin += dur;
      byCategory.set(b.category, (byCategory.get(b.category) ?? 0) + dur);
    }
    if (b.skillSlug) uniqueSkills.add(b.skillSlug);
    totalDoneMods += syllabusMap[b.id]?.checkedModuleIds?.length ?? 0;
  }

  const topCats = Array.from(byCategory.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);

  const columnsHtml = days
    .map((dayName, dayIdx) => {
      const dayItems = blocks
        .filter((b) => b.dayOfWeek === dayIdx)
        .sort((a, b) => a.startMin - b.startMin);
      const isSabbathDay = profile.sabbathEnabled && dayIdx === profile.sabbathEndDow;
      const isFriday = profile.sabbathEnabled && dayIdx === profile.sabbathStartDow;

      const badgeHtml = isFriday
        ? `<span class="day-badge sunset">☀ ${minutesToHHMM(sabbathWindow.fridaySunsetMin)}</span>`
        : isSabbathDay
          ? `<span class="day-badge sabbath">✦ ${minutesToHHMM(sabbathWindow.saturdaySunsetMin)}</span>`
          : "";

      const cardsHtml = dayItems
        .map((b) => {
          const vis = CATEGORY_VISUALS[b.category] ?? CATEGORY_VISUALS.learning_meta;
          const title = localizeScheduleBlockTitle(b.objectTitle, locale, b.i18nTitles);
          const bp = buildActivityBlueprint(b, activeAge, profile.longTermGoal, locale);
          const syl = syllabusMap[b.id];
          const totalMods = bp.modules.length + (syl?.customModules?.length ?? 0);
          const doneMods = syl?.checkedModuleIds?.length ?? 0;
          const pct = totalMods > 0 ? Math.round((doneMods / totalMods) * 100) : 0;

          return `
            <div class="card" style="border-color:${vis.border};">
              <div class="rail" style="background:${vis.accent};"></div>
              <div class="card-body">
                <div class="card-top">
                  <span class="time-pill">${minutesToHHMM(b.startMin)}–${minutesToHHMM(b.endMin)}</span>
                  <span class="icon-chip" style="background:${vis.tint};border-color:${vis.border};">${renderCatSvg(b.category)}</span>
                </div>
                <div class="card-title">${escapeHtml(title)}</div>
                ${
                  b.category !== "rest"
                    ? `<div class="progress-row">
                        <span>${doneMods}/${totalMods}</span>
                        <span>${pct}%</span>
                      </div>
                      <div class="progress-track">
                        <div class="progress-fill" style="width:${pct}%;background:${vis.accent};"></div>
                      </div>`
                    : ""
                }
              </div>
            </div>`;
        })
        .join("");

      return `
        <div class="day-col ${isSabbathDay ? "sabbath-col" : ""}">
          <div class="day-head">
            <span>${escapeHtml(dayName)}</span>
            ${badgeHtml}
          </div>
          <div class="day-list">${cardsHtml || '<div class="empty-slot">—</div>'}</div>
        </div>`;
    })
    .join("");

  const legendHtml = topCats
    .map(([cat, mins]) => {
      const vis = CATEGORY_VISUALS[cat] ?? CATEGORY_VISUALS.learning_meta;
      return `<span class="legend-chip" style="background:${vis.tint};border-color:${vis.border};color:${vis.accent};">
        ${renderCatSvg(cat)}
        <span>${escapeHtml(categoryLabels[cat] || cat)}: ${(mins / 60).toFixed(1)}h</span>
      </span>`;
    })
    .join("");

  const generatedDate = new Date().toLocaleDateString(locale === "id" ? "id-ID" : "en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

  const html = `<!DOCTYPE html>
<html lang="${escapeHtml(locale)}">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(profile.displayName)} — Weekly Schedule PDF</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700&family=JetBrains+Mono:wght@500;600&family=Lexend:wght@600;700&display=swap" rel="stylesheet" />
  <style>
    @page { size: A4 landscape; margin: 8mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body {
      margin: 0;
      padding: 14px 16px;
      font-family: 'Figtree', system-ui, -apple-system, sans-serif;
      background: #faf9f5;
      color: #18181b;
    }
    .sheet-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
      padding: 12px 16px;
      background: #ffffff;
      border: 1px solid #e1dfd6;
      border-radius: 12px;
      margin-bottom: 10px;
    }
    .brand-row { display: flex; align-items: center; gap: 10px; }
    .avatar {
      width: 34px; height: 34px; border-radius: 999px;
      display: flex; align-items: center; justify-content: center;
      color: #fff; font-family: 'Lexend', sans-serif; font-weight: 700; font-size: 14px;
      flex-shrink: 0;
    }
    h1 {
      margin: 0; font-family: 'Lexend', sans-serif; font-size: 17px;
      letter-spacing: -0.02em; color: #18181b;
    }
    .subtitle { margin: 2px 0 0; font-size: 11px; color: #52525b; }
    .meta-pills { display: flex; flex-wrap: wrap; gap: 6px; justify-content: flex-end; }
    .pill {
      display: inline-flex; align-items: center; gap: 4px;
      padding: 3px 8px; border-radius: 6px; border: 1px solid #e1dfd6;
      background: #f6f5f0; font-size: 10px; font-weight: 600; color: #18181b;
      font-family: 'JetBrains Mono', monospace;
    }
    .pill.purple { background: #f3f0ff; border-color: #d8c7ff; color: #6d28d9; }
    .pill.amber { background: #fffbeb; border-color: #fde68a; color: #b45309; }
    .pill.green { background: #ecfdf5; border-color: #a7f3d0; color: #047857; }
    .legend-bar {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
      gap: 6px; margin-bottom: 10px; padding: 6px 10px;
      background: #ffffff; border: 1px solid #e1dfd6; border-radius: 9px;
    }
    .legend-group { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }
    .legend-chip {
      display: inline-flex; align-items: center; gap: 4px;
      padding: 2px 7px; border-radius: 5px; border: 1px solid;
      font-size: 9.5px; font-weight: 600;
    }
    .kpi-text { font-size: 10px; font-weight: 600; color: #3f3f46; font-family: 'JetBrains Mono', monospace; }
    .board {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      gap: 7px;
    }
    .day-col {
      background: #ffffff;
      border: 1px solid #e1dfd6;
      border-radius: 10px;
      padding: 7px;
      display: flex;
      flex-direction: column;
      gap: 5px;
      break-inside: avoid;
    }
    .sabbath-col { background: #f8f5ff; border-color: #d8c7ff; }
    .day-head {
      display: flex; align-items: center; justify-content: space-between; gap: 4px;
      padding-bottom: 5px; border-bottom: 1px solid #eceae2;
      font-family: 'Lexend', sans-serif; font-size: 11px; font-weight: 700; color: #18181b;
    }
    .day-badge {
      font-family: 'JetBrains Mono', monospace; font-size: 8.5px; font-weight: 600;
      padding: 1px 4px; border-radius: 4px; white-space: nowrap;
    }
    .day-badge.sunset { background: #fffbeb; color: #b45309; }
    .day-badge.sabbath { background: #f3f0ff; color: #6d28d9; }
    .day-list { display: flex; flex-direction: column; gap: 5px; }
    .card {
      display: flex; overflow: hidden; background: #ffffff;
      border: 1px solid #e1dfd6; border-radius: 7px;
      break-inside: avoid;
    }
    .rail { width: 3px; flex-shrink: 0; }
    .card-body { flex: 1; min-width: 0; padding: 5px 6px; }
    .card-top { display: flex; align-items: center; justify-content: space-between; gap: 4px; margin-bottom: 3px; }
    .time-pill {
      font-family: 'JetBrains Mono', monospace; font-size: 8.5px; font-weight: 600;
      color: #52525b; white-space: nowrap;
    }
    .icon-chip {
      width: 17px; height: 17px; border-radius: 4px; border: 1px solid;
      display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;
    }
    .card-title { font-size: 9.5px; font-weight: 600; line-height: 1.25; color: #18181b; word-break: break-word; }
    .progress-row {
      display: flex; justify-content: space-between; margin-top: 4px;
      font-family: 'JetBrains Mono', monospace; font-size: 8px; color: #71717a;
    }
    .progress-track { height: 3px; background: #e4e4e7; border-radius: 999px; overflow: hidden; margin-top: 2px; }
    .progress-fill { height: 100%; border-radius: 999px; }
    .empty-slot { text-align: center; padding: 12px 0; color: #a1a1aa; font-size: 11px; }
    .sheet-footer {
      margin-top: 8px; display: flex; justify-content: space-between;
      font-size: 9px; color: #71717a; font-family: 'JetBrains Mono', monospace;
    }
    .print-toolbar {
      display: flex; justify-content: flex-end; gap: 8px; margin-bottom: 10px;
    }
    .print-btn {
      padding: 7px 14px; border-radius: 8px; border: none; background: #6d28d9;
      color: #fff; font-weight: 600; font-size: 12px; cursor: pointer;
    }
    @media print {
      body { padding: 0; background: #ffffff; }
      .print-toolbar { display: none !important; }
    }
  </style>
</head>
<body>
  <div class="print-toolbar">
    <button class="print-btn" onclick="window.print()">Save as PDF / Print</button>
  </div>
  <header class="sheet-header">
    <div class="brand-row">
      <div class="avatar" style="background:${escapeHtml(profile.avatarColor || "#6d28d9")};">
        ${escapeHtml((profile.displayName || "S")[0].toUpperCase())}
      </div>
      <div>
        <h1>${escapeHtml(profile.displayName)} — ${escapeHtml(modeLabel)}</h1>
        <p class="subtitle">${escapeHtml(profile.longTermGoal || "Human Skill Tree · Dynamic Learning Schedule OS")}</p>
      </div>
    </div>
    <div class="meta-pills">
      <span class="pill purple">Age ${activeAge} · ${escapeHtml(gradeLabel)}</span>
      <span class="pill amber">Sunset ${minutesToHHMM(sabbathWindow.fridaySunsetMin)} · ${escapeHtml(profile.cityName)}</span>
      <span class="pill green">${blocks.length} Blocks · ${(totalActiveMin / 60).toFixed(1)}h Active</span>
    </div>
  </header>

  <div class="legend-bar">
    <div class="legend-group">${legendHtml}</div>
    <div class="kpi-text">${uniqueSkills.size} Skills · ${totalDoneMods} Modules Checked</div>
  </div>

  <main class="board">${columnsHtml}</main>

  <footer class="sheet-footer">
    <span>ScheduleX · Human Skill Tree OS (ULID + O(1) Cursor Architecture)</span>
    <span>Generated ${escapeHtml(generatedDate)} · Profile ${escapeHtml(profile.id.slice(0, 10))}…</span>
  </footer>

  <script>
    window.addEventListener('load', () => {
      setTimeout(() => { try { window.print(); } catch (e) {} }, 450);
    });
  </script>
</body>
</html>`;

  const win = window.open("", "_blank", "noopener,noreferrer,width=1240,height=840");
  if (win) {
    win.document.open();
    win.document.write(html);
    win.document.close();
    return true;
  }

  // Popup-blocked fallback: hidden iframe print
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow?.document;
  if (!doc) return false;
  doc.open();
  doc.write(html);
  doc.close();
  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => iframe.remove(), 2000);
  }, 450);
  return true;
}

/**
 * Copies a richly formatted HTML + TSV table to the clipboard so pressing Ctrl+V inside
 * Google Sheets (https://sheets.new) creates a styled, color-coded spreadsheet instantly!
 */
export async function copyScheduleForGoogleSheets(params: {
  blocks: ScheduleBlock[];
  profile: LearnerProfile;
  syllabusMap: Record<string, ActivitySyllabusProgress>;
  days: string[];
  activeAge: number;
  locale: string;
  categoryLabels: Record<ScheduleCategory, string>;
}): Promise<boolean> {
  const { blocks, profile, syllabusMap, days, activeAge, locale, categoryLabels } = params;
  const sorted = [...blocks].sort((a, b) =>
    a.dayOfWeek !== b.dayOfWeek ? a.dayOfWeek - b.dayOfWeek : a.startMin - b.startMin
  );

  const headers = [
    "Day",
    "Start",
    "End",
    "Duration (m)",
    "Activity / Skill",
    "Category",
    "Progress",
    "Sabbath Policy",
    "Notes",
  ];

  const tsvLines = [headers.join("\t")];
  const htmlRows = sorted
    .map((b) => {
      const vis = CATEGORY_VISUALS[b.category] ?? CATEGORY_VISUALS.learning_meta;
      const title = localizeScheduleBlockTitle(b.objectTitle, locale, b.i18nTitles);
      const bp = buildActivityBlueprint(b, activeAge, profile.longTermGoal, locale);
      const syl = syllabusMap[b.id];
      const totalMods = bp.modules.length + (syl?.customModules?.length ?? 0);
      const doneMods = syl?.checkedModuleIds?.length ?? 0;
      const pct = totalMods > 0 ? `${Math.round((doneMods / totalMods) * 100)}%` : "—";
      const dur = Math.max(0, b.endMin - b.startMin);
      const catLabel = categoryLabels[b.category] || b.category;
      const dayLabel = days[b.dayOfWeek] || String(b.dayOfWeek);

      tsvLines.push(
        [
          dayLabel,
          minutesToHHMM(b.startMin),
          minutesToHHMM(b.endMin),
          String(dur),
          title,
          catLabel,
          pct,
          b.sabbathPolicy,
          (b.notes || "").replace(/[\t\r\n]+/g, " "),
        ].join("\t")
      );

      return `<tr>
        <td style="padding:6px 10px;border:1px solid #d6d3c9;font-weight:600;">${escapeHtml(dayLabel)}</td>
        <td style="padding:6px 10px;border:1px solid #d6d3c9;font-family:monospace;">${minutesToHHMM(b.startMin)}</td>
        <td style="padding:6px 10px;border:1px solid #d6d3c9;font-family:monospace;">${minutesToHHMM(b.endMin)}</td>
        <td style="padding:6px 10px;border:1px solid #d6d3c9;font-family:monospace;text-align:right;">${dur}</td>
        <td style="padding:6px 10px;border:1px solid #d6d3c9;font-weight:600;">${escapeHtml(title)}</td>
        <td style="padding:6px 10px;border:1px solid #d6d3c9;background:${vis.tint};color:${vis.accent};font-weight:600;">${escapeHtml(catLabel)}</td>
        <td style="padding:6px 10px;border:1px solid #d6d3c9;font-family:monospace;text-align:center;">${pct}</td>
        <td style="padding:6px 10px;border:1px solid #d6d3c9;">${escapeHtml(b.sabbathPolicy)}</td>
        <td style="padding:6px 10px;border:1px solid #d6d3c9;color:#52525b;">${escapeHtml(b.notes || "")}</td>
      </tr>`;
    })
    .join("");

  const htmlTable = `<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:12px;">
    <thead>
      <tr style="background:#18181b;color:#ffffff;">
        ${headers.map((h) => `<th style="padding:8px 10px;border:1px solid #18181b;text-align:left;">${h}</th>`).join("")}
      </tr>
    </thead>
    <tbody>${htmlRows}</tbody>
  </table>`;

  const tsvText = tsvLines.join("\n");

  try {
    if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([htmlTable], { type: "text/html" }),
          "text/plain": new Blob([tsvText], { type: "text/plain" }),
        }),
      ]);
      return true;
    }
    await navigator.clipboard.writeText(tsvText);
    return true;
  } catch {
    return false;
  }
}
