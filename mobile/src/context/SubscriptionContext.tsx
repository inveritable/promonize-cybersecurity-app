import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { PurchasesOffering } from "react-native-purchases";
import { useAuth } from "./AuthContext";
import { loadEntitlementFromSupabase } from "../lib/entitlements";
import type { BillingInterval, PaidPlanId } from "../lib/pricing";
import {
  addRevenueCatListener,
  configureRevenueCat,
  findPackageForPlan,
  getCurrentOffering,
  getRevenueCatEntitlement,
  identifyRevenueCatUser,
  isRevenueCatConfigured,
  isUserCancelledPurchase,
  logOutRevenueCat,
  presentRevenueCatPaywall,
  purchaseRevenueCatPackage,
  restoreRevenueCatPurchases,
} from "../lib/revenuecat";
import {
  canCustomizeSensitivity as canCustomizeSensitivityFn,
  canUseFamilyMode as canUseFamilyModeFn,
  canUseIncidentProtection as canUseIncidentProtectionFn,
  defaultSubscription,
  hasAppAccess as hasAppAccessFn,
  hasPaidPlan as hasPaidPlanFn,
  isEntitlementActive,
  isInPremiumTrial as isInPremiumTrialFn,
  loadSubscription,
  mergeServerEntitlement,
  saveSubscription,
  type PlanId,
  type ServerEntitlement,
  type SubscriptionState,
} from "../lib/subscription";

type EntitlementSource = "revenuecat" | "server" | "local";

type SubscriptionContextValue = {
  loading: boolean;
  subscription: SubscriptionState;
  /** Where the current entitlement came from. */
  source: EntitlementSource;
  /** True when real store billing (RevenueCat) is available on this build. */
  billingAvailable: boolean;
  /** Current RevenueCat offering, when billing is available. */
  offering: PurchasesOffering | null;
  refresh: () => Promise<void>;
  paid: boolean;
  /** True when the user has an active subscription or trial and may use the app. */
  hasAccess: boolean;
  isTrialing: boolean;
  canCustomizeSensitivity: boolean;
  canUseFamilyMode: boolean;
  canUseIncidentProtection: boolean;
  /**
   * Present the RevenueCat-hosted paywall (dashboard-designed). Resolves with the
   * resulting entitlement when a purchase/restore happened, else null.
   */
  presentPaywall: () => Promise<ServerEntitlement | null>;
  /** Purchase premium on a billing interval; resolves true when granted, false if cancelled. */
  purchasePlan: (plan: PaidPlanId, interval?: BillingInterval) => Promise<boolean>;
  /** Restore prior store purchases (App Store requirement). */
  restore: () => Promise<void>;
  /** Local user toggle (gated by paid plan). */
  setIncidentProtection: (on: boolean) => Promise<void>;
  /** Dev-only: locally set the plan when real billing isn't configured. */
  simulateSetPlan: (plan: PaidPlanId) => Promise<void>;
};

const SubscriptionContext = createContext<SubscriptionContextValue | undefined>(undefined);

/** Dev-only escape hatch when RevenueCat keys are absent. Set EXPO_PUBLIC_ALLOW_SIMULATED_BILLING=true. */
const ALLOW_SIMULATED_BILLING = __DEV__ && process.env.EXPO_PUBLIC_ALLOW_SIMULATED_BILLING === "true";

export function SubscriptionProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [subscription, setSubscription] = useState<SubscriptionState>(defaultSubscription);
  const [loading, setLoading] = useState(true);
  const [source, setSource] = useState<EntitlementSource>("local");
  const [offering, setOffering] = useState<PurchasesOffering | null>(null);
  const subscriptionRef = useRef(subscription);
  subscriptionRef.current = subscription;

  const applyServerEntitlement = useCallback((server: ServerEntitlement, src: EntitlementSource) => {
    const merged = mergeServerEntitlement(subscriptionRef.current, server);
    subscriptionRef.current = merged;
    setSubscription(merged);
    setSource(src);
    void saveSubscription(merged);
  }, []);

  const refresh = useCallback(async () => {
    const local = await loadSubscription();
    subscriptionRef.current = local;

    // RevenueCat is authoritative only when it grants an active PAID plan (the
    // purchaser). For everyone else — including Family members who didn't buy —
    // fall through to the household-aware server entitlement.
    if (isRevenueCatConfigured) {
      configureRevenueCat();
      if (userId) {
        await identifyRevenueCatUser(userId);
      } else {
        await logOutRevenueCat();
      }
      const rc = await getRevenueCatEntitlement();
      if (rc && rc.plan !== "free" && isEntitlementActive(rc)) {
        applyServerEntitlement(rc, "revenuecat");
        setLoading(false);
        return;
      }
    }

    if (userId) {
      const server = await loadEntitlementFromSupabase();
      if (server) {
        applyServerEntitlement(server, "server");
        setLoading(false);
        return;
      }
    }

    setSubscription(local);
    setSource("local");
    setLoading(false);
  }, [applyServerEntitlement, userId]);

  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  useEffect(() => {
    setLoading(true);
    void refresh();
  }, [refresh]);

  // Live entitlement updates (renewals, expirations, purchases on other devices).
  // Apply directly when RevenueCat grants a paid plan; otherwise re-resolve via
  // the server so a member isn't downgraded by their own empty CustomerInfo.
  useEffect(() => {
    if (!isRevenueCatConfigured) return;
    const remove = addRevenueCatListener((server) => {
      if (server.plan !== "free" && isEntitlementActive(server)) {
        applyServerEntitlement(server, "revenuecat");
      } else {
        void refreshRef.current();
      }
    });
    return remove;
  }, [applyServerEntitlement]);

  // Load the purchasable offering once billing is available.
  useEffect(() => {
    if (!isRevenueCatConfigured) return;
    void getCurrentOffering().then(setOffering);
  }, [userId]);

  const persistLocal = useCallback(async (next: SubscriptionState) => {
    subscriptionRef.current = next;
    setSubscription(next);
    await saveSubscription(next);
  }, []);

  const simulateSetPlan = useCallback(
    async (plan: PaidPlanId) => {
      if (!ALLOW_SIMULATED_BILLING) {
        throw new Error(
          "Simulated billing is disabled. Configure RevenueCat or set EXPO_PUBLIC_ALLOW_SIMULATED_BILLING=true in dev.",
        );
      }
      const current = subscriptionRef.current;
      await persistLocal({
        ...current,
        plan,
        entitlementStatus: "trialing",
        premiumTrialEndsAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      });
    },
    [persistLocal],
  );

  const presentPaywall = useCallback(async (): Promise<ServerEntitlement | null> => {
    if (!isRevenueCatConfigured) return null;
    const current = offering ?? (await getCurrentOffering());
    const outcome = await presentRevenueCatPaywall(current);
    if (outcome === "purchased" || outcome === "restored") {
      const server = await getRevenueCatEntitlement();
      if (server) applyServerEntitlement(server, "revenuecat");
      return server;
    }
    if (outcome === "error") {
      throw new Error("The paywall couldn't be completed. Please try again.");
    }
    return null;
  }, [applyServerEntitlement, offering]);

  const purchasePlan = useCallback(
    async (plan: PaidPlanId, interval: BillingInterval = "monthly"): Promise<boolean> => {
      if (!isRevenueCatConfigured) {
        if (ALLOW_SIMULATED_BILLING) {
          await persistLocal({
            ...subscriptionRef.current,
            plan,
            entitlementStatus: "trialing",
            premiumTrialEndsAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          });
          return true;
        }
        throw new Error(
          "In-app purchases aren't available on this build. Use a native release build with RevenueCat keys configured.",
        );
      }
      const current = offering ?? (await getCurrentOffering());
      const pkg = findPackageForPlan(current, plan, interval);
      if (!pkg) throw new Error("This plan isn't available right now. Please try again later.");
      try {
        const server = await purchaseRevenueCatPackage(pkg);
        applyServerEntitlement(server, "revenuecat");
        return true;
      } catch (error) {
        if (isUserCancelledPurchase(error)) return false;
        throw error;
      }
    },
    [applyServerEntitlement, offering, persistLocal],
  );

  const restore = useCallback(async () => {
    if (!isRevenueCatConfigured) return;
    const server = await restoreRevenueCatPurchases();
    if (server) applyServerEntitlement(server, "revenuecat");
  }, [applyServerEntitlement]);

  const setIncidentProtection = useCallback(
    async (on: boolean) => {
      await persistLocal({ ...subscriptionRef.current, incidentProtection: on });
    },
    [persistLocal],
  );

  const value = useMemo<SubscriptionContextValue>(
    () => ({
      loading,
      subscription,
      source,
      billingAvailable: isRevenueCatConfigured,
      offering,
      refresh,
      paid: hasPaidPlanFn(subscription),
      hasAccess: hasAppAccessFn(subscription),
      isTrialing: isInPremiumTrialFn(subscription),
      canCustomizeSensitivity: canCustomizeSensitivityFn(subscription),
      canUseFamilyMode: canUseFamilyModeFn(subscription),
      canUseIncidentProtection: canUseIncidentProtectionFn(subscription),
      presentPaywall,
      purchasePlan,
      restore,
      setIncidentProtection,
      simulateSetPlan,
    }),
    [loading, subscription, source, offering, refresh, presentPaywall, purchasePlan, restore, setIncidentProtection, simulateSetPlan],
  );

  return <SubscriptionContext.Provider value={value}>{children}</SubscriptionContext.Provider>;
}

export function useSubscription() {
  const context = useContext(SubscriptionContext);
  if (!context) {
    throw new Error("useSubscription must be used within SubscriptionProvider.");
  }
  return context;
}
