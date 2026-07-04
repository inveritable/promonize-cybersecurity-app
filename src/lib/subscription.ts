import AsyncStorage from "@react-native-async-storage/async-storage";

/** Consumer plans; `free` means no active subscription. */
export type PlanId = "free" | "premium" | "family";

/** Premium subscription: 7-day trial after payment method, then monthly billing. */
export const PREMIUM_TRIAL_DAYS = 7;

/** Lifecycle of a paid subscription, mirrored from the server `entitlements` table. */
export type EntitlementStatus = "active" | "trialing" | "past_due" | "canceled" | "expired";

export type SubscriptionState = {
  plan: PlanId;
  /** Premium+ add-on: recovery / dispute guidance unlocks in-app. */
  incidentProtection: boolean;
  /** Legacy field kept for cache migration; no longer used for gating. */
  freeDetectionsUsed: number;
  /** ISO date string when the store-managed trial ends, if any. */
  premiumTrialEndsAt: string | null;
  /** Last known entitlement status from RevenueCat or Supabase. */
  entitlementStatus: EntitlementStatus | null;
};

const STORAGE_V2 = "promonize_subscription_v2";
/** Legacy boolean from earlier builds. */
const LEGACY_PREMIUM_KEY = "promonize_subscription_premium";

export const defaultSubscription: SubscriptionState = {
  plan: "free",
  incidentProtection: false,
  freeDetectionsUsed: 0,
  premiumTrialEndsAt: null,
  entitlementStatus: null,
};

function normalizeSubscription(raw: unknown): SubscriptionState {
  if (!raw || typeof raw !== "object") return defaultSubscription;
  const o = raw as Record<string, unknown>;
  const plan = o.plan === "premium" || o.plan === "family" || o.plan === "free" ? o.plan : "free";
  const status = o.entitlementStatus;
  const entitlementStatus: EntitlementStatus | null =
    status === "active" ||
    status === "trialing" ||
    status === "past_due" ||
    status === "canceled" ||
    status === "expired"
      ? status
      : null;
  return {
    plan,
    incidentProtection: typeof o.incidentProtection === "boolean" ? o.incidentProtection : false,
    freeDetectionsUsed: typeof o.freeDetectionsUsed === "number" && o.freeDetectionsUsed >= 0 ? Math.floor(o.freeDetectionsUsed) : 0,
    premiumTrialEndsAt: typeof o.premiumTrialEndsAt === "string" ? o.premiumTrialEndsAt : null,
    entitlementStatus,
  };
}

export async function loadSubscription(): Promise<SubscriptionState> {
  try {
    const v2 = await AsyncStorage.getItem(STORAGE_V2);
    if (v2) return normalizeSubscription(JSON.parse(v2));
    const legacy = await AsyncStorage.getItem(LEGACY_PREMIUM_KEY);
    if (legacy === "true") {
      const migrated: SubscriptionState = { ...defaultSubscription, plan: "premium" };
      await saveSubscription(migrated);
      return migrated;
    }
    return defaultSubscription;
  } catch {
    return defaultSubscription;
  }
}

export async function saveSubscription(next: SubscriptionState): Promise<void> {
  await AsyncStorage.setItem(STORAGE_V2, JSON.stringify(next));
}

export function hasPaidPlan(s: SubscriptionState): boolean {
  return s.plan === "premium" || s.plan === "family";
}

/** True when the user may use the app (active premium/family or store trial). */
export function hasAppAccess(s: SubscriptionState): boolean {
  if (!hasPaidPlan(s)) return false;
  if (s.entitlementStatus === "canceled" || s.entitlementStatus === "expired") return false;
  if (s.entitlementStatus === "trialing" && s.premiumTrialEndsAt) {
    const trialEnd = Date.parse(s.premiumTrialEndsAt);
    if (Number.isFinite(trialEnd) && trialEnd < Date.now()) return false;
  }
  return true;
}

/** True during the store-managed introductory trial period. */
export function isInPremiumTrial(s: SubscriptionState, nowMs = Date.now()): boolean {
  if (s.entitlementStatus === "trialing") return true;
  if (!hasPaidPlan(s) || !s.premiumTrialEndsAt) return false;
  const end = Date.parse(s.premiumTrialEndsAt);
  return Number.isFinite(end) && end > nowMs;
}

export function canCustomizeSensitivity(s: SubscriptionState): boolean {
  return hasPaidPlan(s);
}

/**
 * Authoritative entitlement as stored on the server. The client never writes
 * this; it is fetched from Supabase and merged over the local cache.
 */
export type ServerEntitlement = {
  plan: PlanId;
  incidentProtection: boolean;
  premiumTrialEndsAt: string | null;
  status: EntitlementStatus;
  currentPeriodEndsAt: string | null;
};

/** A server entitlement grants paid features only while active/trialing and unexpired. */
export function isEntitlementActive(e: ServerEntitlement, nowMs = Date.now()): boolean {
  if (e.status === "canceled" || e.status === "expired") return false;
  if (e.currentPeriodEndsAt) {
    const end = Date.parse(e.currentPeriodEndsAt);
    if (Number.isFinite(end) && end < nowMs) return false;
  }
  return true;
}

/**
 * Merge the server entitlement over the local cache. The server is authoritative
 * for the subscription plan; local-only signals (e.g. free-tier detection counts)
 * are preserved. Incident Protection may come from the server add-on flag or a
 * local toggle while the plan is active.
 */
export function mergeServerEntitlement(
  local: SubscriptionState,
  server: ServerEntitlement,
  nowMs = Date.now(),
): SubscriptionState {
  const active = isEntitlementActive(server, nowMs);
  return {
    ...local,
    plan: active ? server.plan : "free",
    incidentProtection: active ? server.incidentProtection || local.incidentProtection : false,
    premiumTrialEndsAt: server.premiumTrialEndsAt ?? local.premiumTrialEndsAt,
    entitlementStatus: active ? server.status : server.status === "past_due" ? "past_due" : "expired",
  };
}

export function canUseFamilyMode(s: SubscriptionState): boolean {
  return s.plan === "family";
}

export function effectiveDetailedExplanations(s: SubscriptionState, userWantsDetailed: boolean): boolean {
  return userWantsDetailed && hasPaidPlan(s);
}

export function canUseIncidentProtection(s: SubscriptionState): boolean {
  return hasPaidPlan(s);
}

/** Human-readable trial/subscription status for settings and paywall copy. */
export function subscriptionStatusLabel(s: SubscriptionState): string {
  if (isInPremiumTrial(s)) {
    return `Premium trial (${PREMIUM_TRIAL_DAYS} days)`;
  }
  if (s.plan === "family") return "Family plan";
  if (s.plan === "premium") return "Premium";
  return "Subscription required";
}
