/**
 * Server-side 2-step verification guard.
 * If the (server-verified) user has an active TOTP factor, the session token must carry aal2.
 * Factors come from supabase.auth.getUser() (fresh from the Auth server, not the cookie copy),
 * and the aal claim is read from the same access token getUser() just validated.
 */
import type { User } from "@supabase/supabase-js";

type SessionReader = {
  auth: {
    getSession: () => Promise<{ data: { session: { access_token: string } | null } }>;
  };
};

export const MFA_REQUIRED_ERROR =
  "Verifikasi 2 langkah diperlukan. Masukkan kode dari aplikasi authenticator Anda. / Two-step verification required.";

export function hasVerifiedMfa(user: Pick<User, "factors">): boolean {
  return (user.factors ?? []).some((f) => f.status === "verified");
}

export async function isMfaSatisfied(supabase: SessionReader, user: Pick<User, "factors">): Promise<boolean> {
  if (!hasVerifiedMfa(user)) return true;
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return false;
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8")) as {
      aal?: string;
    };
    return payload.aal === "aal2";
  } catch {
    return false;
  }
}
