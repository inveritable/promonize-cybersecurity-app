# Promonize

Monorepo: Expo mobile app (repo root), Node API (`backend/`), docs, and marketing site.

## Quick start — mobile

```powershell
npm install
npm run start
npm run android
```

### Environment

Copy `.env.example` to `.env`:

- `EXPO_PUBLIC_API_BASE_URL` — Android emulator: `http://10.0.2.2:3001`; physical device: `https://api.promonize.com`
- `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY` — from Supabase dashboard

Verify Supabase: `npm run check:supabase`

### Supabase setup

1. Create project at [supabase.com/dashboard](https://supabase.com/dashboard)
2. Run `backend/db/supabase_mobile_schema.sql` in SQL Editor
3. Restart Expo after env changes: `npx expo start --clear`

## Backend

```powershell
cd backend
npm install
npm start
```

Port **3001** by default. Copy `backend/.env.example` → `backend/.env` (`GROQ_API_KEY`, `DATABASE_URL`, etc.).

## Repo layout

| Path | Purpose |
|------|---------|
| `/` | Expo app (`App.tsx`, `src/`, `android/`) |
| `backend/` | Express API |
| `docs/` | Audit, RevenueCat setup, dev plan |
| `promonize-site/` | Static site for promonize.com |

## Build AAB

```powershell
npx eas login
npx eas build -p android --profile production
```

## Docs

- [Capability audit](./docs/CAPABILITY_AUDIT.md)
- [RevenueCat setup](./docs/REVENUECAT_SETUP.md)
- [Dev plan → Phase 4](./docs/DEV_PLAN_TO_PHASE4.md)
