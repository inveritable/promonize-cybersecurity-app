// Maps RevenueCat state into our `entitlements` row shape. We prefer fetching the
// full current subscriber from the REST API (authoritative, easy to reason about)
// and fall back to deriving from the webhook event payload when the key is absent.

const RC_API_BASE = "https://api.revenuecat.com/v1";

const ENTITLEMENT = {
  premium: "premium",
  family: "family",
};

function toIso(value) {
  if (!value) return null;
  if (typeof value === "number") return new Date(value).toISOString();
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

function isActive(expiresIso, nowMs) {
  if (!expiresIso) return true; // lifetime / non-expiring entitlement
  const end = Date.parse(expiresIso);
  return Number.isFinite(end) ? end > nowMs : false;
}

/** Fetch the full subscriber record from RevenueCat's REST API. Returns null when unconfigured. */
export async function fetchSubscriber(appUserId) {
  const secret = process.env.REVENUECAT_SECRET_API_KEY;
  if (!secret) return null;

  const res = await fetch(`${RC_API_BASE}/subscribers/${encodeURIComponent(appUserId)}`, {
    headers: { Authorization: `Bearer ${secret}`, Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`RevenueCat API responded ${res.status}`);
  const json = await res.json();
  return json?.subscriber ?? null;
}

/** Map a RevenueCat REST subscriber object to our entitlement shape. */
export function mapSubscriberToEntitlement(subscriber, nowMs = Date.now()) {
  const entitlements = subscriber?.entitlements ?? {};
  const subscriptions = subscriber?.subscriptions ?? {};

  const familyEnt = entitlements[ENTITLEMENT.family];
  const premiumEnt = entitlements[ENTITLEMENT.premium];
  const familyActive = familyEnt && isActive(toIso(familyEnt.expires_date), nowMs);
  const premiumActive = premiumEnt && isActive(toIso(premiumEnt.expires_date), nowMs);

  const plan = familyActive ? "family" : premiumActive ? "premium" : "free";
  const primary = familyActive ? familyEnt : premiumActive ? premiumEnt : null;

  let status = "expired";
  let currentPeriodEndsAt = null;
  let premiumTrialEndsAt = null;

  if (primary) {
    currentPeriodEndsAt = toIso(primary.expires_date);
    const sub = subscriptions[primary.product_identifier] ?? null;
    if (sub?.period_type === "trial") {
      status = "trialing";
      premiumTrialEndsAt = currentPeriodEndsAt;
    } else if (sub?.billing_issues_detected_at) {
      status = "past_due";
    } else {
      status = "active";
    }
  }

  return {
    plan,
    incidentProtection: false,
    premiumTrialEndsAt,
    status,
    currentPeriodEndsAt,
  };
}

/** Fallback: derive entitlement from a single webhook event when REST fetch is unavailable. */
export function mapEventToEntitlement(event, nowMs = Date.now()) {
  const ids = Array.isArray(event?.entitlement_ids) ? event.entitlement_ids : [];
  const expiresIso = toIso(event?.expiration_at_ms);
  const active = isActive(expiresIso, nowMs);

  const familyActive = ids.includes(ENTITLEMENT.family) && active;
  const premiumActive = ids.includes(ENTITLEMENT.premium) && active;
  const plan = familyActive ? "family" : premiumActive ? "premium" : "free";

  let status = "expired";
  let premiumTrialEndsAt = null;
  if (plan !== "free") {
    if (event?.period_type === "TRIAL") {
      status = "trialing";
      premiumTrialEndsAt = expiresIso;
    } else {
      status = "active";
    }
  }

  return {
    plan,
    incidentProtection: false,
    premiumTrialEndsAt,
    status,
    currentPeriodEndsAt: plan === "free" ? null : expiresIso,
  };
}
