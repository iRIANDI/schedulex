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
  getJitteredPaymentPollDelayMs,
  getNextPaymentPollDelayMs,
  getPaymentBroadcastChannelName,
  isReusablePendingOrder,
  MANUAL_FORCE_COOLDOWN_MS,
  MIN_REUSABLE_ORDER_REMAINING_MS,
  PAYMENT_POLL_BACKOFF_MS,
  resolveEnabledMidtransPayments,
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

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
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
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ enabled_payments: [{ type: "qris" }] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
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

describe("payment-sync million-user scale policy (zero upstream storm, jitter & idempotency)", () => {
  it("uses gentle adaptive backoff (15s -> 20s -> 30s -> 45s -> 60s) with decorrelated jitter to avoid Thundering Herd", () => {
    expect(getNextPaymentPollDelayMs(0)).toBe(15_000);
    expect(getNextPaymentPollDelayMs(1)).toBe(20_000);
    expect(getNextPaymentPollDelayMs(2)).toBe(30_000);
    expect(getNextPaymentPollDelayMs(3)).toBe(45_000);
    expect(getNextPaymentPollDelayMs(4)).toBe(60_000);
    expect(getNextPaymentPollDelayMs(99)).toBe(60_000);
    expect(getNextPaymentPollDelayMs(-5)).toBe(PAYMENT_POLL_BACKOFF_MS[0]);

    // ±20% decorrelated jitter spreads simultaneous buyers smoothly without dropping below 12s
    expect(getJitteredPaymentPollDelayMs(0, 0)).toBe(12_000);
    expect(getJitteredPaymentPollDelayMs(0, 0.5)).toBe(15_000);
    expect(getJitteredPaymentPollDelayMs(0, 1)).toBe(18_000);
    expect(getJitteredPaymentPollDelayMs(4, 0)).toBe(48_000);
    expect(getJitteredPaymentPollDelayMs(4, 1)).toBe(72_000);

    // Simulate a full 15-minute (900s) active checkout window: should fire <= 18 DB-only checks (vs 180 at 5s!)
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

  it("blocks ALL passive upstream gateway calls (0 upstream storm at 1M users) and enforces distributed cooldowns for manual/reconcile", () => {
    const now = 1_700_000_000_000;

    // Million-user invariant: passive mode NEVER calls neriahpro.com / Midtrans even when lastCheckedAtMs is null!
    expect(
      evaluateUpstreamStatusCooldown({ mode: "passive", lastCheckedAtMs: null, nowMs: now })
    ).toEqual({ shouldQuery: false, retryAfterMs: 0, reason: "passive_db_only" });

    // Manual button ("Saya Sudah Bayar") is allowed on first check
    expect(
      evaluateUpstreamStatusCooldown({ mode: "manual", lastCheckedAtMs: null, nowMs: now })
    ).toEqual({ shouldQuery: true, retryAfterMs: 0, reason: "allowed" });

    // Rapid manual spam (< 5s) is guarded across serverless instances via DB-persisted cooldown
    const manualBlocked = evaluateUpstreamStatusCooldown({
      mode: "manual",
      lastCheckedAtMs: now - 2_000,
      nowMs: now,
    });
    expect(manualBlocked.shouldQuery).toBe(false);
    expect(manualBlocked.reason).toBe("cooldown");
    expect(manualBlocked.retryAfterMs).toBe(MANUAL_FORCE_COOLDOWN_MS - 2_000);

    // Manual button after >= 5s is allowed
    expect(
      evaluateUpstreamStatusCooldown({
        mode: "manual",
        lastCheckedAtMs: now - MANUAL_FORCE_COOLDOWN_MS,
        nowMs: now,
      })
    ).toEqual({ shouldQuery: true, retryAfterMs: 0, reason: "allowed" });

    // End-of-window expiry reconcile obeys 15s cooldown
    const reconcileBlocked = evaluateUpstreamStatusCooldown({
      mode: "expiry_reconcile",
      lastCheckedAtMs: now - 5_000,
      nowMs: now,
    });
    expect(reconcileBlocked.shouldQuery).toBe(false);
    expect(reconcileBlocked.retryAfterMs).toBe(UPSTREAM_STATUS_COOLDOWN_MS - 5_000);

    expect(
      evaluateUpstreamStatusCooldown({
        mode: "expiry_reconcile",
        lastCheckedAtMs: now - UPSTREAM_STATUS_COOLDOWN_MS,
        nowMs: now,
      })
    ).toEqual({ shouldQuery: true, retryAfterMs: 0, reason: "allowed" });

    expect(getPaymentBroadcastChannelName(" NPRO-SCH-ABC123 ")).toBe("payment-order:NPRO-SCH-ABC123");
  });

  it("idempotently reuses active pending orders (>= 3m remaining) to stop duplicate checkout storms", () => {
    const now = Date.UTC(2026, 11, 4, 8, 0, 0);
    const activeOrder = {
      status: "pending",
      plan_tier: "pro",
      billing_cycle: "annual",
      amount_idr: 1190000,
      expires_at: new Date(now + MIN_REUSABLE_ORDER_REMAINING_MS + 60_000).toISOString(),
      checkout_url: "https://app.midtrans.com/snap/v4/redirection/abc",
      qris_image_url: null,
      qris_string: null,
    };

    expect(
      isReusablePendingOrder({
        order: activeOrder,
        planTier: "pro",
        billingCycle: "annual",
        amountIdr: 1190000,
        nowMs: now,
      })
    ).toBe(true);

    // Reject if < 3 min remaining, different tier/amount, or no payable artifact
    expect(
      isReusablePendingOrder({
        order: { ...activeOrder, expires_at: new Date(now + 60_000).toISOString() },
        planTier: "pro",
        billingCycle: "annual",
        amountIdr: 1190000,
        nowMs: now,
      })
    ).toBe(false);

    expect(
      isReusablePendingOrder({
        order: activeOrder,
        planTier: "basic",
        billingCycle: "annual",
        amountIdr: 1190000,
        nowMs: now,
      })
    ).toBe(false);

    expect(
      isReusablePendingOrder({
        order: { ...activeOrder, checkout_url: null },
        planTier: "pro",
        billingCycle: "annual",
        amountIdr: 1190000,
        nowMs: now,
      })
    ).toBe(false);
  });

  it("maps multi-method preferences (all, credit_card, qris, bank_transfer) to Midtrans enabled_payments and isolates order reuse per method", () => {
    const all = resolveEnabledMidtransPayments("all");
    expect(all).toContain("credit_card");
    expect(all).toContain("other_qris");
    expect(all).toContain("bca_va");
    expect(all).toContain("gopay");

    expect(resolveEnabledMidtransPayments("credit_card")).toEqual(["credit_card"]);
    expect(resolveEnabledMidtransPayments("qris")).toEqual(["other_qris", "gopay", "shopeepay"]);
    expect(resolveEnabledMidtransPayments("bank_transfer")).toContain("bca_va");
    expect(resolveEnabledMidtransPayments("bank_transfer")).not.toContain("credit_card");

    const now = Date.UTC(2026, 11, 4, 8, 0, 0);
    const qrisOrder = {
      status: "pending",
      plan_tier: "pro",
      billing_cycle: "annual",
      amount_idr: 1190000,
      payment_method: "midtrans_qris",
      expires_at: new Date(now + MIN_REUSABLE_ORDER_REMAINING_MS + 60_000).toISOString(),
      checkout_url: "https://app.midtrans.com/snap/v4/redirection/qris-only",
    };

    // Switching from QRIS to Credit/Debit Card MUST NOT reuse an old QRIS-only order!
    expect(
      isReusablePendingOrder({
        order: qrisOrder,
        planTier: "pro",
        billingCycle: "annual",
        amountIdr: 1190000,
        paymentMethod: "credit_card",
        nowMs: now,
      })
    ).toBe(false);

    expect(
      isReusablePendingOrder({
        order: qrisOrder,
        planTier: "pro",
        billingCycle: "annual",
        amountIdr: 1190000,
        paymentMethod: "qris",
        nowMs: now,
      })
    ).toBe(true);
  });

  it("sends enabled_payments, credit_card 3DS, return_url, and callbacks.finish to Neriah Pro Proxy", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            transaction_id: "tx-return-check",
            checkout_url: "https://app.midtrans.com/snap/v4/redirection/tx-return-check",
            expires_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            enabled_payments: [{ type: "credit_card" }, { type: "qris" }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );

    const returnUrl = "https://schedulex-seven.vercel.app/id/payment/return?order_code=NPRO-SCH-RET01";
    const result = await chargeQrisViaGateway({
      cfg: {
        ...DEFAULT_PAYMENT_GATEWAY_CONFIG,
        mode: "neriahpro_proxy",
        neriahproApiKey: "test-api-key",
        neriahproWebhookSecret: "test-secret",
      },
      orderCode: "NPRO-SCH-RET01",
      amountIdr: 470000,
      planTier: "basic",
      billingCycle: "annual",
      customerEmail: "buyer@example.com",
      customerName: "Buyer",
      callbackUrl: "https://schedulex-seven.vercel.app/api/webhooks/neriahpro-midtrans",
      returnUrl,
      paymentMethod: "credit_card",
    });

    const sentInit = fetchSpy.mock.calls[0]?.[1];
    const sentBody = JSON.parse(String(sentInit?.body || "{}")) as {
      payment_channel?: string;
      enabled_payments?: string[];
      credit_card?: { secure?: boolean };
      return_url?: string;
      finish_url?: string;
      callbacks?: { finish?: string };
    };
    expect(sentBody.payment_channel).toBe("credit_card");
    expect(sentBody.enabled_payments).toEqual(["credit_card"]);
    expect(sentBody.credit_card?.secure).toBe(true);
    expect(sentBody.return_url).toBe(returnUrl);
    expect(sentBody.finish_url).toBe(returnUrl);
    expect(sentBody.callbacks?.finish).toBe(returnUrl);
    expect(result.availableChannels).toEqual(["credit_card", "qris"]);
  });

  it("uses Midtrans Direct Snap API with credit_card 3DS & callbacks.finish when Midtrans Server Key is configured", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            token: "direct-snap-token-123",
            redirect_url: "https://app.midtrans.com/snap/v4/redirection/direct-snap-token-123",
          }),
          { status: 201, headers: { "Content-Type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            enabled_payments: [{ type: "credit_card" }, { type: "bca_va" }, { type: "qris" }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );

    const returnUrl = "https://schedulex-seven.vercel.app/id/payment/return?order_code=NPRO-SCH-DIR01";
    const result = await chargeQrisViaGateway({
      cfg: {
        ...DEFAULT_PAYMENT_GATEWAY_CONFIG,
        mode: "midtrans_direct",
        midtransServerKey: "Mid-server-test-key",
        midtransIsProduction: true,
      },
      orderCode: "NPRO-SCH-DIR01",
      amountIdr: 1190000,
      planTier: "pro",
      billingCycle: "annual",
      customerEmail: "buyer@example.com",
      customerName: "Buyer",
      callbackUrl: "https://schedulex-seven.vercel.app/api/webhooks/neriahpro-midtrans",
      returnUrl,
      paymentMethod: "all",
    });

    expect(String(fetchSpy.mock.calls[0]?.[0])).toBe("https://app.midtrans.com/snap/v1/transactions");
    const sentBody = JSON.parse(String(fetchSpy.mock.calls[0]?.[1]?.body || "{}")) as {
      enabled_payments?: string[];
      credit_card?: { secure?: boolean };
      callbacks?: { finish?: string };
    };
    expect(sentBody.enabled_payments).toContain("credit_card");
    expect(sentBody.enabled_payments).toContain("bca_va");
    expect(sentBody.credit_card?.secure).toBe(true);
    expect(sentBody.callbacks?.finish).toBe(returnUrl);
    expect(result.connected).toBe(true);
    expect(result.checkoutUrl).toContain("direct-snap-token-123");
    expect(result.availableChannels).toContain("credit_card");
  });
});
