import { extractBearerToken, isApiAuthConfigured, verifySupabaseAccessToken } from "../services/supabaseAuth.js";

/**
 * Requires a valid Supabase JWT on protected API routes.
 * Sets req.userId (uuid) and req.authUser on success.
 *
 * Set API_AUTH_DISABLED=true only for local dev without Supabase.
 */
export async function requireAuth(req, res, next) {
  if (process.env.API_AUTH_DISABLED === "true") {
    req.userId = null;
    req.authUser = null;
    return next();
  }

  if (!isApiAuthConfigured()) {
    console.error("API auth misconfigured: set SUPABASE_URL and SUPABASE_ANON_KEY on the backend.");
    return res.status(503).json({ error: "Authentication is not configured on this server." });
  }

  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Authentication required" });
  }

  const user = await verifySupabaseAccessToken(token);
  if (!user) {
    return res.status(401).json({ error: "Invalid or expired token" });
  }

  req.userId = user.id;
  req.authUser = user;
  return next();
}
