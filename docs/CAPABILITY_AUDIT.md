# Promonize Capability Audit

Last updated: July 2026

This document describes what is **working**, **simulated/fake**, **broken**, and **still needs development** across the Promonize mobile app and backend. Use it as the source of truth for launch readiness and prioritization.

Related: [DEV_PLAN_TO_PHASE4.md](./DEV_PLAN_TO_PHASE4.md)

---

## At a glance

| Area | Verdict |
|------|---------|
| Manual scan + Assistant | **Real** (needs backend + Groq + signed-in user) |
| Supabase auth + cloud history | **Real** (needs Supabase + SQL schemas) |
| Android live protection (on-device) | **Real** (native build + permissions + call screening) |
| Android cloud re-scoring | **Real** (`POST /shield/events/sync` + live `/scan/sms` / `/scan/call`) |
| Billing / subscriptions | **Not live** until RevenueCat Test Store keys + webhook (see [REVENUECAT_SETUP.md](./REVENUECAT_SETUP.md)) |
| Family plan sharing | **Real in code** (needs Supabase + Family entitlement) |
| iOS live protection | **Not possible** — manual/guided flows only |

---

## What actually works

### Core product (both platforms)

| Feature | Implementation | Prerequisites |
|---------|----------------|---------------|
| Text scan | `POST /scan/text` → Groq | Backend running, `GROQ_API_KEY`, Supabase JWT, `EXPO_PUBLIC_API_BASE_URL` |
| Link scan | `POST /scan/link` → Groq | Same |
| Assistant follow-up | `POST /scan/assistant` → Groq | Same + prior scan context |
| General Assistant chat | `POST /scan/chat` → Groq | Same |
| Local scan history | AsyncStorage (`src/lib/analysis.ts`) | Always works offline |
| Psychology / tactic chips | Backend `psychologyTactics.js` + client `scamTactics.ts` + local regex | Scan must succeed |

**Key files:** `src/screens/HomeScreen.tsx`, `AssistantScreen.tsx`, `backend/services/aiService.js`, `backend/controllers/scanControllers.js`, `backend/middleware/requireAuth.js`, `src/lib/apiAuth.ts`

### API authentication (July 2026)

| Route prefix | Auth | Notes |
|--------------|------|-------|
| `/scan/*` | Supabase JWT (`Authorization: Bearer`) | Scans, chat, history, shield ingest |
| `/shield/*` | Same | Events, status, flags, native sync |
| `/api/v1/*` | Same | Reports + v1 scan aliases |
| `/billing/*` | Webhook secret only | RevenueCat server-to-server |
| `/health/db` | None | Infra probe |

Mobile sends the session token via `apiAuthHeaders()`; native shield services receive it through `shieldRolloutController` → `PhoneShieldModule.setRuntimeConfig`.

Set `SUPABASE_URL` + `SUPABASE_ANON_KEY` on the backend (Railway). Use the JWT anon key (`eyJ…`), not the publishable `sb_publishable_` key. Local dev escape hatch: `API_AUTH_DISABLED=true` (never in production).

### Assistant daily quota (July 2026)

| Endpoint | Limit | Notes |
|----------|-------|-------|
| `POST /scan/assistant` | 50 messages / user / UTC day (default) | Configurable via `ASSISTANT_DAILY_QUOTA` |
| `POST /scan/chat` | Same | Returns **429** + `ASSISTANT_DAILY_QUOTA` when exceeded |
| `POST /api/v1/chat` | Same | |

Counts stored in Postgres `assistant_usage_daily` when `DATABASE_URL` is set; in-memory fallback for local dev. Scans (`/scan/text`, `/link`, etc.) are **not** quota-limited — only conversational assistant endpoints.

Deploy SQL: `backend/db/assistant_usage_schema.sql`. Disable for testing: `ASSISTANT_QUOTA_DISABLED=true`.

---

### Supabase (when configured)

| Feature | Implementation | Prerequisites |
|---------|----------------|---------------|
| Email sign-in / sign-up | Supabase Auth | `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY` |
| Auth gate | `AppNavigator.tsx` | Main app only after onboarding + sign-in |
| Cloud scan history | Supabase `scan_history` table | `backend/db/supabase_mobile_schema.sql`, user signed in |
| Family households | Supabase RPCs | `backend/db/households_schema.sql`, `entitlements_schema.sql` |
| Server entitlements | RPC `get_effective_entitlement` | Entitlements row + webhook for purchases |

**Key files:** `src/lib/supabase.ts`, `src/lib/entitlements.ts`, `src/lib/household.ts`

---

### Billing (production path only)

| Feature | Status | Prerequisites |
|---------|--------|---------------|
| RevenueCat IAP | Real when configured | `EXPO_PUBLIC_REVENUECAT_*` keys, native/EAS build (not Expo Go) |
| RevenueCat Test Store | Real for dev (no Play Console) | `test_` API key from RevenueCat dashboard |
| Webhook → Supabase entitlements | Real | `POST /billing/revenuecat/webhook`, `DATABASE_URL`, `REVENUECAT_WEBHOOK_AUTH`, `REVENUECAT_SECRET_API_KEY` |
| Restore purchases | Real | RevenueCat SDK |

**Key files:** `src/context/SubscriptionContext.tsx`, `src/lib/revenuecat.ts`, `backend/controllers/billingControllers.js`

---

### Android Phone Shield (native build — not Expo Go)

On-device protection works **without the JS runtime** when permissions are granted:

| Component | What it does | Permission / setup |
|-----------|--------------|-------------------|
| `ShieldSmsReceiver` | Local model + heuristic SMS scoring; native notification | SMS permissions |
| `ShieldAccessibilityService` | Cross-app URL + sensitive-text detection; overlay | Accessibility |
| `ShieldNotificationListenerService` | Scam-like notification text | Notification listener |
| `ShieldCallScreeningService` | Block list + cached SMS risk (≥35 escalates to block) + heuristics + cloud AI (`/scan/call`, `/scan/number/reputation`); auto-reject ≥70 | Call screening role (Android 10+) |
| `ShieldCallAnalyzer` | Unified call decision pipeline; emits `PhoneShieldCall` + block/warn notifications | Used by call screening service |
| `LocalRiskModel` | On-device logistic scorer (`lrm-1.0.0`) | Remote flag `localModelEnabled` |
| `ShieldForegroundService` | Always-on when enabled | User setting + `alwaysOnEnabled` flag |
| JS path (app open) | `POST /scan/sms`, `POST /scan/call` + block list merge | Backend reachable |

When the app **is open**, SMS and call events also flow through cloud AI via `src/lib/phoneShieldLive.ts` (`POST /scan/sms`, `POST /scan/call`).

**Call auto-block flow (verified July 2026 on emulator):** scam SMS → native risk cached (≥70) + block list → follow-up call **rejected** by `ShieldCallScreeningService` (`INCOMING_REJECTED`). Numbers previously flagged at ≥35 from SMS are escalated to block on call.

**Scam pattern floor:** `backend/services/scamPatternScore.js` boosts obvious IRS/gift-card/payment scams so `/scan/sms` and `/scan/call` block reliably even when Groq under-scores.

**URL precheck:** local heuristics first → `POST /scan/url/precheck` if backend reachable → offline fallback if not.

**Remote flags:** `GET /shield/flags` → `src/lib/remoteFlags.ts` → `shieldRolloutController.ts`

**Env flags (mobile):** `EXPO_PUBLIC_PHONE_SHIELD_ENABLED`, `EXPO_PUBLIC_PHONE_SHIELD_DEVICE_SCAN_ENABLED`, `EXPO_PUBLIC_PHONE_SHIELD_URL_GUARD_ENABLED`

---

## What is fake, simulated, or partial

| Item | Reality |
|------|---------|
| **Billing (default)** | No RevenueCat keys → purchases **blocked**. Dev escape hatch: `EXPO_PUBLIC_ALLOW_SIMULATED_BILLING=true` writes plan to AsyncStorage only — not a real purchase |
| **Settings copy** | Shows “Billing is simulated…” when RC is not configured (`SettingsScreen.tsx`) |
| **Home upgrade modal** | Mentions “simulated checkout” when billing unavailable |
| **Demo live-detection row** | UI still supports legacy `kind: "demo"` rows in feed; onboarding copy fixed — no longer promises a demo event |
| **Incident Protection** | Premium feature: 6 recovery playbooks with checklists + copy-to-clipboard dispute templates (`IncidentProtectionScreen`) |
| **Backend `/scan/history`** | User-scoped when JWT is sent; legacy JSON rows without `user_id` are hidden from authenticated users |
| **Manipulation signal chips** | Local regex heuristics, not Groq |
| **Safety score on Home** | Computed locally from permissions + live protection + scan history — not from an API |
| **iOS Share Extension** | Deep link only (`promonize://review`) — no native Share Extension binary |

---

## What is broken or not working

| Issue | Evidence | Impact |
|-------|----------|--------|
| **`POST /shield/events/sync` missing** | Was broken; **now implemented** — native `ShieldDeepAnalyzer.kt` batch sync | Cloud re-scoring works when backend + `GROQ_API_KEY` are up |
| **No `GROQ_API_KEY`** | `aiService.js` throws | All AI scans and chat return 500 |
| **Backend unreachable** | `postJson` network errors | Scans fail; JS shield sync fails silently |
| **Expo Go on Android** | Native module / notifications limited | No full Phone Shield experience |
| **Auth without Supabase** | `AuthScreen` blocks | Cannot reach main app after onboarding |
| **Webhook without `DATABASE_URL`** | `entitlementStore.js` | Purchases won't persist server-side |
| **iOS SMS / cross-app URL interception** | Documented in `platformCapabilities.ts` | OS does not allow — by design |

### Mobile API calls vs backend routes

| Mobile calls | Backend route | Notes |
|--------------|---------------|-------|
| `/scan/text`, `/link`, `/assistant`, `/chat` | ✅ | Primary AI path |
| `/scan/sms`, `/call`, `/url/precheck` | ✅ | Shield + URL guard |
| **`/scan/history`** (+ DELETE) | ✅ | User-scoped when JWT present (JSON store + Supabase) |
| `/shield/events`, `/status`, `/flags` | ✅ | JS shield sync + tuning |
| **`/shield/events/sync`** | ✅ | Native batch cloud escalation |
| `/api/v1/*` | ✅ exists | Mobile never calls |
| `/scan/number/reputation` | ✅ exists | Native call screening (`ShieldCallApiClient`) |
| `/billing/revenuecat/webhook` | ✅ | Server-side (RevenueCat only) |

Duplicate shield routes also exist under `/scan/events` and `/scan/status` — mobile uses `/shield/*`.

---

## What still needs to be built

### P0 — Before launch

1. ~~**Implement `POST /shield/events/sync`**~~ — **Done** (`backend/services/shieldDeepSync.js`)
2. **RevenueCat Test Store** — code ready; needs dashboard + env keys + webhook URL ([REVENUECAT_SETUP.md](./REVENUECAT_SETUP.md)). Play Console + production keys when LLC is ready.
3. ~~**Deploy Supabase SQL**~~ — **Done** (verified July 2026 via `backend/scripts/check-supabase-schemas.mjs`: `scan_history`, `entitlements`, `households`, household RPCs, RLS)
4. **Host backend publicly** — not localhost (scans, webhooks, shield sync from physical devices)
5. ~~**Privacy Policy + Terms + Security**~~ — **Done** (in-app screens + `promonize-site/privacy.html`, `terms.html`, `security.html`)
### P1 — Product completeness

6. ~~**Remove or fix “demo event” copy**~~ — **Done** (onboarding confirmation describes live feed alerts, not demo events)
7. ~~**Incident Protection** — real recovery checklists / dispute flows~~ — **Done** (`incidentRecovery.ts`, `IncidentProtectionScreen`, Settings + Assistant links)
8. ~~**Incoming call auto-block**~~ — **Done** (`ShieldCallAnalyzer`, cached SMS risk escalation, block list; verified on emulator)
9. ~~**Live call AI analysis**~~ — **Done** (native `ShieldCallApiClient` + JS `phoneShieldLive.ts` → `/scan/call`; scam pattern floor in backend)
10. ~~**User-scoped backend history**~~ — **Done** (mobile skips global `/scan/history` when Supabase is configured; merge is Supabase + local only)
11. ~~**Pass Supabase JWT to native**~~ — **Done** (`shieldRolloutController.ts` → `PhoneShieldModule.setRuntimeConfig` authToken)
12. ~~**Number reputation**~~ — **Done** (native `ShieldCallApiClient.fetchReputationScore` → `/scan/number/reputation`)

### P2 — Roadmap (Phase 3–4)

13. **iOS alert strategy** — notification extension / Live Activities / reporting flow
14. **Native iOS Share Extension**
15. **Behavior events upload** — local only today (`src/lib/behaviorEvents.ts`)
16. **Email scanning channel** — not started
17. **Predictive / personalized AI** — foundation only; no model yet

### Infra / legal (parallel)

- LLC → Google Play Console → production RevenueCat keys
- Play data safety form (SMS, call log, accessibility justification)
- EAS secrets for production env vars
- App store assets (PNG icons — `app.json` currently references SVG)

---

## Platform split

### Android (native build)

Full live protection is possible with permissions: SMS, accessibility, notification listener, call screening, always-on foreground service.

Requires: `npx expo run:android` (or EAS build), not Expo Go.

### iOS

| Capability | Status |
|------------|--------|
| Cross-app URL interception | **Unsupported** |
| System overlay warnings | **Unsupported** |
| SMS / call shield | **Unsupported** |
| Always-on background shield | **Unsupported** |
| Manual scan + Assistant | **Full** (same backend) |
| Share-to-Promonize | **Partial** — deep link only |
| Clipboard quick-check | **Partial** — user-initiated |
| Guided protection UI | Home “iOS Guided Protection” card |

Documented in: `src/lib/platformCapabilities.ts`, `src/lib/iosLinkGuard.ts`

---

## Environment variable checklist

### Mobile (`.env` at repo root)

```env
EXPO_PUBLIC_API_BASE_URL=http://10.0.2.2:3001   # emulator; use LAN IP on physical device
EXPO_PUBLIC_SUPABASE_URL=
EXPO_PUBLIC_SUPABASE_ANON_KEY=
EXPO_PUBLIC_SUPABASE_REDIRECT_URL=promonize://auth/callback
EXPO_PUBLIC_PHONE_SHIELD_ENABLED=true
EXPO_PUBLIC_PHONE_SHIELD_DEVICE_SCAN_ENABLED=true
EXPO_PUBLIC_PHONE_SHIELD_URL_GUARD_ENABLED=true
EXPO_PUBLIC_WEBSITE_PLANS_URL=
EXPO_PUBLIC_REVENUECAT_IOS_KEY=
EXPO_PUBLIC_REVENUECAT_ANDROID_KEY=            # use test_ key until Play Console ready

# Dev only — local plan simulation without RevenueCat:
# EXPO_PUBLIC_ALLOW_SIMULATED_BILLING=true
```

### Backend (`backend/.env`)

```env
PORT=3001
GROQ_API_KEY=
DATABASE_URL=                    # Postgres: entitlements webhook, optional shield_events
SUPABASE_URL=                    # Same project as mobile
SUPABASE_ANON_KEY=               # JWT anon key (eyJ…), required for /scan /shield /api/v1 auth
# API_AUTH_DISABLED=true         # local dev only — skips JWT check
ASSISTANT_DAILY_QUOTA=50         # assistant/chat messages per user per UTC day
# ASSISTANT_QUOTA_DISABLED=true  # local dev only — skips daily quota
REVENUECAT_WEBHOOK_AUTH=
REVENUECAT_SECRET_API_KEY=

# Optional shield tuning (GET /shield/flags):
SHIELD_THRESHOLD_OFFSET=
SHIELD_FORCE_HEURISTIC_FALLBACK=
SHIELD_LOCAL_MODEL_ROLLOUT_PCT=
SHIELD_LOCAL_MODEL_ENABLED=
SHIELD_CLOUD_ESCALATION_ENABLED=
```

---

## Phase alignment

From `docs/DEV_PLAN_TO_PHASE4.md`:

| Phase | Description | Audit status |
|-------|-------------|--------------|
| **1** | Manual scan + UX | ✅ Shipped |
| **2** | Clipboard assist, tactics, quality loop | ⚠️ Partial — clipboard suggest shipped; no auto-background clipboard |
| **3** | Real-time alerts + channels | ⚠️ Android v1 shipped (SMS + call block + URL guard); iOS not started; email not started |
| **4** | Predictive / behavioral AI | 🔲 Foundation only (`behaviorEvents.ts` local) |

---

## Per-feature summary table

| Feature | Real API? | Fallback / local | Platform | Key env vars |
|---------|-----------|------------------|----------|--------------|
| Text/link scan | Groq via backend | Fails if no backend or 401 without sign-in | Both | `GROQ_API_KEY`, Supabase JWT, `EXPO_PUBLIC_API_BASE_URL` |
| Assistant Q&A | Groq | Error message | Both | Same |
| Scan history | Supabase + optional backend JSON | AsyncStorage | Both | Supabase vars |
| Billing | RevenueCat + webhook → Postgres | AsyncStorage (dev only) | Both | `EXPO_PUBLIC_REVENUECAT_*` |
| Family seats | Supabase RPCs | — | Both | Supabase + Family entitlement |
| SMS live shield | `/scan/sms` when JS alive | Native LocalRiskModel + heuristics | Android | Permissions + native build |
| Live call AI + auto-block | `/scan/call` + `/scan/number/reputation` | Cached SMS risk + heuristics + block list | Android 10+ | Call screening role |
| Cross-app URL guard | Native | Heuristics | Android | Accessibility |
| Notification guard | Native | Heuristics | Android | Notification access |
| URL precheck | `/scan/url/precheck` | JS heuristics | Both | Backend optional |
| Shield cloud sync (native) | **`/shield/events/sync`** | On-device queue when backend down | Android | `GROQ_API_KEY` |
| Shield flags | `/shield/flags` | AsyncStorage defaults | Android | Backend optional |
| Clipboard suggest | Local + scan API | — | Both | Settings opt-in |
| Share-to-check | Deep link | — | iOS primary | `promonize://review` |

---

## Bottom line

The **core loop works**: sign in → scan suspicious content → get AI verdict → Assistant follow-up.

**Android live protection is real on-device** — SMS shield, **call auto-block**, URL/notification guards, and native cloud sync via `POST /shield/events/sync` (requires backend + `GROQ_API_KEY`).

**Billing and Play Store** — IAP code is wired; **RevenueCat Test Store + webhook** are the next step ([REVENUECAT_SETUP.md](./REVENUECAT_SETUP.md)). Production Play billing waits on LLC.

**iOS** remains manual/guided until Share Extension and alert strategy are built.

**Recommended next steps (no Play Console required):**

1. ~~Implement `/shield/events/sync`~~ — **Done**
2. ~~Verify Supabase schemas~~ — **Done** (`npm run check:supabase-schemas` in `backend/`)
3. ~~Privacy / Terms / Security pages~~ — **Done**
4. ~~Call auto-block + live call AI~~ — **Done** (July 2026 emulator verified)
5. ~~**User-scoped backend history** (P1 #10)~~ — **Done** (Supabase + local merge; global JSON skipped)
6. **RevenueCat Test Store** — follow [REVENUECAT_SETUP.md](./REVENUECAT_SETUP.md); verify with `npm run check:revenuecat`
7. **Deploy backend** to a public URL (required for RC webhooks on real devices without ngrok)
