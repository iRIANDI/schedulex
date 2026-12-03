import { describe, expect, it } from "vitest";
import {
  formatIdr,
  getDailyAiLimitForPlan,
  getMaxProfilesForPlan,
  getMaxQuizLevelForPlan,
  hasPermission,
  normalizePlanTier,
  normalizeRbacRole,
} from "@/lib/rbac";

describe("rbac & SaaS entitlement matrix", () => {
  it("normalizes unknown plans to free and respects env admin escalation", () => {
    expect(normalizePlanTier("pro")).toBe("pro");
    expect(normalizePlanTier("unknown")).toBe("free");
    expect(normalizeRbacRole(null, "free", true)).toBe("super_admin");
    expect(normalizeRbacRole("mentor", "free", false)).toBe("mentor");
    expect(normalizeRbacRole("invalid", "free", false)).toBe("member");
  });

  it("prevents privilege escalation from paid member tiers into admin permissions", () => {
    expect(hasPermission("member", "pro", "admin:access")).toBe(false);
    expect(hasPermission("member", "pro", "admin:rbac")).toBe(false);
    expect(hasPermission("member", "pro", "quiz:play_solo_pro")).toBe(true);
    expect(hasPermission("member", "free", "export:pdf_sheets")).toBe(false);
    expect(hasPermission("mentor", "free", "admin:quiz_bank")).toBe(true);
    expect(hasPermission("mentor", "free", "admin:reset_schedule")).toBe(false);
    expect(hasPermission("super_admin", "free", "admin:reset_schedule")).toBe(true);
  });

  it("computes accurate tier caps and IDR currency formatting", () => {
    expect(getMaxQuizLevelForPlan("free")).toBe(2);
    expect(getMaxQuizLevelForPlan("basic")).toBe(5);
    expect(getMaxQuizLevelForPlan("pro")).toBe(10);
    expect(getMaxProfilesForPlan("free")).toBe(1);
    expect(getMaxProfilesForPlan("basic")).toBe(3);
    expect(getMaxProfilesForPlan("pro")).toBe(99);
    expect(getDailyAiLimitForPlan("free")).toBe(15);
    expect(getDailyAiLimitForPlan("pro")).toBe(Infinity);
    expect(formatIdr(0)).toBe("Rp 0");
    expect(formatIdr(129000)).toMatch(/^Rp 129[.,]000$/);
  });
});
