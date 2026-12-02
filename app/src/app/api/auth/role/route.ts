import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

function getRuntimeAdminEmails(): string[] {
  const combined = `${process.env.ADMIN_EMAILS ?? ""},${process.env.NEXT_PUBLIC_ADMIN_EMAILS ?? ""}`;
  return combined
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export async function GET() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return NextResponse.json({ authenticated: false, isAdmin: false, plan: "free" });
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ authenticated: false, isAdmin: false, plan: "free" });
    }

    const email = (user.email || "").toLowerCase();
    const listedAdmin = getRuntimeAdminEmails().includes(email);

    const { data: profile } = await supabase
      .from("profiles")
      .select("plan, plan_expires_at")
      .eq("id", user.id)
      .maybeSingle();

    let plan = profile?.plan || "free";
    if (
      plan !== "free" &&
      plan !== "admin" &&
      profile?.plan_expires_at &&
      new Date(profile.plan_expires_at) < new Date()
    ) {
      plan = "free";
    }

    const isAdmin = listedAdmin || plan === "admin";
    return NextResponse.json({
      authenticated: true,
      isAdmin,
      plan: isAdmin ? "admin" : plan,
    });
  } catch {
    return NextResponse.json({ authenticated: false, isAdmin: false, plan: "free" });
  }
}
