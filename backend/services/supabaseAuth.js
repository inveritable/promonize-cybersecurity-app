/**
 * Verify Supabase access tokens via the Auth API (signature checked server-side).
 */

function supabaseConfig() {
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
  const anonKey =
    process.env.SUPABASE_ANON_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    "";
  return { url, anonKey };
}

export function extractBearerToken(req) {
  const header = req.get("authorization") || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}

/** Returns { id, email, ... } or null when invalid. */
export async function verifySupabaseAccessToken(token) {
  const { url, anonKey } = supabaseConfig();
  if (!url || !anonKey || !token) return null;

  try {
    const res = await fetch(`${url}/auth/v1/user`, {
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: anonKey,
      },
    });
    if (!res.ok) return null;
    const user = await res.json();
    return user?.id ? user : null;
  } catch (error) {
    console.error("Supabase token verification failed:", error);
    return null;
  }
}

export function isApiAuthConfigured() {
  const { url, anonKey } = supabaseConfig();
  return Boolean(url && anonKey);
}
