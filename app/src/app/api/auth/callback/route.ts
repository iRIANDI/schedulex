import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { EmailOtpType } from "@supabase/supabase-js";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type"); // "recovery" | "signup" | "email" | "magiclink"
  const rawNext = searchParams.get("next") ?? "/id";
  const safeNext = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/id";

  const cookieStore = await cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        },
      },
    }
  );

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const sep = safeNext.includes("?") ? "&" : "?";
      if (type === "recovery") {
        return NextResponse.redirect(`${origin}${safeNext}${sep}auth=recovery`);
      }
      return NextResponse.redirect(`${origin}${safeNext}${sep}auth=confirmed`);
    }
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: type as EmailOtpType,
    });
    if (!error) {
      const sep = safeNext.includes("?") ? "&" : "?";
      if (type === "recovery") {
        return NextResponse.redirect(`${origin}${safeNext}${sep}auth=recovery`);
      }
      return NextResponse.redirect(`${origin}${safeNext}${sep}auth=confirmed`);
    }
  }

  return NextResponse.redirect(`${origin}/id`);
}
