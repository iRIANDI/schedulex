/**
 * Shared server-side Admin Authentication, RBAC Permission & 2FA (AAL2) Guard.
 * Single source of truth used by all `/api/admin/*` route handlers.
 */
import { createClient as createSupabaseAdmin, type User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { isMfaSatisfied, MFA_REQUIRED_ERROR } from "@/lib/supabase/mfa-guard";
import {
  hasPermission,
  normalizePlanTier,
  normalizeRbacRole,
  type Permission,
} from "@/lib/rbac";

export type AdminAuthResult =
  | { ok: true; user: User }
  | { ok: false; status: number; error: string };

export function getServiceSupabaseClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createSupabaseAdmin(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function getAdminEmails(): string[] {
  return `${process.env.ADMIN_EMAILS ?? ""},${process.env.NEXT_PUBLIC_ADMIN_EMAILS ?? ""}`
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Verifies an authenticated session + 2FA AAL2 (when user has TOTP enabled)
 * + either Superadmin role or a specific RBAC `permission`.
 */
export async function verifyAdminRequest(
  permission?: Permission,
  deniedMessage?: string
): Promise<AdminAuthResult> {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return { ok: false, status: 503, error: "Supabase not configured" };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, status: 401, error: "Authentication required" };
  }

  if (!(await isMfaSatisfied(supabase, user))) {
    return { ok: false, status: 403, error: MFA_REQUIRED_ERROR };
  }

  const email = (user.email || "").toLowerCase();
  const isEnvAdmin = getAdminEmails().includes(email);

  const { data: prof } = await supabase
    .from("profiles")
    .select("plan, rbac_role")
    .eq("id", user.id)
    .maybeSingle();

  const plan = normalizePlanTier(prof?.plan);
  const role = normalizeRbacRole(prof?.rbac_role, prof?.plan, isEnvAdmin);

  if (permission) {
    if (!hasPermission(role, plan, permission)) {
      return {
        ok: false,
        status: 403,
        error: deniedMessage || "Insufficient admin permission",
      };
    }
    return { ok: true, user };
  }

  const isSuperAdmin =
    isEnvAdmin || plan === "admin" || role === "super_admin";
  if (!isSuperAdmin) {
    return {
      ok: false,
      status: 403,
      error: deniedMessage || "Superadmin access required",
    };
  }

  return { ok: true, user };
}

export async function verifySuperAdmin(): Promise<AdminAuthResult> {
  return verifyAdminRequest(undefined, "Superadmin access required");
}
