import * as WebBrowser from "expo-web-browser";
import { makeRedirectUri } from "expo-auth-session";
import { supabase } from "./supabase";

WebBrowser.maybeCompleteAuthSession();

function getQueryParams(input: string): {
  errorCode: string | null;
  params: Record<string, string>;
} {
  const url = new URL(input, "https://phony.example");
  const errorCode = url.searchParams.get("errorCode");
  url.searchParams.delete("errorCode");
  const params = Object.fromEntries(url.searchParams);
  if (url.hash) {
    new URLSearchParams(url.hash.replace(/^#/, "")).forEach((value, key) => {
      params[key] = value;
    });
  }
  return { errorCode, params };
}

export function getAuthRedirectUri(): string {
  const configured = process.env.EXPO_PUBLIC_SUPABASE_REDIRECT_URL?.trim();
  if (configured) return configured;
  return makeRedirectUri({ scheme: "promonize", path: "auth/callback" });
}

/** Complete Supabase auth from a deep-link or browser callback URL. */
export async function createSessionFromUrl(url: string): Promise<void> {
  if (!supabase) throw new Error("Supabase is not configured.");
  if (!url.includes("auth/callback")) return;

  const { params, errorCode } = getQueryParams(url);
  if (errorCode) throw new Error(errorCode);

  if (params.code) {
    const { error } = await supabase.auth.exchangeCodeForSession(params.code);
    if (error) throw error;
    return;
  }

  const accessToken = params.access_token;
  const refreshToken = params.refresh_token;
  if (!accessToken) return;

  const { error } = await supabase.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken ?? "",
  });
  if (error) throw error;
}

export async function signInWithGoogle(): Promise<void> {
  if (!supabase) throw new Error("Supabase is not configured.");

  const redirectTo = getAuthRedirectUri();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo,
      skipBrowserRedirect: true,
    },
  });
  if (error) throw error;
  if (!data.url) throw new Error("Google sign-in could not be started.");

  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type === "success") {
    await createSessionFromUrl(result.url);
    return;
  }
  if (result.type === "cancel" || result.type === "dismiss") {
    return;
  }
  throw new Error("Google sign-in did not complete.");
}
