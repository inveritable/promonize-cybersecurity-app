import { supabase } from "./supabase";

/** Authorization headers for Promonize backend API calls. */
export async function apiAuthHeaders(
  extra: Record<string, string> = {},
): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    "User-Agent": "PromonizeMobile/1.0",
    ...extra,
  };
  if (!supabase) return headers;
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (token) headers.Authorization = `Bearer ${token}`;
  } catch {
    /* best-effort */
  }
  return headers;
}
