import { describe, expect, it } from "vitest";
import {
  CANONICAL_PRODUCTION_ORIGIN,
  clampOrderExpiryIso,
  resolvePublicCallbackOrigin,
} from "@/lib/payment-gateway";

describe("payment-gateway callback allowlist & anti-hold helpers", () => {
  it("never leaks localhost NEXT_PUBLIC_APP_URL into public callback_url", () => {
    const resolved = resolvePublicCallbackOrigin({
      requestOrigin: "http://localhost:3000",
      forwardedHost: "localhost:3000",
      envPublicAppUrl: "http://localhost:3000",
    });
    expect(resolved).toBe(CANONICAL_PRODUCTION_ORIGIN);
  });

  it("prefers public HTTPS forwardedHost over localhost envPublicAppUrl", () => {
    const resolved = resolvePublicCallbackOrigin({
      requestOrigin: "http://localhost:3000",
      forwardedHost: "schedulex-seven.vercel.app",
      envPublicAppUrl: "http://localhost:3000",
    });
    expect(resolved).toBe("https://schedulex-seven.vercel.app");
  });

  it("prefers explicit PAYMENT_CALLBACK_ORIGIN when valid HTTPS", () => {
    const resolved = resolvePublicCallbackOrigin({
      envCallbackOrigin: "https://pay.schedulex.id/",
      forwardedHost: "schedulex-seven.vercel.app",
      envPublicAppUrl: "https://schedulex-seven.vercel.app",
    });
    expect(resolved).toBe("https://pay.schedulex.id");
  });

  it("clamps gateway expiry timestamps to finite anti-hold window (2m..30m)", () => {
    const now = Date.UTC(2026, 11, 4, 1, 0, 0);

    // Missing expiry defaults to +15m
    const fallbackMs = Date.parse(clampOrderExpiryIso(null, now));
    expect(fallbackMs - now).toBe(15 * 60 * 1000);

    // Excessively long expiry (7 days) clamped to 30m max so orders never hold forever
    const sevenDaysLater = new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString();
    const clampedMaxMs = Date.parse(clampOrderExpiryIso(sevenDaysLater, now));
    expect(clampedMaxMs - now).toBe(30 * 60 * 1000);

    // Too-short expiry clamped to 2m floor
    const tenSecLater = new Date(now + 10 * 1000).toISOString();
    const clampedMinMs = Date.parse(clampOrderExpiryIso(tenSecLater, now));
    expect(clampedMinMs - now).toBe(2 * 60 * 1000);
  });
});
