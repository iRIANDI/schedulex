"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  downloadFromCloud,
  startSync,
  stopSync,
  uploadToCloud,
  clearLocalUserData,
} from "@/lib/supabase/sync";
import type { User, Session } from "@supabase/supabase-js";
import type { RbacRole } from "@/lib/rbac";

type PlanInfo = {
  plan: string;
  rbacRole: RbacRole;
  dailyLimit: number;
  todayUsed: number;
  maxQuizLevel: number;
  maxProfiles: number;
};

type AuthContextType = {
  user: User | null;
  session: Session | null;
  loading: boolean;
  isAdmin: boolean;
  planInfo: PlanInfo | null;
  refreshPlan: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextType>({
  user: null,
  session: null,
  loading: true,
  isAdmin: false,
  planInfo: null,
  refreshPlan: async () => {},
  signOut: async () => {},
});

export function useAuth() {
  return useContext(AuthContext);
}

const ADMIN_EMAILS = (process.env.NEXT_PUBLIC_ADMIN_EMAILS ?? "")
  .split(",")
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);

const PLAN_LIMITS: Record<string, number> = {
  free: 15,
  basic: 120,
  pro: Infinity,
  admin: Infinity,
};

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(
    () =>
      Boolean(
        process.env.NEXT_PUBLIC_SUPABASE_URL &&
          process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      )
  );
  const [planInfo, setPlanInfo] = useState<PlanInfo | null>(null);
  const [serverIsAdmin, setServerIsAdmin] = useState(false);
  const syncedUserIdRef = useRef<string | null>(null);

  const fetchPlanInfo = useCallback(async (userId: string, userEmail: string) => {
    try {
      const supabase = createClient();
      const isEnvAdmin = ADMIN_EMAILS.includes(userEmail.toLowerCase());

      // Dynamic server-side role & RBAC verification
      let roleIsAdmin = isEnvAdmin;
      let serverPlan: string | null = null;
      let serverRbacRole: RbacRole = isEnvAdmin ? "super_admin" : "member";
      let serverMaxQuizLevel = 2;
      let serverMaxProfiles = 1;
      try {
        const roleRes = await fetch("/api/auth/role", { cache: "no-store" });
        if (roleRes.ok) {
          const roleJson = (await roleRes.json()) as {
            isAdmin?: boolean;
            plan?: string;
            rbacRole?: RbacRole;
            maxQuizLevel?: number;
            maxProfiles?: number;
          };
          if (roleJson.isAdmin) roleIsAdmin = true;
          if (roleJson.plan) serverPlan = roleJson.plan;
          if (roleJson.rbacRole) serverRbacRole = roleJson.rbacRole;
          if (typeof roleJson.maxQuizLevel === "number") serverMaxQuizLevel = roleJson.maxQuizLevel;
          if (typeof roleJson.maxProfiles === "number") serverMaxProfiles = roleJson.maxProfiles;
        }
      } catch {
        // Fallback to direct Supabase query below
      }

      if (roleIsAdmin && serverRbacRole === "super_admin") {
        setServerIsAdmin(true);
        setPlanInfo({
          plan: "admin",
          rbacRole: "super_admin",
          dailyLimit: Infinity,
          todayUsed: 0,
          maxQuizLevel: 10,
          maxProfiles: 99,
        });
        return;
      }

      const { data: profile } = await supabase
        .from("profiles")
        .select("plan, plan_expires_at, rbac_role")
        .eq("id", userId)
        .maybeSingle();

      let plan = serverPlan || profile?.plan || "free";
      if (
        plan !== "free" &&
        plan !== "admin" &&
        profile?.plan_expires_at &&
        new Date(profile.plan_expires_at) < new Date()
      ) {
        plan = "free";
      }

      const effectiveRole: RbacRole =
        roleIsAdmin
          ? serverRbacRole
          : (profile?.rbac_role as RbacRole) || (plan === "admin" ? "super_admin" : "member");

      setServerIsAdmin(roleIsAdmin || plan === "admin" || effectiveRole === "super_admin" || effectiveRole === "moderator" || effectiveRole === "mentor");

      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const { count } = await supabase
        .from("usage_logs")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("action", "message")
        .gte("created_at", today.toISOString());

      setPlanInfo({
        plan,
        rbacRole: effectiveRole,
        dailyLimit: PLAN_LIMITS[plan] ?? 15,
        todayUsed: count ?? 0,
        maxQuizLevel: plan === "pro" || plan === "admin" ? 10 : plan === "basic" ? 5 : serverMaxQuizLevel,
        maxProfiles: plan === "pro" || plan === "admin" ? 99 : plan === "basic" ? 3 : serverMaxProfiles,
      });
    } catch {
      // Ignore errors
    }
  }, []);

  const refreshPlan = async () => {
    if (user?.email) {
      await fetchPlanInfo(user.id, user.email);
    }
  };

  useEffect(() => {
    // Skip if Supabase is not configured (loading already initialized false)
    if (
      !process.env.NEXT_PUBLIC_SUPABASE_URL ||
      !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    ) {
      return;
    }

    let active = true;
    const supabase = createClient();

    // Safety fallback so initial paint never blocks indefinitely if auth storage stalls
    const timeout = setTimeout(() => {
      if (active) setLoading(false);
    }, 4000);

    // IMPORTANT: Keep onAuthStateChange strictly SYNCHRONOUS!
    // Calling async Supabase queries (downloadFromCloud / fetchPlanInfo / getSession) inside
    // onAuthStateChange re-enters GoTrue's Navigator Web Lock (`lock:sb-*-auth-token`),
    // causing a 5000ms deadlock and `AbortError: Lock broken by another request with the 'steal' option`.
    // INITIAL_SESSION fires automatically on subscribe, avoiding a duplicate concurrent getSession() call.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      clearTimeout(timeout);
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      setLoading(false);

      if (event === "SIGNED_OUT") {
        syncedUserIdRef.current = null;
        setPlanInfo(null);
        setServerIsAdmin(false);
        stopSync();
      }
    });

    return () => {
      active = false;
      clearTimeout(timeout);
      subscription.unsubscribe();
    };
  }, []);

  // Run cloud sync & plan checks in a separate effect AFTER GoTrue releases its auth lock.
  useEffect(() => {
    if (!user?.id) {
      syncedUserIdRef.current = null;
      return;
    }

    const userId = user.id;
    const userEmail = user.email || "";

    // Defer by a macrotask so any concurrent auth initialization lock has fully released
    const timer = window.setTimeout(() => {
      if (syncedUserIdRef.current !== userId) {
        syncedUserIdRef.current = userId;
        void downloadFromCloud(userId).catch(() => {});
        startSync(userId);
      }
      void fetchPlanInfo(userId, userEmail);
    }, 0);

    return () => window.clearTimeout(timer);
  }, [user?.id, user?.email, fetchPlanInfo]);

  // Periodically refresh plan info (catches webhook updates after payment)
  // Also refresh when tab becomes visible (user returns from payment page)
  useEffect(() => {
    if (!user?.email) return;

    const doRefresh = () => fetchPlanInfo(user.id, user.email || "");

    // Refresh every 60 seconds
    const interval = setInterval(doRefresh, 60_000);

    // Refresh when tab becomes visible
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        doRefresh();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [user?.id, user?.email, fetchPlanInfo]);

  const isAdmin =
    serverIsAdmin ||
    (!!user?.email && ADMIN_EMAILS.includes(user.email.toLowerCase())) ||
    planInfo?.plan === "admin";

  const signOut = async () => {
    // Clear state immediately so UI updates
    setUser(null);
    setSession(null);
    stopSync();
    clearLocalUserData();

    if (
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    ) {
      try {
        if (user) {
          await Promise.race([
            uploadToCloud(user.id),
            new Promise((r) => setTimeout(r, 3000)),
          ]);
        }
        const supabase = createClient();
        await Promise.race([
          supabase.auth.signOut(),
          new Promise((r) => setTimeout(r, 3000)),
        ]);
      } catch {
        // Ignore errors, user is already logged out locally
      }
    }
  };

  return (
    <AuthContext.Provider value={{ user, session, loading, isAdmin, planInfo, refreshPlan, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}
