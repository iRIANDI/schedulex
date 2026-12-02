/**
 * ============================================================================
 * Human Skill Tree — Google Sheets 2-Way Companion Bridge v3.0 (2026)
 * ============================================================================
 *
 * MENDUKUNG 2 MODE SEKALIGUS + 3 TAB OTOMATIS + AUTO-SYNC TRIGGER:
 *   Tab 1: Jadwal_Mingguan   (18 kolom lengkap: ULID PK, Profile, Hari, Jam, Sabat, Versi)
 *   Tab 2: Silabus_Progres   (Checklist modul terukur & target penguasaan per kegiatan)
 *   Tab 3: Ringkasan_Mingguan (Formula otomatis total jam per kategori & hari)
 *
 * ────────────────────────────────────────────────────────────────────────────
 * MODE A — ZERO-BACKEND DIRECT SYNC (Bekerja bahkan saat app di Localhost!):
 *   1. Buka Google Sheets baru → Extensions → Apps Script → Tempel seluruh kode ini.
 *   2. Klik Save (Ctrl+S) → Deploy → New deployment → Web app:
 *        - Execute as: Me
 *        - Who has access: Anyone
 *   3. Salin URL Web App (https://script.google.com/macros/s/.../exec),
 *      tempel ke kolom Webhook di halaman /schedule → panel "Sheets & Ekspor".
 *   4. Klik "Push ke Sheets" atau "Pull dari Sheets" langsung dari aplikasi!
 *
 * MODE B — CLOUD SYNC 2-ARAH DENGAN NEXT.JS + SUPABASE (Setelah Deploy Online):
 *   1. Isi APP_SYNC_URL, SYNC_SECRET (sama dengan SCHEDULE_SYNC_SECRET di server),
 *      dan SYNC_USER_ID (UUID user Supabase Anda).
 *   2. Refresh Google Sheets → buka menu "Human Skill Tree" di toolbar:
 *        - Tarik Jadwal dari Cloud (O(1) Cursor Sync)
 *        - Kirim Perubahan ke Cloud
 *        - Pasang Auto-Sync Setiap 15 Menit
 * ============================================================================
 */

const APP_SYNC_URL = "https://YOUR_DOMAIN.vercel.app/api/schedule/sync";
const SYNC_SECRET = "YOUR_OPTIONAL_WEBHOOK_TOKEN";
const SYNC_USER_ID = ""; // Opsional untuk Mode B (UUID akun Supabase Anda)

const SHEET_SCHEDULE = "Jadwal_Mingguan";
const SHEET_SYLLABUS = "Silabus_Progres";
const SHEET_SUMMARY = "Ringkasan_Mingguan";

const HEADERS_SCHEDULE = [
  "ID_ULID",
  "Profile_ID",
  "Profile_Name",
  "Day_Index",
  "Day_Name",
  "Start_Local",
  "End_Local",
  "Duration_Min",
  "Object_Title",
  "Catalog_Object_ID",
  "Skill_Slug",
  "Category",
  "Mode_Preset",
  "Is_Locked",
  "Sabbath_Policy",
  "Target_Age_Band",
  "Notes",
  "Completed_Dates",
  "Version",
  "Updated_At",
];

const HEADERS_SYLLABUS = [
  "Progress_ULID",
  "Profile_ID",
  "Block_ID",
  "Skill_Slug",
  "Checked_Module_Count",
  "Checked_Module_IDs",
  "Target_Weeks",
  "Reminder_Enabled",
  "Reminder_Min_Before",
  "Updated_At",
];

const DAYS_ID = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];
const DAYS_EN = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("Human Skill Tree")
    .addItem("Pull Schedule from Cloud (O(1) Cursor)", "pullFromHumanSkillTree")
    .addItem("Push Sheet Edits to Cloud", "pushToHumanSkillTree")
    .addSeparator()
    .addItem("Rebuild Summary Dashboard Tab", "rebuildSummarySheet")
    .addItem("Install 15-Min Auto-Sync Trigger", "installAutoSyncTrigger")
    .addItem("Remove Auto-Sync Triggers", "removeAutoSyncTriggers")
    .addToUi();
}

function fmtTime_(m) {
  const safe = Math.max(0, Math.min(1439, Number(m) || 0));
  return (
    String(Math.floor(safe / 60)).padStart(2, "0") +
    ":" +
    String(safe % 60).padStart(2, "0")
  );
}

function parseMin_(v) {
  if (v instanceof Date) return v.getHours() * 60 + v.getMinutes();
  const str = String(v || "08:00").trim();
  const parts = str.split(":");
  const h = Math.max(0, Math.min(23, Number(parts[0] || 0)));
  const m = Math.max(0, Math.min(59, Number(parts[1] || 0)));
  return h * 60 + m;
}

function parseDayIndex_(rawIdx, rawName) {
  if (rawIdx !== "" && rawIdx !== null && rawIdx !== undefined && !isNaN(Number(rawIdx))) {
    return Math.max(0, Math.min(6, Number(rawIdx)));
  }
  const low = String(rawName || "").trim().toLowerCase();
  for (let i = 0; i < 7; i++) {
    if (low === DAYS_ID[i].toLowerCase() || low === DAYS_EN[i].toLowerCase()) return i;
  }
  return 0;
}

function formatScheduleSheet_(sheet, rowCount) {
  sheet.setFrozenRows(1);
  const headerRange = sheet.getRange(1, 1, 1, HEADERS_SCHEDULE.length);
  headerRange
    .setBackground("#18181b")
    .setFontColor("#ffffff")
    .setFontWeight("bold");

  if (rowCount > 1) {
    // Highlight Sabbath rows softly
    const dataRange = sheet.getRange(2, 1, rowCount - 1, HEADERS_SCHEDULE.length);
    const values = dataRange.getValues();
    const bgs = values.map((r) => {
      const policy = String(r[14] || "");
      const dayIdx = Number(r[3] || 0);
      if (policy === "worship_allowed" || dayIdx === 5) {
        return Array(HEADERS_SCHEDULE.length).fill("#f3f0ff");
      }
      if (String(r[11] || "") === "rest") {
        return Array(HEADERS_SCHEDULE.length).fill("#f5f5f4");
      }
      return Array(HEADERS_SCHEDULE.length).fill("#ffffff");
    });
    dataRange.setBackgrounds(bgs);
  }
  sheet.autoResizeColumns(3, 10);
}

function writeBlocksToSheet_(blocks, profileId, profileName) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_SCHEDULE) || ss.insertSheet(SHEET_SCHEDULE);
  sheet.clearContents();

  const sorted = blocks
    .filter((b) => !b.deletedAt)
    .sort((a, b) => Number(a.dayOfWeek || 0) - Number(b.dayOfWeek || 0) || Number(a.startMin || 0) - Number(b.startMin || 0));

  const rows = [HEADERS_SCHEDULE];
  sorted.forEach((b) => {
    const startMin = Number(b.startMin || 0);
    const endMin = Math.max(startMin + 5, Number(b.endMin || startMin + 30));
    const dayIdx = Math.max(0, Math.min(6, Number(b.dayOfWeek || 0)));
    rows.push([
      b.id || "",
      b.profileId || profileId || "",
      profileName || "",
      dayIdx,
      DAYS_ID[dayIdx] || "Senin",
      fmtTime_(startMin),
      fmtTime_(endMin),
      endMin - startMin,
      b.objectTitle || "",
      b.catalogObjectId || "",
      b.skillSlug || "",
      b.category || "learning_meta",
      b.modePreset || "normal",
      b.isLocked ? "TRUE" : "FALSE",
      b.sabbathPolicy || "protect",
      b.targetAgeBand || "all",
      b.notes || "",
      Array.isArray(b.completedDates) ? b.completedDates.join(";") : "",
      Number(b.version || 1),
      b.updatedAt || new Date().toISOString(),
    ]);
  });

  sheet.getRange(1, 1, rows.length, HEADERS_SCHEDULE.length).setValues(rows);
  formatScheduleSheet_(sheet, rows.length);
  rebuildSummarySheet();
  return rows.length - 1;
}

function writeSyllabusToSheet_(syllabusList) {
  if (!Array.isArray(syllabusList) || syllabusList.length === 0) return 0;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_SYLLABUS) || ss.insertSheet(SHEET_SYLLABUS);
  sheet.clearContents();

  const rows = [HEADERS_SYLLABUS];
  syllabusList.forEach((s) => {
    const ids = Array.isArray(s.checkedModuleIds) ? s.checkedModuleIds : [];
    rows.push([
      s.id || "",
      s.profileId || "",
      s.blockId || "",
      s.skillSlug || "",
      ids.length,
      ids.join(";"),
      Number(s.targetMasteryWeeks || 8),
      s.reminderEnabled ? "TRUE" : "FALSE",
      Number(s.reminderMinutesBefore || 15),
      s.updatedAt || new Date().toISOString(),
    ]);
  });

  sheet.getRange(1, 1, rows.length, HEADERS_SYLLABUS.length).setValues(rows);
  sheet.setFrozenRows(1);
  sheet
    .getRange(1, 1, 1, HEADERS_SYLLABUS.length)
    .setBackground("#047857")
    .setFontColor("#ffffff")
    .setFontWeight("bold");
  return rows.length - 1;
}

function rebuildSummarySheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sched = ss.getSheetByName(SHEET_SCHEDULE);
  if (!sched) return;

  const summary = ss.getSheetByName(SHEET_SUMMARY) || ss.insertSheet(SHEET_SUMMARY);
  summary.clearContents();

  const rows = [
    ["Human Skill Tree — Weekly Summary (Auto-Calculated)", "", ""],
    ["Last Updated", new Date().toISOString(), ""],
    ["", "", ""],
    ["Day", "Block Count", "Total Hours"],
  ];

  DAYS_ID.forEach((day, idx) => {
    rows.push([
      day,
      `=COUNTIF(${SHEET_SCHEDULE}!D2:D, ${idx})`,
      `=ROUND(SUMIF(${SHEET_SCHEDULE}!D2:D, ${idx}, ${SHEET_SCHEDULE}!H2:H)/60, 2)`,
    ]);
  });

  rows.push(["", "", ""]);
  rows.push(["Category", "Block Count", "Total Hours"]);
  const cats = [
    "math",
    "music",
    "sports",
    "ai_tech",
    "finance_biz",
    "communication",
    "learning_meta",
    "wellness",
    "school",
    "sabbath",
    "play",
    "rest",
  ];
  cats.forEach((c) => {
    rows.push([
      c,
      `=COUNTIF(${SHEET_SCHEDULE}!L2:L, "${c}")`,
      `=ROUND(SUMIF(${SHEET_SCHEDULE}!L2:L, "${c}", ${SHEET_SCHEDULE}!H2:H)/60, 2)`,
    ]);
  });

  summary.getRange(1, 1, rows.length, 3).setValues(rows);
  summary.getRange(1, 1, 1, 3).setFontWeight("bold").setBackground("#f3f0ff");
  summary.getRange(4, 1, 1, 3).setFontWeight("bold").setBackground("#18181b").setFontColor("#ffffff");
  summary.getRange(13, 1, 1, 3).setFontWeight("bold").setBackground("#18181b").setFontColor("#ffffff");
  summary.autoResizeColumns(1, 3);
}

function readBlocksFromSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_SCHEDULE);
  if (!sheet) return [];

  const values = sheet.getDataRange().getValues();
  if (values.length < 2) return [];

  // Backward compatible with v2 (16 cols) & v3 (20 cols)
  const isV3 = String(values[0][0] || "") === "ID_ULID";
  const blocks = [];

  for (let i = 1; i < values.length; i++) {
    const r = values[i];
    if (isV3) {
      if (!r[8]) continue;
      const startMin = parseMin_(r[5]);
      let endMin = parseMin_(r[6]);
      if (endMin <= startMin) endMin = Math.min(1439, startMin + (Number(r[7]) || 30));

      blocks.push({
        id: String(r[0] || "gs_" + i),
        profileId: r[1] ? String(r[1]) : undefined,
        dayOfWeek: parseDayIndex_(r[3], r[4]),
        startMin: startMin,
        endMin: endMin,
        objectTitle: String(r[8]),
        catalogObjectId: r[9] ? String(r[9]) : null,
        skillSlug: r[10] ? String(r[10]) : null,
        category: String(r[11] || "learning_meta"),
        modePreset: String(r[12] || "normal"),
        isLocked: String(r[13]).toUpperCase() === "TRUE",
        sabbathPolicy: String(r[14] || "protect"),
        targetAgeBand: String(r[15] || "all"),
        notes: String(r[16] || ""),
        completedDates: r[17] ? String(r[17]).split(";").filter(Boolean) : [],
        recurrenceType: "weekly",
        version: Math.max(1, Number(r[18] || 1)),
        updatedAt: r[19] ? String(r[19]) : new Date().toISOString(),
      });
    } else {
      if (!r[5]) continue;
      const startMin = parseMin_(r[3]);
      let endMin = parseMin_(r[4]);
      if (endMin <= startMin) endMin = Math.min(1439, startMin + 30);

      blocks.push({
        id: String(r[0] || "gs_" + i),
        dayOfWeek: parseDayIndex_(r[1], r[2]),
        startMin: startMin,
        endMin: endMin,
        objectTitle: String(r[5]),
        catalogObjectId: r[6] ? String(r[6]) : null,
        skillSlug: r[7] ? String(r[7]) : null,
        category: String(r[8] || "learning_meta"),
        modePreset: String(r[9] || "normal"),
        isLocked: String(r[10]).toUpperCase() === "TRUE",
        sabbathPolicy: String(r[11] || "protect"),
        targetAgeBand: String(r[12] || "all"),
        notes: String(r[13] || ""),
        completedDates: r[14] ? String(r[14]).split(";").filter(Boolean) : [],
        recurrenceType: "weekly",
        version: 1,
        updatedAt: r[15] ? String(r[15]) : new Date().toISOString(),
      });
    }
  }
  return blocks;
}

// ── MODE A: Web App Endpoints (Direct Browser <-> Google Sheets Sync) ──

function doGet(e) {
  const blocks = readBlocksFromSheet_();
  return ContentService.createTextOutput(
    JSON.stringify({ ok: true, schemaVersion: 3, count: blocks.length, blocks: blocks })
  ).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    const raw = e && e.postData ? e.postData.contents : "{}";
    const payload = JSON.parse(raw);
    const blocks = Array.isArray(payload.blocks) ? payload.blocks : [];
    const written = writeBlocksToSheet_(blocks, payload.profileId || "", payload.profileName || "");
    const sylCount = writeSyllabusToSheet_(payload.syllabusProgress || []);
    return ContentService.createTextOutput(
      JSON.stringify({
        ok: true,
        schemaVersion: 3,
        count: written,
        syllabusCount: sylCount,
        syncedAt: new Date().toISOString(),
      })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({ ok: false, error: String(err) })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}

// ── MODE B: Server Sync Menu Actions (O(1) Keyset Cursor Loop) ──

function buildSyncHeaders_() {
  const headers = { "x-sync-token": SYNC_SECRET };
  if (SYNC_USER_ID) headers["x-user-id"] = SYNC_USER_ID;
  return headers;
}

function pullFromHumanSkillTree() {
  const allBlocks = [];
  let cursor = null;

  for (let page = 0; page < 25; page++) {
    let url = APP_SYNC_URL + "?limit=200";
    if (cursor) url += "&cursor=" + encodeURIComponent(cursor);

    const res = UrlFetchApp.fetch(url, {
      method: "get",
      headers: buildSyncHeaders_(),
      muteHttpExceptions: true,
    });
    const payload = JSON.parse(res.getContentText());
    if (!payload || !Array.isArray(payload.blocks)) {
      throw new Error("Invalid sync response: " + res.getContentText());
    }
    payload.blocks.forEach((b) => allBlocks.push(b));
    if (!payload.hasMore || !payload.nextCursor) break;
    cursor = payload.nextCursor;
  }

  writeBlocksToSheet_(allBlocks, "", "Cloud Sync");
}

function pushToHumanSkillTree() {
  const blocks = readBlocksFromSheet_();
  if (blocks.length === 0) return;

  const res = UrlFetchApp.fetch(APP_SYNC_URL, {
    method: "post",
    contentType: "application/json",
    headers: buildSyncHeaders_(),
    payload: JSON.stringify({
      source: "google_sheets_v3",
      profileId: blocks[0].profileId || undefined,
      blocks: blocks,
    }),
    muteHttpExceptions: true,
  });

  if (res.getResponseCode() >= 300) {
    throw new Error("Push failed (" + res.getResponseCode() + "): " + res.getContentText());
  }
}

function installAutoSyncTrigger() {
  removeAutoSyncTriggers();
  ScriptApp.newTrigger("pullFromHumanSkillTree")
    .timeBased()
    .everyMinutes(15)
    .create();
}

function removeAutoSyncTriggers() {
  ScriptApp.getProjectTriggers().forEach((tr) => {
    if (tr.getHandlerFunction() === "pullFromHumanSkillTree") {
      ScriptApp.deleteTrigger(tr);
    }
  });
}
