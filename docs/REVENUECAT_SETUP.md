# RevenueCat setup (Test Store — no Play Console yet)

Use this checklist to enable **real IAP testing** before LLC / Google Play Console are ready. Code is already wired; you only need dashboard + env configuration.

Related: [CAPABILITY_AUDIT.md](./CAPABILITY_AUDIT.md) P0 #2.

---

## What the app expects

| Item | Value in code |
|------|----------------|
| Entitlement id | `premium` (optional later: `family`) |
| Default offering | RevenueCat **Current** offering |
| Monthly product id (suggested) | `promonize_premium_monthly` — must contain `premium` in the identifier |
| Trial | Configure **7-day free trial** on the Test Store product |
| Price | **$9.99/month** (matches `mobile/src/lib/pricing.ts`) |
| App user id | Supabase `user.id` via `Purchases.logIn()` |

**Key files:** `mobile/src/lib/revenuecat.ts`, `mobile/src/context/SubscriptionContext.tsx`, `backend/controllers/billingControllers.js`

---

## 1. RevenueCat dashboard

1. Create project at [app.revenuecat.com](https://app.revenuecat.com) → **Promonize**.
2. **Entitlements** → add entitlement identifier: `premium`.
3. **Products** → **Test Store** (not Google Play yet):
   - Product id: `promonize_premium_monthly`
   - Type: subscription, $9.99/month
   - **Intro offer:** 7-day free trial
   - Attach product to entitlement `premium`.
4. **Offerings** → create offering (e.g. `default`) → add **Monthly** package → product `promonize_premium_monthly` → set as **Current**.
5. (Optional) **Paywalls** → design hosted paywall if using `presentPaywall()` from Settings.

---

## 2. API keys

| Key | Where | Env var |
|-----|--------|---------|
| Android public (Test Store) | Project → API keys → `test_…` | `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY` in `mobile/.env` |
| iOS public (Test Store) | Same | `EXPO_PUBLIC_REVENUECAT_IOS_KEY` |
| Secret REST | Project → API keys → Secret | `REVENUECAT_SECRET_API_KEY` in `backend/.env` |

Rebuild the **native dev client** after adding mobile keys (`npx expo run:android`).

Verify config:

```powershell
cd backend
node scripts/check-revenuecat-config.mjs
```

---

## 3. Webhook → Supabase entitlements

RevenueCat must POST to your backend so entitlements persist server-side.

| Setting | Value |
|---------|--------|
| URL | `https://<your-backend>/billing/revenuecat/webhook` |
| Authorization header | Same string as `REVENUECAT_WEBHOOK_AUTH` in `backend/.env` |

**Local dev:** use [ngrok](https://ngrok.com) or similar so RevenueCat can reach your machine:

```powershell
ngrok http 3001
# Webhook URL: https://xxxx.ngrok-free.app/billing/revenuecat/webhook
```

**Production:** deploy backend (P0 #4) and use the public URL.

Requires `DATABASE_URL` in `backend/.env` (already set for Supabase).

---

## 4. Test flow

1. Sign in as a test user (not the manually-granted premium account, or revoke grant first).
2. Hit subscription gate → **Start free trial** (PaywallModal).
3. Complete Test Store purchase in the dev build.
4. Confirm:
   - App unlocks (`hasAccess` true)
   - Supabase `entitlements` row updated (`provider = revenuecat`)
   - RevenueCat dashboard shows active subscriber

**Dev without keys:** set `EXPO_PUBLIC_ALLOW_SIMULATED_BILLING=true` in `mobile/.env` (AsyncStorage only — not production).

**Manual grant (QA):** `node backend/scripts/grant-premium.mjs user@example.com`

---

## 5. When LLC + Play Console are ready

1. Create Google Play subscription matching $9.99/month + 7-day trial.
2. Link Play app in RevenueCat → migrate products from Test Store to Play products.
3. Swap `test_` SDK keys for production public keys.
4. Submit app for review with data-safety form (SMS, accessibility, etc.).

---

## Troubleshooting

| Symptom | Fix |
|---------|-----|
| Paywall button disabled | No RC key in `.env` or not a native build |
| “No packages found” | Offering not **Current** or product id missing `premium` |
| Purchase works but gate stays | Webhook not reaching backend; check ngrok + `REVENUECAT_WEBHOOK_AUTH` |
| Entitlement not in Supabase | `DATABASE_URL` missing or webhook 401 |
