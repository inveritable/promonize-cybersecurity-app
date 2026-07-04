/**
 * Single source of truth for displayed subscription prices. These must match the
 * product prices configured in App Store Connect / Google Play (RevenueCat only
 * mirrors the store prices — it can't set them), so update both together.
 */
export type BillingInterval = "monthly" | "yearly";
export type PaidPlanId = "premium" | "family";

type PlanPricing = {
  monthly: number;
  yearly: number;
};

export const PLAN_PRICING: Record<PaidPlanId, PlanPricing> = {
  premium: { monthly: 9.99, yearly: 69.99 },
  family: { monthly: 19.99, yearly: 149.99 },
};

/** Primary premium monthly price shown in paywall copy. */
export const PREMIUM_MONTHLY_PRICE = PLAN_PRICING.premium.monthly;

export function formatPrice(amount: number): string {
  return `$${amount.toFixed(2)}`;
}

/** Price for a plan on a given interval. */
export function planPrice(plan: PaidPlanId, interval: BillingInterval): number {
  return PLAN_PRICING[plan][interval];
}

/** What the yearly plan works out to per month (for "≈ $5.83/mo" copy). */
export function yearlyPerMonth(plan: PaidPlanId): number {
  return PLAN_PRICING[plan].yearly / 12;
}

/** Percent saved by paying yearly vs 12× monthly, rounded to a whole number. */
export function yearlySavingsPercent(plan: PaidPlanId): number {
  const { monthly, yearly } = PLAN_PRICING[plan];
  const fullYear = monthly * 12;
  if (fullYear <= 0) return 0;
  return Math.round(((fullYear - yearly) / fullYear) * 100);
}

/** Largest yearly saving across plans — used for the "Save up to X%" toggle label. */
export function maxYearlySavingsPercent(): number {
  return Math.max(yearlySavingsPercent("premium"), yearlySavingsPercent("family"));
}
