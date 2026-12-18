# Bokamoso — v1 plan

*Bokamoso* (Setswana: "the future"). Students and teammates study together and keep each other honest with streaks, squads and live study rooms.

## Key decisions

| Topic | Decision |
|---|---|
| What counts as an "active day" | At least one check-in **or** ≥ 10 minutes in a live room, on that local day. Hitting the daily goal is tracked separately (progress ring and bonus XP). |
| Personal day boundary | The user's timezone. Each check-in stores `local_date`, which a DB trigger sets from the profile timezone at insert time, so later timezone changes never rewrite history. |
| Squad day boundary | The squad's timezone (set at creation). Each member's activity is bucketed into squad-local dates. |
| Squad streak | +1 on a squad day when **every** member (who had joined by that day) was active. If someone missed, the day is held (no growth, no break) only if each missing member had a freeze that day. Otherwise the streak resets. |
| Freezes | 2 per calendar month per person, applied automatically to the earliest missed days. They are **derived** from history by a pure function, not stored, so they can never drift. |
| XP, levels, badges | Derived from history by pure functions (`src/lib/gamification`). Badges at a longest streak of 7, 30 and 100 days. |
| Room time | `room_sessions` rows with a heartbeat each minute (`room_heartbeat` RPC). Minutes = `last_seen_at − joined_at`. Clients can't write timestamps directly. |
| Shared Pomodoro | A `room_timers` row per squad, synced with Supabase Realtime. Clients compute the remaining time from `started_at`. |
| Reminders | `/api/cron/reminders` (protected by `CRON_SECRET`) runs every ~10 min, finds users whose local reminder time has passed, who haven't checked in, and who haven't been reminded today (`notification_log`), then sends a web push. On Monday mornings it also sends the weekly recap. |
| Data-light | Server Components by default, streamed behind `<Suspense>`. Photos are resized to ≤1280px JPEG on the client before upload. Calls run in Google Meet, so the app ships no video code. No animation libraries. |

## Data model (Postgres / Supabase)

```
profiles          id (=auth.users.id) · display_name · avatar_url · timezone · goal_type(minutes|tasks)
                  · goal_target · reminder_enabled · reminder_time · onboarded · created_at
squads            id · name · emoji · invite_code(unique) · timezone · created_by · created_at
squad_members     squad_id · user_id · role(owner|member) · joined_at          PK(squad_id,user_id)
checkins          id · user_id · subject · minutes · note · photo_path · local_date · created_at
checkin_reactions checkin_id · user_id · emoji                                 PK(all)
checkin_comments  id · checkin_id · user_id · body · created_at
room_sessions     id · squad_id · user_id · joined_at · last_seen_at
room_timers       squad_id(PK) · phase(idle|focus|break) · duration_sec · started_at · paused_remaining_sec
messages          id · squad_id · user_id · body · created_at
nudges            id · squad_id · from_user · to_user · local_date · created_at UNIQUE(from,to,date)
push_subscriptions id · user_id · endpoint(unique) · p256dh · auth
notification_log  user_id · kind(reminder|weekly) · local_date                   PK(all)
```

A check-in belongs to the **user**, not to a squad, so one check-in counts for every squad they're in. Row-level security uses two `security definer` helpers: `is_squad_member(squad)` and `shares_squad_with(user)`. Joining a squad goes through the `join_squad(code)` RPC, which enforces the 20-member cap.

## Pages

| Route | Purpose |
|---|---|
| `/` | Landing page (static) |
| `/login`, `/signup`, `/auth/callback` | Email + password and Google OAuth |
| `/onboarding` | Name, avatar, timezone (auto-detected), daily goal, reminder time |
| `/home` | Streak flame, today's progress, at-risk warning, freezes left, my squads, nudges |
| `/checkin` | Log a session: subject, minutes, note, optional photo |
| `/squads/new`, `/squads/join`, `/join/[code]` | Create a squad or join by code or link |
| `/squads/[id]` | Squad streak, today's board (who's in and who's out, with nudges), feed with reactions and comments |
| `/squads/[id]/chat` | Real-time chat |
| `/squads/[id]/room` | Squad's Google Meet link, study-time tracking and shared Pomodoro |
| `/squads/[id]/week` | Weekly recap and leaderboard |
| `/profile` | Settings, badges, level, notifications, theme |

## Build order

Each step is checked (typecheck, lint, unit tests, build, smoke test) before the next one starts.

1. Scaffold: Next.js, Tailwind, shadcn/ui, theme, Supabase clients, proxy session refresh
2. **Auth and profiles**: sign-up/login (email + Google), onboarding
3. **Squads**: create, invite code and link, join (2–20 members)
4. **Check-ins**: form, photo upload, feed
5. **Streaks**: pure functions with unit tests (timezones, freezes, missed days, squad), then the UI (flame, warning, celebration)
6. Reactions and comments
7. Gamification: XP, levels, badges, weekly leaderboard and recap
8. Accountability: nudges, web push, scheduled reminders
9. Squad chat (Realtime)
10. Study rooms (Google Meet link, replacing LiveKit on 2026-12-19) with Pomodoro and room-time tracking
11. PWA (manifest, service worker, icons), seed data, README
