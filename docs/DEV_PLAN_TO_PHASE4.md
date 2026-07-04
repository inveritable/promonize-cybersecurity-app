# Dev plan: Phase 2 → 3 → 4 (Promonize)

This doc turns the product phases into **sequenced engineering work**. Each phase depends on the previous unless noted.

---

## Where we are today

| Phase | Status |
|--------|--------|
| **1** — Manual scan + UX | Shipped |
| **2** — Clipboard/messages assist + richer explanations | Partial (paste button; no auto-clipboard; psychology layer not explicit) |
| **3** — Real-time alerts + channel coverage | Android native SMS path exists; iOS parity + email + reliable alerting not done |
| **4** — Predictive + behavioral AI | Not started — needs **data + privacy + model loop** |

---

## Phase 2 (complete before betting on Phase 4)

**Goal:** More signal **without** full push infrastructure — user still opts in, but friction drops.

1. **Clipboard assist (not creepy)**  
   - Optional: on app focus, if clipboard changed and looks like URL/long text, suggest “Analyze this?” (one tap). Respect OS clipboard TTL and user setting (off by default).  
   - iOS limits: no true background clipboard watch; use `AppState` + policy.

2. **Psychology layer in outputs**  
   - Extend API contract: `tactics[]` (e.g. urgency, authority, scarcity) with short user-facing blurbs.  
   - UI: small chips or “Why this feels real” section — confidence-based, not fear-only.

3. **Quality loop**  
   - Golden set of messages/links + regression checks on verdict stability.

**Exit criteria:** Measurable ↑ in scans per active user and ↓ time-to-first-scan after install.

---

## Phase 3 (real-time + channels)

**Goal:** Protect **in the moment** — alerts when the user is not inside the app.

1. **Android**  
   - Harden `PhoneShieldSms` path: reliability, battery, error handling, user-visible alert when high risk.  
   - Call screening / block story aligned with Play policies.

2. **iOS**  
   - No SMS inbox APIs — plan **Notification Service Extension**, **Live Activities**, or **SMS forwarding / reporting** flows that are Apple-legal. Pick one strategy and ship a thin v1.

3. **Email**  
   - Phase 3b: forward-to-inbox or OAuth read (high trust bar) — treat as separate epic with security review.

4. **Alert UX**  
   - Deep link into Assistant with context; rate limits; “false positive” feedback capture (feeds Phase 4).

**Exit criteria:** DAU who enabled shield show non-zero **alert-driven opens** per week.

---

## Phase 4 (predictive + behavioral AI)

**Goal:** Model **patterns of risk for this user**, not only single-shot scans.

### Prerequisites (must build first)

1. **Event ledger (privacy-preserving)**  
   - Append-only local events: scan outcomes, surfaces, coarse time features (hour/dow), optional tactic tags — **no raw message body** in the event stream if avoidable; use hashes/buckets where needed.  
   - Started in-repo: `src/lib/behaviorEvents.ts` (local AsyncStorage; future: batch upload with consent).

2. **Consent + settings**  
   - Explicit toggle: “Help improve Promonize” / “Personalized risk insights” with plain-language data use.

3. **Aggregation pipeline**  
   - Nightly or on-device rollup: per-user features (e.g. scans/week, % high risk, time-of-day clusters).  
   - Later: secure server feature store if multi-device.

4. **Model v0**  
   - Start with **interpretable rules + logistic or small classifier** on features — not a black-box LLM for prediction.  
   - Add “why we nudged you” copy tied to rules.

5. **Evaluation**  
   - Offline metrics + shadow mode before changing prod thresholds.

**Exit criteria:** Personalized nudge or risk score **beats** baseline on held-out data; no regression on false positives vs manual review set.

---

## Suggested order of execution (sprints)

| Sprint | Focus | Delivers |
|--------|--------|----------|
| S0 | **Behavior events + dev export** | Foundation for Phase 4; shipped (`behaviorEvents`, `saveScanToHistory` surface) |  
| S1 | Clipboard suggest + settings | **Shipped:** Settings → Personalized insights (opt-in); Home focus → optional clipboard analyze prompt; dev tools in `__DEV__` |
| S2 | API `tactics` + UI chips | **Shipped:** `backend/services/psychologyTactics.js`, mobile `scamTactics` + `TacticChips` on Home / Scanner / Assistant |
| S3 | Android alert polish | **Shipped (v1):** AI ≥70% local notification (`shieldAlerts` + `expo-notifications`); app resume → `flushShieldEvents` retry; Kotlin heuristic alert copy + HIGH channel |
| S4 | iOS alert strategy v1 | Phase 3 iOS |
| S5 | Feature rollup + rule-based nudge | Phase 4 v0 |
| S6 | Optional cloud sync of aggregates | Phase 4 scale |

---

## What we started building (S0)

- **`src/lib/behaviorEvents.ts`** — local append-only events, capped list.  
- **`saveScanToHistory(..., surface)`** — records `scan_completed` with `home` | `scanner` | `assistant`.  
- **Onboarding completion** — records `onboarding_completed`.

Next step: **iOS alert strategy v1** (S4) or optional behavior batch export with explicit consent.
