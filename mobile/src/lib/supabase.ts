import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";

const supabaseUrl =
  process.env.EXPO_PUBLIC_SUPABASE_URL ||
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  "";

const supabaseAnonKey =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ||
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  "";

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export type SupabaseReachability = {
  ok: boolean;
  message: string;
};

export async function checkSupabaseReachable(): Promise<SupabaseReachability> {
  if (!isSupabaseConfigured) {
    return {
      ok: false,
      message: "Supabase is not configured. Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY to mobile/.env.",
    };
  }

  try {
    const response = await fetch(`${supabaseUrl.replace(/\/$/, "")}/auth/v1/health`, {
      headers: { apikey: supabaseAnonKey },
    });

    if (!response.ok) {
      return {
        ok: false,
        message: `Supabase returned HTTP ${response.status}. Check your project URL and anon key in mobile/.env.`,
      };
    }

    return { ok: true, message: "Connected to Supabase." };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    const unreachable =
      /network request failed|failed to fetch|could not connect|unable to resolve host|enotfound|getaddrinfo/i.test(
        detail,
      );

    if (unreachable) {
      return {
        ok: false,
        message:
          "Cannot reach Supabase. Your project URL may be wrong or the project was deleted. Confirm it in the Supabase dashboard (Settings → API) and update mobile/.env.",
      };
    }

    return { ok: false, message: detail || "Could not reach Supabase." };
  }
}

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        storage: AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    })
  : null;

// Catch server responses that indicate the refresh token is invalid and
// proactively clear the local session so the app doesn't repeatedly attempt
// refreshes with a missing/invalid token.
if (supabase && typeof global !== "undefined" && typeof global.fetch === "function") {
  const originalFetch = global.fetch.bind(global);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  global.fetch = async (...args: any[]) => {
    const res = await originalFetch(...args);
    // Try to parse JSON safely; many non-auth calls will return non-JSON.
    try {
      const clone = res.clone();
      const data = await clone.json().catch(() => null);
      const errString =
        data && (data.error || data.message || data.error_description || "");
      if (typeof errString === "string" && /refresh token/i.test(errString)) {
        // Sign out to clear any stale session/refresh token.
        // Fire-and-forget; don't block the original request.
        supabase.auth.signOut().catch(() => undefined);
      }
    } catch (_e) {
      // ignore
    }
    return res;
  };
}

// Also listen for auth state events so we can proactively handle token
// refresh failures coming from the client library. On refresh failures we
// sign out and remove the stored session token to avoid repeated failed
// refresh attempts that crash the app runtime.
if (supabase) {
  supabase.auth.onAuthStateChange((event) => {
    try {
      if (event === "TOKEN_REFRESH_FAILED" || event === "SIGNED_OUT") {
        // Best-effort cleanup: sign out and remove persisted token
        supabase.auth.signOut().catch(() => undefined);
        AsyncStorage.removeItem("supabase.auth.token").catch(() => undefined);
        console.warn("Supabase: cleared session after auth event:", event);
      }
    } catch (e) {
      // ignore
    }
  });
}
