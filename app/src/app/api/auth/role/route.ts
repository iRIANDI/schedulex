import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  getDailyAiLimitForPlan,
  getMaxProfilesForPlan,
  getMaxQuizLevelForPlan,
  hasPermission,
  normalizePlanTier,
  normalizeRbacRole,
} from "@/lib/rbac";

function getRuntimeAdminEmails(): string[] {
  const combined = `${process.env.ADMIN_EMAILS ?? ""},${process.env.NEXT_PUBLIC_ADMIN_EMAILS ?? ""}`;
  return combined
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export async function GET() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return NextResponse.json({
      authenticated: false,
      isAdmin: false,
      plan: "free",
      rbacRole: "member",
      maxQuizLevel: 2,
      maxProfiles: 1,
      dailyAiLimit: 15,
    });
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({
        authenticated: false,
        isAdmin: false,
        plan: "free",
        rbacRole: "member",
        maxQuizLevel: 2,
        maxProfiles: 1,
        dailyAiLimit: 15,
      });
    }

    const email = (user.email || "").toLowerCase();
    const listedAdmin = getRuntimeAdminEmails().includes(email);

    const { data: profile } = await supabase
      .from("profiles")
      .select("plan, plan_expires_at, rbac_role")
      .eq("id", user.id)
      .maybeSingle();

    let plan = normalizePlanTier(profile?.plan);
    if (
      plan !== "free" &&
      plan !== "admin" &&
      profile?.plan_expires_at &&
      new Date(profile.plan_expires_at) < new Date()
    ) {
      plan = "free";
    }

    const rbacRole = normalizeRbacRole(profile?.rbac_role, plan, listedAdmin);
    const isAdmin = hasPermission(rbacRole, plan, "admin:access");
    const effectivePlan = rbacRole === "super_admin" ? "admin" : plan;
    const dailyLimit = getDailyAiLimitForPlan(effectivePlan, rbacRole);

    return NextResponse.json({
      authenticated: true,
      isAdmin,
      plan: effectivePlan,
      rbacRole,
      maxQuizLevel: getMaxQuizLevelForPlan(effectivePlan, rbacRole),
      maxProfiles: getMaxProfilesForPlan(effectivePlan, rbacRole),
      dailyAiLimit: dailyLimit === Infinity ? -1 : dailyLimit,
    });
  } catch {
    return NextResponse.json({
      authenticated: false,
      isAdmin: false,
      plan: "free",
      rbacRole: "member",
      maxQuizLevel: 2,
      maxProfiles: 1,
      dailyAiLimit: 15,
    });
  }
}
