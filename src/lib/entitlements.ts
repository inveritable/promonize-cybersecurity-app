import { supabase } from "./supabase";
import type { EntitlementStatus, PlanId, ServerEntitlement } from "./subscription";

function normalizePlan(value: unknown): PlanId {
  return value === "premium" || value === "family" ? value : "free";
}

function normalizeStatus(value: unknown): EntitlementStatus {
  return value === "trialing" || value === "past_due" || value === "canceled" || value === "expired"
    ? value
    : "active";
}

function normalizeTimestamp(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

/**
 * Read the caller's *effective* entitlement from Supabase. This resolves both a
 * user's own purchased plan and a Family plan inherited via household membership
 * (see the get_effective_entitlement RPC). Returns null when Supabase is
 * unconfigured, the user is signed out, or the request fails — callers fall back
 * to the local cache.
 */
export async function loadEntitlementFromSupabase(): Promise<ServerEntitlement | null> {
  try {
    if (!supabase) return null;

    const [{ data, error }, ownRowResult] = await Promise.all([
      supabase.rpc("get_effective_entitlement"),
      supabase.from("entitlements").select("incident_protection").maybeSingle(),
    ]);
    if (error) throw error;

    const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | undefined;
    if (!row) return null;

    const ownRow = ownRowResult.data as { incident_protection?: unknown } | null;
    const incidentProtection = ownRow?.incident_protection === true;

    return {
      plan: normalizePlan(row.plan),
      incidentProtection,
      premiumTrialEndsAt: normalizeTimestamp(row.premium_trial_ends_at),
      status: normalizeStatus(row.status),
      currentPeriodEndsAt: normalizeTimestamp(row.current_period_ends_at),
    };
  } catch {
    // Entitlement reads are best-effort; the local cache remains usable offline.
    return null;
  }
}
