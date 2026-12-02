import createIntlMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "./i18n/routing";
import { updateSession } from "./lib/supabase/middleware";

const intlMiddleware = createIntlMiddleware(routing);

function getCountry(request: NextRequest): string {
  const cf = request.headers.get("cf-ipcountry");
  if (cf) return cf.toUpperCase();
  const vercel = request.headers.get("x-vercel-ip-country");
  if (vercel) return vercel.toUpperCase();
  return "";
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const country = getCountry(request);
  const isCN = country === "CN";

  // Legacy /zh or /ja bookmarks -> gracefully redirect to Tier-1 /en + activate Tier-2 Google Translate cookie
  const tier2Match = /^\/(zh|ja)(\/.*|$)/.exec(pathname);
  if (tier2Match) {
    const gtCode = tier2Match[1] === "zh" ? "zh-CN" : "ja";
    const rest = tier2Match[2] || "";
    const url = request.nextUrl.clone();
    url.pathname = `/en${rest}`;
    const response = NextResponse.redirect(url);
    response.cookies.set("googtrans", `/en/${gtCode}`, { path: "/", maxAge: 60 * 60 * 24 * 30 });
    return response;
  }

  // Run next-intl middleware (Tier-1 native: id & en)
  const response = intlMiddleware(request);
  const res = response as NextResponse;

  if (isCN) {
    res.cookies.set("geo-cn", "1", { path: "/", maxAge: 86400 });
  }

  // Refresh Supabase auth session cookies
  return updateSession(request, res);
}

export const config = {
  matcher: "/((?!api|trpc|_next|_vercel|.*\\..*).*)",
};
