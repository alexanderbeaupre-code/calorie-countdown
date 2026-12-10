# Calorie Countdown

Your goal weight, turned into a live calorie countdown.

- **Today** — each midnight the clock resets to your daily deficit target and ticks down as your body burns energy. Food adds to it, exercise takes it off. Finish the day at zero or below and you made your deficit.
- **Overall goal** — total calories between your trend weight and your goal weight, ticking down live, with a projected goal date.
- **Calendar** — every day's final number. Weigh-ins rewrite history with what the scale says really happened, and calibrate your real daily burn.

Works without logging food (weigh-ins alone drive the overall clock and the scale-adjusted calendar), and is built to sit on top of any calorie tracker through Apple Health / Health Connect.

## Stack

| Piece | What | Why |
| --- | --- | --- |
| App | [Expo](https://expo.dev) SDK 58, React Native, Expo Router, TypeScript | One codebase for iPhone, Android and web |
| Data | [Supabase](https://supabase.com) (Postgres + auth) | Row-level security, email sign-in, free tier |
| Web hosting | [Vercel](https://vercel.com) | Preview link for every push, stable dev URL |

The app is **local-first**: it saves everything on the device and works with no account and no Supabase keys. Signing in adds backup and sync.

## Project layout

```
src/core/clock.ts        All the math (daily clock, overall clock, trend weight, calibration, safety rules). Pure, tested.
src/data/store.tsx       App state: local storage + Supabase sync
src/lib/supabase.ts      Supabase client (null when keys aren't set)
src/app/(tabs)/          Screens: index (clock), calendar, settings
supabase/migrations/     Database schema with row-level security
tests/clock.test.ts      Unit tests for src/core/clock.ts
```

## Run it

```sh
npm install
npm test            # math unit tests
npm run typecheck
npx expo start      # press w for web, or scan the QR code with Expo Go
```

## Set up the services (about 15 minutes)

### 1. GitHub
Create a **private** repo (e.g. `calorie-countdown`) under your personal account and push this folder.

### 2. Supabase
1. Create a project at supabase.com (free tier is fine).
2. **SQL editor** → paste and run `supabase/migrations/0001_init.sql`.
3. **Authentication → Sign In / Providers → Email**: keep Email enabled.
4. **Authentication → URL Configuration**: set Site URL to your Vercel URL and add it (and `http://localhost:8081`) under Redirect URLs, so the emailed sign-in link comes back to the app.
5. The project URL and publishable key are already in `src/lib/supabase.ts` (both are public by design). To point at a different project, set them in `.env.local` (see `.env.example`).
6. Optional, for the native app: set up custom SMTP (e.g. Resend) so the **Magic link or OTP** template can include `{{ .Token }}`, and users get a 6-digit code instead of a link.

The publishable key is safe in the app: row-level security means each user can only read and write their own rows.

### 3. Vercel (development URL)
1. Import the GitHub repo at vercel.com/new. `vercel.json` already sets the build (`expo export -p web` → `dist`).
2. Add the two `EXPO_PUBLIC_SUPABASE_*` variables under **Settings → Environment Variables**.
3. Every push gets a preview URL; the main branch gets your stable dev URL. Open it on your phone and "Add to Home Screen".

## Roadmap

1. **Now:** web dev build on Vercel, manual logging, weigh-ins, calendar, sync.
2. **Native iPhone build** (Expo dev build via `eas build`): read Dietary Energy, Active Energy and Body Mass from Apple Health so the clock works with MyFitnessPal, Cronometer, Lose It!, MacroFactor and smart scales automatically. The `entries.source` / `external_id` columns are ready for this.
3. **Lock Screen widget / Live Activity** showing the countdown.
4. **Android** via Health Connect (same codebase).
5. Later: photo logging, and the Foodlings game as a separate project sharing `src/core`.

## Safety

The app refuses goals below the goal-weight check, deficits faster than about 1% of body weight per week, and plans that leave less than 1,500 kcal/day (men) or 1,200 kcal/day (women). It is for adults 18+ and gives estimates, not medical advice.
