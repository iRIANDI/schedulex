import { test, expect } from "@playwright/test";

test.describe("ScheduleX Core E2E Smoke Suite", () => {
  test("landing page (/) shows interactive AI Studio without pre-filled table, converts documents via MarkItDown, and generates syllabus & schedule", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const preloadWarnings: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
      if (msg.type() === "warning" && /preload/i.test(msg.text())) preloadWarnings.push(msg.text());
    });

    await page.goto("/id", { waitUntil: "networkidle" });

    // 1. Landing page must NOT render the pre-filled weekly schedule table
    await expect(page.locator("[data-day-col]")).toHaveCount(0);
    await expect(page.locator("[data-landing-hero]")).toBeVisible();
    await expect(page.locator("[data-landing-profile-wizard]")).toBeVisible();
    await expect(page.locator("[data-landing-skill-picker]")).toBeVisible();
    await expect(page.locator("[data-landing-prompt-studio]")).toBeVisible();

    // 2. Profile wizard dynamically recalculates age on birthDate change + supports nationality & gender
    await page.locator("[data-landing-birthdate]").fill("2006-03-15");
    await expect(page.locator("[data-computed-age-badge]")).toContainText(/20/);
    await page.locator("[data-landing-nationality]").selectOption("Singapore");
    await page.getByRole("radio", { name: "Perempuan" }).click();

    // 3. Multi-select Skill Tree + Level Packages
    await page.locator('[data-level-package="mastery"]').click();
    await expect(page.locator('[data-level-package="mastery"]')).toHaveAttribute("aria-checked", "true");
    await page.locator('[data-skill-option="03-data-analysis-stats"]').click();
    await expect(page.locator("[data-selected-skills-count]")).toContainText(/4 skill dipilih/i);

    // 4. MarkItDown document conversion endpoint converts CSV -> clean Markdown without AI
    const convertRes = await page.request.post("/api/convert/document", {
      multipart: {
        file: {
          name: "silabus-test.csv",
          mimeType: "text/csv",
          buffer: Buffer.from("Minggu,Topik,Durasi\n1,Logika Matematika,45m\n2,Dasar AI,60m", "utf-8"),
        },
      },
    });
    expect(convertRes.status()).toBe(200);
    const converted = await convertRes.json();
    expect(converted.ok).toBe(true);
    expect(converted.markdown).toContain("| Minggu | Topik | Durasi |");

    // 5. Default timing mode is "Otomatis dari Prompt" (manual slider hidden so it never contradicts prompt!)
    await expect(page.locator('[data-timing-mode="auto_prompt"]')).toHaveAttribute("aria-checked", "true");
    await expect(page.locator("[data-manual-timing-panel]")).toHaveAttribute("data-open", "false");

    // Enter complex prompt with explicit days, 16:00–18:00 WITA, residential address & 15m travel -> live detection + UU PDP shield!
    await page
      .locator("[data-landing-prompt]")
      .fill(
        "Rumah saya di Guwang Ketewel, latihan Matematika Senin sampai Jumat, Piano 30 menit Senin sampai Jumat, Les Badminton 2 jam Rabu dan Jumat pukul 16.00 WITA sampai 18.00 WITA sekitar 15 menit dari rumah, dan pengenalan AI seru 6 jam per minggu di sore hari."
      );
    await expect(page.locator("[data-prompt-timing-preview]")).toBeVisible();
    await expect(page.locator("[data-prompt-timing-preview]")).toContainText("16:00–18:00");
    await expect(page.locator("[data-prompt-timing-preview]")).toContainText("WITA");
    await expect(page.locator("[data-prompt-timing-preview]")).toContainText("Berangkat 15m");
    await expect(page.locator("[data-uupdp-address-shield]")).toBeVisible();

    // Verify optional Manual mode toggles open & closes cleanly
    await page.locator('[data-timing-mode="manual"]').click();
    await expect(page.locator("[data-manual-timing-panel]")).toHaveAttribute("data-open", "true");
    await page.locator('[data-timing-mode="auto_prompt"]').click();
    await expect(page.locator("[data-manual-timing-panel]")).toHaveAttribute("data-open", "false");

    await page.locator("[data-generate-plan-btn]").click();
    await expect(page.locator("[data-generated-plan-result]")).toBeVisible({ timeout: 25000 });
    await page.getByRole("button", { name: /Jadwal Mingguan/i }).click();
    await expect(page.locator("[data-generated-plan-result]")).toContainText("16:00–18:00");

    // 6. Tier-1 English locale (/en) works cleanly too
    await page.goto("/en", { waitUntil: "networkidle" });
    await expect(page.locator("[data-landing-hero]")).toContainText(/Syllabus and Schedule/i);
    await expect(page.locator("[data-day-col]")).toHaveCount(0);

    expect(consoleErrors).toEqual([]);
    expect(preloadWarnings).toEqual([]);
  });

  test("schedule workspace (/schedule) renders exact Kelas 4 grade, switches to Hourly Timeline Jam, and defaults Drag & Drop OFF", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const consoleWarnings: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
      if (msg.type() === "warning") consoleWarnings.push(msg.text());
    });

    await page.goto("/id/schedule", { waitUntil: "networkidle" });

    // 1. Zero "Kelas 1–4" regression; exact grade shown
    const bodyText = await page.locator("body").innerText();
    expect(bodyText).not.toMatch(/Kelas\s*1[\u2013\u2014-]4/i);
    expect(bodyText).toMatch(/Sekolah\s*·\s*Kelas\s*4/i);

    // 2. Drag & Drop safety switch defaults to OFF and cards are not draggable
    const dragSwitch = page.getByRole("switch", { name: /Geser Jadwal/i });
    await expect(dragSwitch).toBeVisible();
    await expect(dragSwitch).toHaveAttribute("aria-checked", "false");
    const draggableCards = await page.locator('.schedule-block-card[draggable="true"]').count();
    expect(draggableCards).toBe(0);

    // 3. Switch to Hourly Timeline Jam view, verify proportional hour ruler, zoom density, and readable card titles
    const timelineBtn = page.getByRole("button", { name: /Timeline Jam/i });
    await timelineBtn.click();
    await expect(timelineBtn).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText(/Garis Waktu Proporsional/i)).toBeVisible();
    await expect(page.getByText("07:00", { exact: true })).toBeVisible();

    // Verify every visible Timeline card across ALL 3 zoom densities has:
    // - >= 36px height & visible title
    // - ZERO vertical inner overflow / clipped 2nd line
    // - Top-anchored title on tall cards (>= 136px, never shoved to the bottom)
    // - Zero horizontal truncation on full-width time range chips
    for (const densityName of [/Nyaman|Comfort/i, /Ringkas|Compact/i, /Lega|Spacious/i]) {
      const densityBtn = page.getByRole("button", { name: densityName });
      await densityBtn.click();
      await expect(densityBtn).toHaveAttribute("aria-pressed", "true");

      const cardAudit = await page.evaluate(() => {
        const cards = Array.from(document.querySelectorAll<HTMLElement>("[data-timeline-card]"));
        const visible = cards.filter((c) => c.offsetWidth > 0 && c.offsetHeight > 0);
        const clippedInner: string[] = [];
        const clippedTitle: string[] = [];
        const displacedTall: string[] = [];
        const truncatedTime: string[] = [];

        for (const c of visible) {
          const title = c.querySelector<HTMLElement>("[data-timeline-card-title]");
          const inner = c.querySelector<HTMLElement>("[data-timeline-card-inner]");
          const label = title?.textContent?.trim() ?? "(missing)";
          const cardRect = c.getBoundingClientRect();

          if (!title || !label || title.offsetHeight < 10) {
            clippedTitle.push(`missing:${label}`);
            continue;
          }

          const titleRect = title.getBoundingClientRect();
          if (inner && inner.scrollHeight > c.clientHeight + 1) {
            clippedInner.push(`${label}(inner=${inner.scrollHeight}>card=${c.clientHeight})`);
          }
          if (titleRect.bottom > cardRect.bottom - 0.5 || titleRect.top < cardRect.top + 0.5) {
            clippedTitle.push(
              `${label}(titleBottom=${Math.round(titleRect.bottom)},cardBottom=${Math.round(cardRect.bottom)})`
            );
          }
          if (cardRect.height >= 136 && titleRect.top - cardRect.top > 56) {
            displacedTall.push(`${label}(offset=${Math.round(titleRect.top - cardRect.top)}px)`);
          }
          const laneCount = Number(c.getAttribute("data-lane-count") ?? "1");
          const timeBtn = c.querySelector<HTMLElement>("[data-timeline-time-btn]");
          if (laneCount === 1 && timeBtn && timeBtn.scrollWidth > timeBtn.clientWidth + 1) {
            truncatedTime.push(`${label}(${timeBtn.textContent?.trim()})`);
          }
        }

        return {
          count: visible.length,
          minHeight: visible.reduce((m, c) => Math.min(m, c.offsetHeight), 999),
          clippedInner,
          clippedTitle,
          displacedTall,
          truncatedTime,
        };
      });

      expect(cardAudit.count).toBeGreaterThan(5);
      expect(cardAudit.minHeight).toBeGreaterThanOrEqual(36);
      expect(cardAudit.clippedInner).toEqual([]);
      expect(cardAudit.clippedTitle).toEqual([]);
      expect(cardAudit.displacedTall).toEqual([]);
      expect(cardAudit.truncatedTime).toEqual([]);
    }
    await page.getByRole("button", { name: /Nyaman|Comfort/i }).click();

    // Verify UU PDP Travel Buffer Strips render cleanly on Timeline Jam with zero visual collision against cards
    const travelAudit = await page.evaluate(() => {
      const strips = Array.from(document.querySelectorAll<HTMLElement>("[data-travel-buffer-strip]"))
        .filter((s) => s.offsetWidth > 0 && s.offsetHeight > 0);
      const cards = Array.from(document.querySelectorAll<HTMLElement>("[data-timeline-card]"))
        .filter((c) => c.offsetWidth > 0 && c.offsetHeight > 0);
      const collisions: string[] = [];
      for (const s of strips) {
        const sr = s.getBoundingClientRect();
        for (const c of cards) {
          const cr = c.getBoundingClientRect();
          const horizOverlap = sr.left < cr.right - 2 && sr.right > cr.left + 2;
          const vertOverlap = sr.top < cr.bottom - 1 && sr.bottom > cr.top + 1;
          if (horizOverlap && vertOverlap) {
            collisions.push(
              `strip(${s.textContent?.trim()}) vs card(${c.querySelector("[data-timeline-card-title]")?.textContent?.trim()})`
            );
          }
        }
      }
      return { stripCount: strips.length, collisions };
    });
    expect(travelAudit.stripCount).toBeGreaterThan(0);
    expect(travelAudit.collisions).toEqual([]);

    // Verify fail-closed auth on cancel payment endpoint
    const cancelRes = await page.request.post("/api/payments/cancel", {
      data: { orderCode: "NPRO-SCH-TEST000001" },
    });
    expect(cancelRes.status()).toBe(401);

    // Switch back to Weekly Cards
    const matrixBtn = page.getByRole("button", { name: /Kartu Mingguan/i });
    await matrixBtn.click();
    await expect(matrixBtn).toHaveAttribute("aria-pressed", "true");

    expect(consoleErrors).toEqual([]);
    expect(consoleWarnings.filter((w) => /preload/i.test(w))).toEqual([]);
  });

  test("forgot password modal reacts immediately with accessible validation error", async ({
    page,
  }) => {
    await page.goto("/id", { waitUntil: "networkidle" });
    await page.locator("nav").getByRole("button", { name: /Masuk|Sign In/i }).first().click();
    await page.getByRole("button", { name: /Lupa kata sandi|Forgot password/i }).click();
    await page.getByRole("dialog").locator("form button[type='submit']").click();
    await expect(page.getByRole("dialog").getByRole("alert")).toContainText(/email/i);
  });

  test("admin, tree, pricing, payment return, and leaderboard load cleanly with zero preload warnings", async ({
    page,
  }) => {
    for (const route of [
      "/id/admin",
      "/id/tree",
      "/id/pricing",
      "/id/payment/return?order_code=NPRO-SCH-DEMO0001",
      "/id/leaderboard",
    ]) {
      const consoleErrors: string[] = [];
      const preloadWarnings: string[] = [];
      page.removeAllListeners("console");
      page.on("console", (msg) => {
        if (msg.type() === "error") consoleErrors.push(msg.text());
        if (msg.type() === "warning" && /preload/i.test(msg.text())) {
          preloadWarnings.push(msg.text());
        }
      });

      const res = await page.goto(route, { waitUntil: "networkidle" });
      expect(res?.status()).toBe(200);
      await page.waitForTimeout(1500);
      expect(consoleErrors, `console errors on ${route}`).toEqual([]);
      expect(preloadWarnings, `preload warnings on ${route}`).toEqual([]);
    }
  });

  test("Today (Hari H) column has unique Light & Dark colors across Matrix and Timeline on Desktop", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/id/schedule", { waitUntil: "networkidle" });

    const todayCol = page.locator('[data-day-col][data-today="true"]');
    await expect(todayCol).toHaveCount(1);
    await expect(todayCol).toHaveAttribute("aria-current", "date");
    await expect(todayCol).toContainText("Hari Ini");

    const regularCol = page.locator('[data-day-col]:not([data-today="true"])').first();

    // Force deterministic Light Mode first so assertion is OS-theme independent
    await page.evaluate(() => {
      document.documentElement.classList.remove("dark");
      document.documentElement.style.colorScheme = "light";
    });
    const lightColors = await page.evaluate(() => {
      const todayEl = document.querySelector('[data-day-col][data-today="true"]');
      const otherEl = document.querySelector('[data-day-col]:not([data-today="true"])');
      return {
        todayBg: todayEl ? getComputedStyle(todayEl).backgroundColor : "",
        otherBg: otherEl ? getComputedStyle(otherEl).backgroundColor : "",
        todayBorder: todayEl ? getComputedStyle(todayEl).borderTopColor : "",
        otherBorder: otherEl ? getComputedStyle(otherEl).borderTopColor : "",
      };
    });
    expect(lightColors.todayBg).not.toBe(lightColors.otherBg);
    expect(lightColors.todayBorder).not.toBe(lightColors.otherBorder);

    // Toggle Dark Mode and verify Today column keeps a distinct Dark Mode surface
    await page.evaluate(() => {
      document.documentElement.classList.add("dark");
      document.documentElement.style.colorScheme = "dark";
    });
    const darkColors = await page.evaluate(() => {
      const todayEl = document.querySelector('[data-day-col][data-today="true"]');
      const otherEl = document.querySelector('[data-day-col]:not([data-today="true"])');
      return {
        todayBg: todayEl ? getComputedStyle(todayEl).backgroundColor : "",
        otherBg: otherEl ? getComputedStyle(otherEl).backgroundColor : "",
        todayBorder: todayEl ? getComputedStyle(todayEl).borderTopColor : "",
        otherBorder: otherEl ? getComputedStyle(otherEl).borderTopColor : "",
      };
    });
    expect(darkColors.todayBg).not.toBe(darkColors.otherBg);
    expect(darkColors.todayBorder).not.toBe(darkColors.otherBorder);
    expect(darkColors.todayBg).not.toBe(lightColors.todayBg);
    await expect(regularCol).toBeVisible();

    // Verify Timeline Jam Today column & header highlight in Dark Mode too
    await page.getByRole("button", { name: /Timeline Jam/i }).click();
    const timelineTodayHeader = page.locator('[data-timeline-header-day][data-today="true"]');
    const timelineTodayCol = page.locator('[data-timeline-day][data-today="true"]');
    await expect(timelineTodayHeader).toHaveCount(1);
    await expect(timelineTodayHeader).toContainText("Hari Ini");
    await expect(timelineTodayCol).toHaveAttribute("aria-current", "date");
  });

  test("Mobile activates Today (Hari H) by default and Tablet renders 2-column studio grid", async ({
    page,
  }) => {
    // 1. Mobile (390x844): Compact collapsed command accordion + Today tab active by default
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/id/schedule", { waitUntil: "networkidle" });

    // Mobile portrait command header starts compactly collapsed as an accordion
    const mobileAccordionToggle = page.locator("[data-mobile-hero-toggle]");
    const mobileAccordionBody = page.locator("[data-mobile-hero-body]");
    const commandHeader = page.locator("[data-command-header]");
    await expect(mobileAccordionToggle).toBeVisible();
    await expect(mobileAccordionToggle).toHaveAttribute("aria-expanded", "false");
    await expect(mobileAccordionBody).toHaveAttribute("data-open", "false");
    const collapsedHeight = await commandHeader.evaluate((el) => el.getBoundingClientRect().height);
    expect(collapsedHeight).toBeLessThan(120);

    // Expanding accordion reveals controls cleanly, and collapsing closes back
    await mobileAccordionToggle.click();
    await expect(mobileAccordionToggle).toHaveAttribute("aria-expanded", "true");
    await expect(mobileAccordionBody).toHaveAttribute("data-open", "true");
    await page.waitForTimeout(280);
    const expandedHeight = await commandHeader.evaluate((el) => el.getBoundingClientRect().height);
    expect(expandedHeight).toBeGreaterThan(collapsedHeight + 120);
    await mobileAccordionToggle.click();
    await expect(mobileAccordionToggle).toHaveAttribute("aria-expanded", "false");

    const todayTab = page.locator('[data-day-tab][data-today="true"]');
    await expect(todayTab).toHaveCount(1);
    await expect(todayTab).toHaveAttribute("data-active", "true");
    await expect(todayTab).toHaveAttribute("aria-current", "date");

    const todayCol = page.locator('[data-day-col][data-today="true"]');
    await expect(todayCol).toBeVisible();

    // Tap another day tab -> Jump to Today button appears -> tap to return to Today
    const otherTab = page.locator('[data-day-tab]:not([data-today="true"])').first();
    await otherTab.click();
    await expect(otherTab).toHaveAttribute("data-active", "true");
    const jumpTodayBtn = page.locator("[data-jump-today]");
    await expect(jumpTodayBtn).toBeVisible();
    await jumpTodayBtn.click();
    await expect(todayTab).toHaveAttribute("data-active", "true");
    await expect(todayCol).toBeVisible();

    // 2. Tablet (820x1180): 7-column studio day strip + 2-column card grid inside active day
    await page.setViewportSize({ width: 820, height: 1180 });
    await page.goto("/id/schedule", { waitUntil: "networkidle" });

    const tabletTodayTab = page.locator('[data-day-tab][data-today="true"]');
    await expect(tabletTodayTab).toHaveAttribute("data-active", "true");

    const tabletLayout = await page.evaluate(() => {
      const grid = document.querySelector('[data-day-col][data-today="true"] [data-day-cards-grid]');
      const cols = grid ? getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/).length : 0;
      const overflowX = document.documentElement.scrollWidth > document.documentElement.clientWidth;
      return { cols, overflowX };
    });
    expect(tabletLayout.cols).toBe(2);
    expect(tabletLayout.overflowX).toBe(false);
  });

  test("Skill Tree (/tree) renders all 37 connected skills with smart collision-free edges and contextual hover inspector", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/id/tree", { waitUntil: "networkidle" });

    // Wait for ReactFlow canvas to mount all 37 nodes and routed smart edges
    const skillNodes = page.locator("[data-skill-node]");
    await expect(skillNodes).toHaveCount(37, { timeout: 15000 });

    const edgePaths = page.locator("svg .react-flow__edge-path");
    const edgeCount = await edgePaths.count();
    expect(edgeCount).toBeGreaterThanOrEqual(60);

    // Dismiss onboarding tour if visible so node hover is unobstructed
    const skipTour = page.getByRole("button", { name: /Lewati|Skip/i });
    if (await skipTour.isVisible().catch(() => false)) {
      await skipTour.click();
    }

    // Hover AI/ML Learning -> contextual inspector shows prerequisites + unlocks
    const aimlNode = page.locator('[data-skill-node="02-ai-ml-learning"]');
    await aimlNode.hover();
    const inspector = page.locator("[data-skill-relation-inspector]");
    await expect(inspector).toBeVisible();
    await expect(inspector).toContainText(/Prasyarat/i);
    await expect(inspector).toContainText(/Membuka Skill/i);

    // Hover Entrepreneurship (P6) -> shows Full-Stack Web + Negotiation + Financial Literacy prerequisites
    const ventureNode = page.locator('[data-skill-node="06-entrepreneurship-leverage"]');
    await ventureNode.hover();
    await expect(inspector).toContainText(/Full-Stack|Literasi Keuangan|Negosiasi/i);

    expect(consoleErrors).toEqual([]);
  });
});
