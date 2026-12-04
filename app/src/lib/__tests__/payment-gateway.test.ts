import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CANONICAL_PRODUCTION_ORIGIN,
  chargeQrisViaGateway,
  clampOrderExpiryIso,
  DEFAULT_PAYMENT_GATEWAY_CONFIG,
  formatUpstreamGatewayError,
  isRetryableGatewayStatus,
  isUpstreamExpirySkewed,
  resolvePublicCallbackOrigin,
} from "@/lib/payment-gateway";
import {
  evaluateUpstreamStatusCooldown,
  getNextPaymentPollDelayMs,
  MANUAL_FORCE_COOLDOWN_MS,
  PAYMENT_POLL_BACKOFF_MS,
  UPSTREAM_STATUS_COOLDOWN_MS,
} from "@/lib/payment-sync";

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

    // Already-past timezone-skewed expiry (e.g. Neriah Pro -8h UTC bug) falls back to full +15m
    const eightHoursPast = new Date(now - 7.75 * 60 * 60 * 1000).toISOString();
    expect(isUpstreamExpirySkewed(eightHoursPast, now)).toBe(true);
    const recoveredMs = Date.parse(clampOrderExpiryIso(eightHoursPast, now));
    expect(recoveredMs - now).toBe(15 * 60 * 1000);
  });

  it("never leaks raw Cloudflare HTML 502 markup into user-facing checkout warnings", () => {
    const rawHtml502 = `<!DOCTYPE html>
<!--[if lt IE 7]> <html class="no-js ie6 oldie" lang="en-US"> <![endif]-->
<html><head><title>neriahpro.com | 502: Bad gateway</title></head><body><h1>Bad gateway</h1></body></html>`;

    const formatted = formatUpstreamGatewayError({
      status: 502,
      rawBody: rawHtml502,
      contentType: "text/html; charset=UTF-8",
      cfRay: "a6468c8dbab8ce16-SIN",
    });

    expect(formatted).not.toMatch(/<!DOCTYPE|<html|<body|ie6 oldie/i);
    expect(formatted).toContain("HTTP 502");
    expect(formatted).toContain("neriahpro.com");
    expect(formatted).toContain("CF-Ray: a6468c8dbab8ce16-SIN");
  });

  it("formats Cloudflare RFC 9457 origin_bad_gateway JSON and Laravel 422/401 errors cleanly", () => {
    const cfJson = JSON.stringify({
      type: "https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-5xx-errors/error-502/",
      title: "Error 502: Bad gateway",
      status: 502,
      detail: "The origin web server returned an invalid or incomplete response to Cloudflare.",
      instance: "a6468c8dbab8ce16",
      error_name: "origin_bad_gateway",
    });
    const out502 = formatUpstreamGatewayError({
      status: 502,
      rawBody: cfJson,
      contentType: "application/json; charset=utf-8",
      cfRay: "a6468c8dbab8ce16-SIN",
    });
    expect(out502).toContain("HTTP 502");
    expect(out502).toContain("Coolify");
    expect(out502).toContain("a6468c8dbab8ce16-SIN");

    const out422 = formatUpstreamGatewayError({
      status: 422,
      rawBody: JSON.stringify({
        ok: false,
        error: "Validation failed",
        errors: { callback_url: ["Callback URL host is not in the allowlist"] },
      }),
      contentType: "application/json",
      callbackUrl: "https://schedulex-seven.vercel.app/api/webhooks/neriahpro-midtrans",
    });
    expect(out422).toContain("HTTP 422");
    expect(out422).toContain("SCHEDULEX_ALLOWED_CALLBACK_HOSTS");
    expect(out422).toContain("schedulex-seven.vercel.app");

    const out401 = formatUpstreamGatewayError({
      status: 401,
      rawBody: JSON.stringify({ ok: false, error: "Unauthorized proxy token" }),
      contentType: "application/json",
    });
    expect(out401).toContain("HTTP 401");
    expect(out401).toContain("API Key");
  });

  it("identifies retryable transient gateway 5xx statuses without retrying 4xx/500", () => {
    expect(isRetryableGatewayStatus(502)).toBe(true);
    expect(isRetryableGatewayStatus(503)).toBe(true);
    expect(isRetryableGatewayStatus(504)).toBe(true);
    expect(isRetryableGatewayStatus(522)).toBe(true);
    expect(isRetryableGatewayStatus(524)).toBe(true);
    expect(isRetryableGatewayStatus(401)).toBe(false);
    expect(isRetryableGatewayStatus(422)).toBe(false);
    expect(isRetryableGatewayStatus(500)).toBe(false);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("accepts Midtrans Snap checkout_url from Neriah Pro even when qris_image_url is null and flags skewed past expires_at", async () => {
    const snapUrl =
      "https://app.midtrans.com/snap/v4/redirection/9e1962f0-c664-4530-84b3-878a44b234d6";
    const pastSkewed = new Date(Date.now() - 7.75 * 60 * 60 * 1000).toISOString();

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: true,
          transaction_id: "9e1962f0-c664-4530-84b3-878a44b234d6",
          order_code: "NPRO-SCH-R2VH8VD571",
          qris_image_url: null,
          qris_string: null,
          checkout_url: snapUrl,
          expires_at: pastSkewed,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const res = await chargeQrisViaGateway({
      cfg: {
        ...DEFAULT_PAYMENT_GATEWAY_CONFIG,
        mode: "neriahpro_proxy",
        neriahproApiKey: "test-api-key",
        neriahproWebhookSecret: "test-secret",
      },
      orderCode: "NPRO-SCH-R2VH8VD571",
      amountIdr: 470000,
      planTier: "basic",
      billingCycle: "annual",
      customerEmail: "buyer@example.com",
      customerName: "Buyer",
      callbackUrl: "https://schedulex-seven.vercel.app/api/webhooks/neriahpro-midtrans",
    });

    expect(res.connected).toBe(true);
    expect(res.checkoutUrl).toBe(snapUrl);
    expect(res.qrisImageUrl).toBeNull();
    expect(res.upstreamExpirySkewed).toBe(true);
    expect(Date.parse(res.expiresAt) - Date.now()).toBeGreaterThan(13 * 60 * 1000);
  });

  it("fails closed with clear warning if proxy returns HTTP 200 without any QRIS or Snap URL", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true, qris_image_url: null, checkout_url: null }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const res = await chargeQrisViaGateway({
      cfg: {
        ...DEFAULT_PAYMENT_GATEWAY_CONFIG,
        mode: "neriahpro_proxy",
        neriahproApiKey: "test-api-key",
      },
      orderCode: "NPRO-SCH-EMPTY00001",
      amountIdr: 49000,
      planTier: "basic",
      billingCycle: "monthly",
      customerEmail: "buyer@example.com",
      customerName: "Buyer",
      callbackUrl: "https://schedulex-seven.vercel.app/api/webhooks/neriahpro-midtrans",
    });

    expect(res.connected).toBe(false);
    expect(res.warning).toContain("HTTP 200");
  });
});

describe("payment-sync zero-spam adaptive backoff & upstream cooldown", () => {
  it("uses gentle adaptive backoff (15s -> 20s -> 30s -> 45s -> 60s) and never spams at 5s", () => {
    expect(getNextPaymentPollDelayMs(0)).toBe(15_000);
    expect(getNextPaymentPollDelayMs(1)).toBe(20_000);
    expect(getNextPaymentPollDelayMs(2)).toBe(30_000);
    expect(getNextPaymentPollDelayMs(3)).toBe(45_000);
    expect(getNextPaymentPollDelayMs(4)).toBe(60_000);
    expect(getNextPaymentPollDelayMs(99)).toBe(60_000);
    expect(getNextPaymentPollDelayMs(-5)).toBe(PAYMENT_POLL_BACKOFF_MS[0]);

    // Simulate a full 15-minute (900s) active checkout window: should fire <= 20 checks (vs 180 at 5s!)
    let elapsedMs = 0;
    let checks = 0;
    while (elapsedMs < 15 * 60 * 1000) {
      const nextDelay = getNextPaymentPollDelayMs(checks);
      expect(nextDelay).toBeGreaterThanOrEqual(15_000);
      elapsedMs += nextDelay;
      if (elapsedMs <= 15 * 60 * 1000) checks += 1;
    }
    expect(checks).toBeLessThanOrEqual(18);
  });

  it("enforces server-side upstream cooldown (15s passive, 3s manual force)", () => {
    const now = 1_700_000_000_000;

    // First-ever check always allowed
    expect(
      evaluateUpstreamStatusCooldown({ force: false, lastCheckedAtMs: null, nowMs: now })
    ).toEqual({ shouldQuery: true, retryAfterMs: 0 });

    // Passive poll 5s after last check is blocked by 15s cooldown (served from local DB in O(1))
    const passiveBlocked = evaluateUpstreamStatusCooldown({
      force: false,
      lastCheckedAtMs: now - 5_000,
      nowMs: now,
    });
    expect(passiveBlocked.shouldQuery).toBe(false);
    expect(passiveBlocked.retryAfterMs).toBe(UPSTREAM_STATUS_COOLDOWN_MS - 5_000);

    // Passive poll at >= 15s is allowed
    expect(
      evaluateUpstreamStatusCooldown({
        force: false,
        lastCheckedAtMs: now - UPSTREAM_STATUS_COOLDOWN_MS,
        nowMs: now,
      })
    ).toEqual({ shouldQuery: true, retryAfterMs: 0 });

    // Manual button ("Saya Sudah Bayar") bypasses 15s passive cooldown after 3s anti-spam floor
    expect(
      evaluateUpstreamStatusCooldown({
        force: true,
        lastCheckedAtMs: now - 5_000,
        nowMs: now,
      })
    ).toEqual({ shouldQuery: true, retryAfterMs: 0 });

    // Rapid manual spam (< 3s) is still guarded
    const manualBlocked = evaluateUpstreamStatusCooldown({
      force: true,
      lastCheckedAtMs: now - 1_000,
      nowMs: now,
    });
    expect(manualBlocked.shouldQuery).toBe(false);
    expect(manualBlocked.retryAfterMs).toBe(MANUAL_FORCE_COOLDOWN_MS - 1_000);
  });
});
