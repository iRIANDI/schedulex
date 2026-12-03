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

    // 3. Switch to Hourly Timeline Jam view and verify proportional hour ruler
    const timelineBtn = page.getByRole("button", { name: /Timeline Jam/i });
    await timelineBtn.click();
    await expect(timelineBtn).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText(/Garis Waktu Proporsional/i)).toBeVisible();
    await expect(page.getByText("07:00", { exact: true })).toBeVisible();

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
});
