# Promonize Mobile (Expo)

## Run

- `npm install`
- `npm run start`
- `npm run android`

## Environment

- Copy `.env.example` to `.env`
- Set `EXPO_PUBLIC_API_BASE_URL`:
  - Android emulator: `http://10.0.2.2:3001`
  - Physical device: `http://<your-lan-ip>:3001`

## Supabase (login / account sync)

1. Create or open your project at [supabase.com/dashboard](https://supabase.com/dashboard)
2. Copy **Settings → API → Project URL** and **anon public key** into `mobile/.env`:
   - `EXPO_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co`
   - `EXPO_PUBLIC_SUPABASE_ANON_KEY=<anon-key>`
3. Run the mobile schema in **SQL Editor**: `../backend/db/supabase_mobile_schema.sql`
4. Verify connectivity: `npm run check:supabase`
5. Restart Expo after env changes: `npx expo start --clear`

If login shows a network error, the project URL usually does not exist anymore (deleted/wrong ref). Re-copy the URL from the dashboard and run `npm run check:supabase` until it passes.

## Build AAB

- `npx eas login`
- `npx eas build -p android --profile production`
- Submit resulting `.aab` in Play Console.
