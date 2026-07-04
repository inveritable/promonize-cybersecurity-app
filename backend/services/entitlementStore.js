import { getPgPool } from "./postgres.js";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** RevenueCat app_user_id is only persisted when it maps to a real Supabase auth user. */
export function isUuid(value) {
  return typeof value === "string" && UUID_RE.test(value);
}

/**
 * Upsert the authoritative entitlement for a user. Runs over the direct Postgres
 * connection (service-level), which bypasses RLS — this is the only place allowed
 * to write `public.entitlements`.
 */
export async function upsertEntitlement(entitlement) {
  const pool = getPgPool();
  if (!pool) throw new Error("DATABASE_URL is not configured");

  const {
    userId,
    plan,
    incidentProtection = false,
    premiumTrialEndsAt = null,
    status,
    currentPeriodEndsAt = null,
    provider = "revenuecat",
    providerCustomerId = null,
  } = entitlement;

  await pool.query(
    `insert into public.entitlements
       (user_id, plan, incident_protection,
        premium_trial_ends_at, status, current_period_ends_at, provider, provider_customer_id)
     values ($1, $2, $3, $4, $5, $6, $7, $8)
     on conflict (user_id) do update set
       plan = excluded.plan,
       incident_protection = excluded.incident_protection,
       premium_trial_ends_at = excluded.premium_trial_ends_at,
       status = excluded.status,
       current_period_ends_at = excluded.current_period_ends_at,
       provider = excluded.provider,
       provider_customer_id = excluded.provider_customer_id`,
    [
      userId,
      plan,
      incidentProtection,
      premiumTrialEndsAt,
      status,
      currentPeriodEndsAt,
      provider,
      providerCustomerId,
    ],
  );
}
