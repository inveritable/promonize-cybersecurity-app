import { isUuid, upsertEntitlement } from "../services/entitlementStore.js";
import { fetchSubscriber, mapEventToEntitlement, mapSubscriberToEntitlement } from "../services/revenuecat.js";

/**
 * RevenueCat webhook handler. Configure in RevenueCat dashboard → Integrations →
 * Webhooks with URL `<backend>/billing/revenuecat/webhook` and an Authorization
 * header value matching REVENUECAT_WEBHOOK_AUTH.
 *
 * We treat the signed-in Supabase user id as RevenueCat's app_user_id (set via
 * Purchases.logIn on the client), so events map straight onto our entitlements.
 */
export async function revenueCatWebhook(req, res) {
  const expectedAuth = process.env.REVENUECAT_WEBHOOK_AUTH;
  if (expectedAuth && req.get("authorization") !== expectedAuth) {
    return res.status(401).json({ ok: false, error: "unauthorized" });
  }

  const event = req.body?.event;
  if (!event) {
    return res.status(400).json({ ok: false, error: "missing event" });
  }

  const appUserId = event.app_user_id || event.original_app_user_id;
  if (!isUuid(appUserId)) {
    // Anonymous id (e.g. a purchase made before login). Ack so RevenueCat stops retrying;
    // the entitlement will sync once the purchase is aliased to a logged-in user.
    return res.status(200).json({ ok: true, skipped: "non-user app_user_id" });
  }

  try {
    let entitlement;
    try {
      const subscriber = await fetchSubscriber(appUserId);
      entitlement = subscriber ? mapSubscriberToEntitlement(subscriber) : mapEventToEntitlement(event);
    } catch (apiError) {
      console.error("RevenueCat subscriber fetch failed; deriving from event payload:", apiError);
      entitlement = mapEventToEntitlement(event);
    }

    await upsertEntitlement({
      userId: appUserId,
      ...entitlement,
      provider: "revenuecat",
      providerCustomerId: event.original_app_user_id ?? appUserId,
    });

    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error("RevenueCat webhook handling failed:", error);
    // 500 prompts RevenueCat to retry, which is the desired behavior on transient DB errors.
    return res.status(500).json({ ok: false });
  }
}
