# Bokamoso 🔥

*Bokamoso* is Setswana for "the future". It's a mobile-first web app where students and teammates study together in **squads**, check in every day, keep **streaks** alive (personal and squad), nudge each other, and study together in **Google Meet** study rooms with a shared Pomodoro timer.

- **Stack:** Next.js 16 (App Router, Cache Components) · TypeScript · Tailwind 4 · shadcn/ui · Supabase (Postgres, Auth, Realtime, Storage) · Google Meet links · Web Push · PWA
- **Plan and data model:** [docs/PLAN.md](docs/PLAN.md)

## Quick start

You need **Node 20+** and a free **Supabase** project. Push keys are optional at first: everything else works without them.

```bash
npm install
cp .env.example .env.local      # then fill it in (see below)
```

### 1. Supabase

1. Create a project at [supabase.com](https://supabase.com).
2. **Database:** open *SQL Editor* and run each file in [`supabase/migrations/`](supabase/migrations/) in order (oldest first): paste the whole file, then click *Run*. (Or with the CLI: `npx supabase link --project-ref <ref>` then `npx supabase db push`. If the CLI asks for a config, run `npx supabase init` first.)
3. **API keys** (*Project Settings → API Keys*) go into `.env.local`:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or the legacy *anon* key)
   - `SUPABASE_SECRET_KEY` (or the legacy *service_role* key). **Server only, never expose it.**
4. **Auth → URL Configuration:** Site URL `http://localhost:3000`; add `http://localhost:3000/auth/callback` to *Redirect URLs*.
5. *Optional, for quick local demos:* **Auth → Providers → Email → turn off "Confirm email"**, so sign-up logs you straight in.
6. *Optional, Google sign-in:* create an OAuth client in Google Cloud Console (authorized redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback`), then enable **Auth → Providers → Google** with its client ID and secret.

### 2. Demo data

```bash
npm run seed
```

This creates a squad, **Night Owls 🦉** (invite code `STUDY247`), with five members and up to ten weeks of history: streaks, a used freeze, badges, room time, reactions, comments, chat and nudges.
Log in as **`demo@example.com` / `bokamoso-demo`**. Naledi hasn't checked in today, so you'll see the streak warning, a nudge, and the celebration after you check in.

### 3. Run it

```bash
npm run dev          # http://localhost:3000
```

On your phone (same Wi-Fi), open `http://<your-computer's-IP>:3000`. Push notifications need HTTPS on non-localhost origins, so for full testing on a phone use a tunnel (for example `npx cloudflared tunnel --url http://localhost:3000`) or deploy.

### 4. Study rooms (Google Meet)

No setup or keys. In a squad's **Room** tab, any member creates a meeting in Google Meet and pastes its link once; the whole squad then uses it. **Join on Google Meet** opens the call in a new tab and starts counting study time while the Bokamoso room tab stays open (a heartbeat every minute). Free Google accounts end group calls after 60 minutes; rejoining the same link starts a new call.

### 5. Push notifications and reminders

```bash
npm run vapid:generate   # paste the keys into NEXT_PUBLIC_VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY
```

Set `CRON_SECRET` to any long random string. Reminders and the Monday recap are sent by `GET /api/cron`, which must be called every 5–15 minutes with `Authorization: Bearer $CRON_SECRET`:

- **Locally:** `npm run cron:dev` (alongside `npm run dev`).
- **In production**, Supabase's scheduler (`pg_cron` and `pg_net`) calls the job every 10 minutes. This works on any host. The secret is kept in Supabase Vault, so it never appears in the job's definition. Replace the two placeholders and run this in the SQL Editor; it is safe to run again:
  ```sql
  create extension if not exists pg_cron;
  create extension if not exists pg_net;

  do $$
  declare v_id uuid;
  begin
    select id into v_id from vault.secrets where name = 'bokamoso_cron_secret';
    if v_id is null then
      perform vault.create_secret('YOUR_CRON_SECRET', 'bokamoso_cron_secret');
    else
      perform vault.update_secret(v_id, 'YOUR_CRON_SECRET');
    end if;
  end $$;

  select cron.schedule('bokamoso-cron', '*/10 * * * *', $job$
    select net.http_get(
      url := 'https://YOUR-DOMAIN/api/cron',
      headers := jsonb_build_object('Authorization', 'Bearer ' ||
        (select decrypted_secret from vault.decrypted_secrets where name = 'bokamoso_cron_secret')),
      timeout_milliseconds := 30000
    );
  $job$);
  ```
  To check it after 10 minutes, run `select status_code, created from net._http_response order by created desc limit 5;`. Each row should show `200`. (Vercel Cron also works but needs a paid plan for anything more often than daily.)

On iPhone, web push works only after **Share → Add to Home Screen** (iOS 16.4+). The app tells users this.

### 6. Deploy (Vercel)

1. `npx vercel login`, then `npx vercel link`.
2. Add every variable from `.env.example`, for example `npx vercel env add SUPABASE_SECRET_KEY production`. Set `NEXT_PUBLIC_SITE_URL` to the production address. `.vercelignore` keeps `.env.local` from being uploaded.
3. Run `npx vercel deploy --prod`. The build runs on Vercel.
4. In Supabase, go to **Authentication → URL Configuration**. Set **Site URL** to the production address and add `https://YOUR-SITE/**` to **Redirect URLs**.
5. Schedule the reminder job with the SQL in section 5.
6. Run `E2E_BASE_URL=https://YOUR-SITE npm run e2e` to test the live site.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm test` | Unit tests (streaks, freezes, timezones, squad streaks, XP, reminders) |
| `npm run db:check` | Applies the migration to an in-memory Postgres (PGlite) and checks RLS, RPCs and triggers as different users. No Docker needed. |
| `npm run typecheck` / `lint` | Types / ESLint |
| `npm run check` | All of the above |
| `npm run e2e` | Browser test of the main flows (sign-up, squads, check-in with photo, reactions, chat, study room, timer, profile) against the running app and your Supabase project. Uses your installed Edge (`E2E_BROWSER=chrome` for Chrome). Run `npm run dev` first. |
| `npm run seed` | Recreate the demo squad |
| `npm run cron:dev` | Call the reminder job every 5 min locally |
| `npm run vapid:generate` | Generate web push keys |
| `npm run icons` | Re-render PWA icons from `public/icons/icon.svg` |

## How streaks work

The rules live in [`src/lib/streaks`](src/lib/streaks/index.ts) as pure functions with tests.

- **Active day:** at least one check-in, **or** 10+ minutes in the squad's study room (tracked while the Room tab is open), on your **own local day** (your profile timezone). Each check-in's date is stamped by the database at insert time, so it can't be back-dated, and changing timezone later doesn't rewrite history.
- **Freezes:** 2 per calendar month, used automatically on a missed past day while you have a streak. A frozen day keeps the streak but doesn't add to it. Today is never "missed" until it's over.
- **Warning:** if you haven't checked in and fewer than 6 hours are left in your day, home shows "your streak ends in 3h 12m" and says whether a freeze will cover you.
- **Squad streak:** a day counts only when **every** member (who had joined by then) was active. If someone missed, the day is held when each person who missed used a freeze, and the streak breaks otherwise. Each member is judged on their own calendar day, and the squad only finalises a date once the member furthest behind (by timezone) has finished it. People who join late in the day aren't counted until the next day.
- **XP:** 10 per check-in (max 5 a day), 1 per 5 minutes (max 4 h a day), +20 for meeting your daily goal. Levels need 100, 200, 300… more XP each. Badges at 7, 30 and 100 days of *longest* streak.

Streaks, freezes, XP and badges are **derived** from check-ins and room sessions, never stored, so they can't drift out of sync. History is read for the last 400 days.

## Project structure

```
src/
  app/
    (auth)/            login, signup, server actions
    (app)/             signed-in pages with bottom nav: home, checkin, squads/[id]/{chat,room,week}, badges, profile
    api/               push subscribe, cron
    join/[code]/       public invite page
  components/          flame, confetti, day strip, avatars, shadcn/ui
  lib/
    streaks/ gamification/ reminders.ts dates.ts   ← pure logic + tests
    data/              server-only queries
    supabase/          server / browser / admin clients
supabase/migrations/   schema, RLS, RPCs, storage, realtime
scripts/               seed, db-check, cron-dev, icons
public/sw.js           service worker (push, offline page, static cache)
```

## Light on data

- Pages are partially prerendered: a static shell loads at once and personal data streams in. Most HTML is 5–10 KB gzipped.
- First visit downloads about 220 KB of gzipped JS (mostly the React/Next.js runtime). The service worker caches it, so later visits cost only the HTML.
- Proof photos and avatars are resized in the browser (≤ 1280 px JPEG, typically 100–250 KB) before upload.
- Video calls happen in Google Meet, so the app itself downloads no video code. Meet's own data saver settings apply.

## Security notes

- Every table has row-level security. Squad data is visible only to members, and check-ins only to people who share a squad with the author. Membership changes go through `security definer` RPCs (`create_squad`, `join_squad`, `leave_squad`) that enforce the 20-member cap.
- Proof photos are in a private bucket under `<user_id>/…` and shown through 1-hour signed URLs.
- The secret key is used only by server code: the cron job, push fan-out, push re-registration and the seed script.
- `.env*` files are git-ignored (except `.env.example`).

## Known limitations and next steps

- No end-to-end browser tests yet. Pure logic and database policies are tested; UI flows were checked by building and rendering, not clicked through against a live project.
- Squad streaks compare members by calendar date, so a member's freeze is matched to the squad day with the same date label (exact for same-timezone squads, close for mixed ones).
- Streak history is computed from the last 400 days, so streaks longer than that display as 400.
- Possible next steps: squad-complete celebration push, check-in editing within 10 minutes, Storybook for components, Playwright tests, and an image CDN transform for avatars.
