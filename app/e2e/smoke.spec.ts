import { test, expect } from "@playwright/test";

test.describe("ScheduleX Core E2E Smoke Suite", () => {
  test("home renders exact Kelas 4 grade, switches to Hourly Timeline Jam, and defaults Drag & Drop OFF", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const consoleWarnings: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
      if (msg.type() === "warning") consoleWarnings.push(msg.text());
    });

    await page.goto("/id", { waitUntil: "networkidle" });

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

    // Verify every visible Timeline card has >= 36px readable height and visible non-empty title
    const cardAudit = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll<HTMLElement>("[data-timeline-card]"));
      const visible = cards.filter((c) => c.offsetWidth > 0 && c.offsetHeight > 0);
      return {
        count: visible.length,
        minHeight: visible.reduce((m, c) => Math.min(m, c.offsetHeight), 999),
        missingTitle: visible.filter((c) => {
          const t = c.querySelector<HTMLElement>("[data-timeline-card-title]");
          return !t || !t.textContent?.trim() || t.offsetHeight < 10;
        }).length,
      };
    });
    expect(cardAudit.count).toBeGreaterThan(5);
    expect(cardAudit.minHeight).toBeGreaterThanOrEqual(36);
    expect(cardAudit.missingTitle).toBe(0);

    // Verify Timeline density zoom controls toggle cleanly
    const spaciousBtn = page.getByRole("button", { name: /Lega|Spacious/i });
    await spaciousBtn.click();
    await expect(spaciousBtn).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: /Nyaman|Comfort/i }).click();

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
    await page.locator("form button[type='submit']").click();
    await expect(page.getByRole("dialog").getByRole("alert")).toContainText(/email/i);
  });

  test("admin, tree, pricing, and leaderboard load cleanly with zero preload warnings", async ({
    page,
  }) => {
    for (const route of ["/id/admin", "/id/tree", "/id/pricing", "/id/leaderboard"]) {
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
    await page.goto("/id", { waitUntil: "networkidle" });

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
    // 1. Mobile (390x844): Today tab active by default + Jump to Today button after switching
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/id", { waitUntil: "networkidle" });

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
    await page.goto("/id", { waitUntil: "networkidle" });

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
});
