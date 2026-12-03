import { NextResponse } from "next/server";
import { loadPaymentGatewayConfig } from "@/lib/payment-gateway";

export async function GET() {
  const cfg = await loadPaymentGatewayConfig(false);
  return NextResponse.json(
    {
      ok: true,
      merchantDisplayName: cfg.merchantDisplayName || "Neriah Pro",
      mode: cfg.mode,
      prices: {
        basicMonthlyIdr: cfg.basicMonthlyIdr,
        basicAnnualIdr: cfg.basicAnnualIdr,
        proMonthlyIdr: cfg.proMonthlyIdr,
        proAnnualIdr: cfg.proAnnualIdr,
      },
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
      },
    }
  );
}
