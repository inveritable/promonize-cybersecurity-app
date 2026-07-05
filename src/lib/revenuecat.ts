import { Platform } from "react-native";
import Purchases, {
  LOG_LEVEL,
  PACKAGE_TYPE,
  type CustomerInfo,
  type PurchasesEntitlementInfo,
  type PurchasesOffering,
  type PurchasesPackage,
} from "react-native-purchases";
import RevenueCatUI, { PAYWALL_RESULT } from "react-native-purchases-ui";
import type { BillingInterval } from "./pricing";
import type { EntitlementStatus, PlanId, ServerEntitlement } from "./subscription";

/**
 * Entitlement identifiers as configured in the RevenueCat dashboard. Keep these
 * in sync with the "Entitlements" tab. Products are attached to these.
 */
export const REVENUECAT_ENTITLEMENTS = {
  premium: "premium",
  family: "family",
} as const;

const IOS_KEY = process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY?.trim() || "";
const ANDROID_KEY = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY?.trim() || "";

function activeApiKey(): string {
  return Platform.OS === "ios" ? IOS_KEY : ANDROID_KEY;
}

/** RevenueCat crashes release builds initialized with Test Store (`test_`) keys. */
function billingKeyUsable(key: string): boolean {
  if (!key) return false;
  if (!__DEV__ && key.startsWith("test_")) return false;
  return true;
}

/** True when real store billing can run on this build (key present + allowed). */
export const isRevenueCatConfigured = billingKeyUsable(activeApiKey());

let configured = false;

/** Idempotently configure the RevenueCat SDK. Returns false when no key is set. */
export function configureRevenueCat(): boolean {
  if (configured) return true;
  const apiKey = activeApiKey();
  if (!billingKeyUsable(apiKey)) return false;
  Purchases.setLogLevel(LOG_LEVEL.WARN);
  Purchases.configure({ apiKey });
  configured = true;
  return true;
}

/** Attribute purchases to the signed-in Supabase user (used as RevenueCat appUserID). */
export async function identifyRevenueCatUser(userId: string): Promise<void> {
  if (!configureRevenueCat()) return;
  try {
    await Purchases.logIn(userId);
  } catch {
    // Best-effort; entitlement reads still work against the anonymous id.
  }
}

/** Revert RevenueCat to an anonymous id on sign-out. */
export async function logOutRevenueCat(): Promise<void> {
  if (!configured) return;
  try {
    if (await Purchases.isAnonymous()) return;
    await Purchases.logOut();
  } catch {
    // Already anonymous — nothing to do.
  }
}

function isEntitlementInfoActive(info: PurchasesEntitlementInfo | undefined): info is PurchasesEntitlementInfo {
  return Boolean(info && info.isActive);
}

/** Map RevenueCat's CustomerInfo into our provider-agnostic entitlement shape. */
export function mapCustomerInfo(info: CustomerInfo): ServerEntitlement {
  const active = info.entitlements.active;
  const family = active[REVENUECAT_ENTITLEMENTS.family];
  const premium = active[REVENUECAT_ENTITLEMENTS.premium];

  const plan: PlanId = isEntitlementInfoActive(family)
    ? "family"
    : isEntitlementInfoActive(premium)
      ? "premium"
      : "free";
  const primary = plan === "family" ? family : plan === "premium" ? premium : undefined;

  let status: EntitlementStatus = "expired";
  let currentPeriodEndsAt: string | null = null;
  let premiumTrialEndsAt: string | null = null;

  if (primary) {
    currentPeriodEndsAt = primary.expirationDate ?? null;
    if (primary.periodType === "TRIAL" || primary.periodType === "INTRO") {
      status = "trialing";
      premiumTrialEndsAt = primary.expirationDate ?? null;
    } else if (primary.billingIssueDetectedAt) {
      status = "past_due";
    } else {
      status = "active";
    }
  }

  return {
    plan,
    // incidentProtection is a local user toggle gated by paid status, not a SKU.
    incidentProtection: false,
    premiumTrialEndsAt,
    status,
    currentPeriodEndsAt,
  };
}

/** Current entitlement from RevenueCat's cached CustomerInfo. */
export async function getRevenueCatEntitlement(): Promise<ServerEntitlement | null> {
  if (!configureRevenueCat()) return null;
  try {
    const info = await Purchases.getCustomerInfo();
    return mapCustomerInfo(info);
  } catch {
    return null;
  }
}

/** The current offering (set of purchasable packages) from the dashboard. */
export async function getCurrentOffering(): Promise<PurchasesOffering | null> {
  if (!configureRevenueCat()) return null;
  try {
    const offerings = await Purchases.getOfferings();
    return offerings.current ?? null;
  } catch {
    return null;
  }
}

function packageMatches(pkg: PurchasesPackage, needle: string): boolean {
  const haystack = `${pkg.identifier} ${pkg.product.identifier}`.toLowerCase();
  return haystack.includes(needle);
}

/**
 * Resolve the package for a plan + billing interval. Matches the plan by id
 * convention (e.g. product "..._premium_..."), then prefers the annual/monthly
 * package by RevenueCat package type, falling back to id keywords.
 */
export function findPackageForPlan(
  offering: PurchasesOffering | null,
  plan: PlanId,
  interval: BillingInterval = "monthly",
): PurchasesPackage | null {
  if (!offering || plan === "free") return null;
  const candidates = offering.availablePackages.filter((pkg) => packageMatches(pkg, plan));
  if (candidates.length === 0) return null;
  const wantAnnual = interval === "yearly";
  return (
    candidates.find((pkg) =>
      wantAnnual ? pkg.packageType === PACKAGE_TYPE.ANNUAL : pkg.packageType === PACKAGE_TYPE.MONTHLY,
    ) ??
    candidates.find((pkg) => packageMatches(pkg, wantAnnual ? "year" : "month")) ??
    candidates[0]
  );
}

/** Run a store purchase and return the resulting entitlement. Throws on real failures. */
export async function purchaseRevenueCatPackage(pkg: PurchasesPackage): Promise<ServerEntitlement> {
  if (!configureRevenueCat()) throw new Error("Billing is not configured on this build.");
  const { customerInfo } = await Purchases.purchasePackage(pkg);
  return mapCustomerInfo(customerInfo);
}

/** Restore prior purchases (required by App Store) and return the entitlement. */
export async function restoreRevenueCatPurchases(): Promise<ServerEntitlement | null> {
  if (!configureRevenueCat()) return null;
  const info = await Purchases.restorePurchases();
  return mapCustomerInfo(info);
}

/** Subscribe to live entitlement changes (renewals, expirations, other devices). */
export function addRevenueCatListener(onChange: (entitlement: ServerEntitlement) => void): () => void {
  if (!configureRevenueCat()) return () => undefined;
  const listener = (info: CustomerInfo) => onChange(mapCustomerInfo(info));
  Purchases.addCustomerInfoUpdateListener(listener);
  return () => Purchases.removeCustomerInfoUpdateListener(listener);
}

/** True when a user cancelled the native purchase sheet (not a real error). */
export function isUserCancelledPurchase(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && (error as { userCancelled?: boolean }).userCancelled);
}

export type PaywallOutcome = "purchased" | "restored" | "cancelled" | "not_presented" | "error";

/**
 * Present the RevenueCat-hosted paywall (designed remotely in the dashboard).
 * Resolves with the outcome; the caller reads the resulting entitlement separately.
 */
export async function presentRevenueCatPaywall(offering?: PurchasesOffering | null): Promise<PaywallOutcome> {
  if (!configureRevenueCat()) return "not_presented";
  const result = await RevenueCatUI.presentPaywall(offering ? { offering } : {});
  switch (result) {
    case PAYWALL_RESULT.PURCHASED:
      return "purchased";
    case PAYWALL_RESULT.RESTORED:
      return "restored";
    case PAYWALL_RESULT.CANCELLED:
      return "cancelled";
    case PAYWALL_RESULT.NOT_PRESENTED:
      return "not_presented";
    default:
      return "error";
  }
}
