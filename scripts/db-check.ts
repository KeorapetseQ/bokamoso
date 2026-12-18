/**
 * Offline database check: applies every migration to an in-memory Postgres (PGlite)
 * with minimal stand-ins for Supabase's `auth` and `storage` schemas, then runs
 * row-level-security and RPC scenarios as different users.
 *
 *   npm run db:check
 *
 * It needs neither Docker nor a Supabase project, but the stubs are only an
 * approximation of the hosted platform.
 */
import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const SUPABASE_STUBS = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
grant anon, authenticated, service_role to current_user;

create schema auth;
create table auth.users (
  id uuid primary key,
  email text,
  raw_user_meta_data jsonb not null default '{}'
);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth to anon, authenticated, service_role;

create schema storage;
create table storage.buckets (
  id text primary key, name text, public boolean,
  file_size_limit bigint, allowed_mime_types text[]
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets(id),
  name text not null
);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
$$;
grant usage on schema storage to authenticated;
grant select, insert, delete on storage.objects to authenticated;

create publication supabase_realtime;
`;

const U = {
  ana: "00000000-0000-4000-8000-00000000000a",
  ben: "00000000-0000-4000-8000-00000000000b",
  cat: "00000000-0000-4000-8000-00000000000c",
};

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  console.log(`${ok ? "  ✓" : "  ✗"} ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail)}` : ""}`);
  if (!ok) failures++;
}

async function main() {
  const db = new PGlite();
  await db.exec(SUPABASE_STUBS);

  const dir = join(process.cwd(), "supabase", "migrations");
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(join(dir, file), "utf8"));
    console.log(`applied ${file}`);
  }

  /** Run statements as an authenticated user, inside a transaction that is kept. */
  async function as<T = Record<string, unknown>>(user: string | null, sql: string, params: unknown[] = []) {
    return db.transaction(async (tx) => {
      await tx.exec(user ? `set local role authenticated` : `set local role anon`);
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user ?? ""]);
      return (await tx.query<T>(sql, params)).rows;
    });
  }
  async function fails(user: string | null, sql: string, params: unknown[] = [], match?: string) {
    try {
      await as(user, sql, params);
      return false;
    } catch (e) {
      return match ? String((e as Error).message).includes(match) : true;
    }
  }

  console.log("\nprofiles");
  await db.query(`insert into auth.users (id, email, raw_user_meta_data) values
    ($1, 'ana@example.com', '{"full_name":"Ana"}'),
    ($2, 'ben@example.com', '{}'),
    ($3, 'cat@example.com', '{"name":"Cat"}')`, [U.ana, U.ben, U.cat]);
  const names = await db.query<{ display_name: string }>(`select display_name from public.profiles order by id`);
  check("trigger creates profiles with names", names.rows.map((r) => r.display_name).join() === "Ana,ben,Cat", names.rows);
  check("invalid timezone rejected", await fails(U.ana, `update public.profiles set timezone = 'Mars/Base' where id = auth.uid()`, [], "invalid timezone"));
  await as(U.ana, `update public.profiles set timezone = 'Africa/Johannesburg', onboarded = true where id = auth.uid()`);
  await as(U.ben, `update public.profiles set timezone = 'America/New_York' where id = auth.uid()`);
  check("cannot read strangers' profiles", (await as(U.ana, `select id from public.profiles`)).length === 1);
  check("cannot update others' profiles", (await as(U.ana, `update public.profiles set display_name = 'x' where id = $1 returning id`, [U.ben])).length === 0);

  console.log("\nsquads");
  const [{ id: squad }] = await as<{ id: string }>(U.ana, `select public.create_squad('Night Owls', '🦉') as id`);
  const [{ invite_code: code, timezone: squadTz }] = await as<{ invite_code: string; timezone: string }>(U.ana, `select invite_code, timezone from public.squads where id = $1`, [squad]);
  check("creator is owner, squad uses creator tz", squadTz === "Africa/Johannesburg" &&
    (await as<{ role: string }>(U.ana, `select role from public.squad_members where squad_id = $1`, [squad]))[0]?.role === "owner");
  check("invite code is 8 unambiguous chars", /^[A-HJKMNP-Z2-9]{8}$/.test(code), code);
  check("non-member cannot see squad", (await as(U.ben, `select id from public.squads`)).length === 0);
  const preview = await as<{ name: string; member_count: number }>(null, `select * from public.get_squad_preview($1)`, [code.toLowerCase().slice(0, 4) + "-" + code.slice(4)]);
  check("anon preview works with loose formatting", preview[0]?.name === "Night Owls" && preview[0]?.member_count === 1, preview);
  check("anon cannot join", await fails(null, `select public.join_squad($1)`, [code]));
  check("bad code rejected", await fails(U.ben, `select public.join_squad('ZZZZZZZZ')`, [], "invalid_code"));
  await as(U.ben, `select public.join_squad($1)`, [code]);
  await as(U.ben, `select public.join_squad($1)`, [code]); // idempotent
  check("join is idempotent", (await as(U.ben, `select * from public.squad_members where squad_id = $1`, [squad])).length === 2);
  check("squadmates see each other's profiles", (await as(U.ben, `select id from public.profiles`)).length === 2);
  check("member cannot rename squad", (await as(U.ben, `update public.squads set name = 'Hijacked' where id = $1 returning id`, [squad])).length === 0);
  check("owner can rename squad", (await as(U.ana, `update public.squads set name = 'Night Owls 2' where id = $1 returning id`, [squad])).length === 1);
  check("member cannot insert memberships directly", await fails(U.cat, `insert into public.squad_members (squad_id, user_id) values ($1, $2)`, [squad, U.cat]));

  // capacity: fill to 20 with service role
  for (let i = 0; i < 18; i++) {
    const id = `00000000-0000-4000-9000-${String(i).padStart(12, "0")}`;
    await db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, `filler${i}@example.com`]);
    await db.query(`insert into public.squad_members (squad_id, user_id) values ($1, $2)`, [squad, id]);
  }
  check("21st member rejected", await fails(U.cat, `select public.join_squad($1)`, [code], "squad_full"));
  await db.query(`delete from public.squad_members where squad_id = $1 and user_id::text like '00000000-0000-4000-9000-%'`, [squad]);

  console.log("\ncheck-ins");
  const [ci] = await as<{ id: string; local_date: string; created_at: Date }>(U.ben,
    `insert into public.checkins (subject, minutes, created_at, local_date) values ('Calculus', 45, '2001-01-01', '2001-01-01') returning id, local_date::text, created_at`);
  check("users cannot back-date check-ins", new Date(ci.created_at).getFullYear() > 2001 && ci.local_date !== "2001-01-01", ci);
  const nyToday = (await db.query<{ d: string }>(`select (now() at time zone 'America/New_York')::date::text as d`)).rows[0].d;
  check("local_date uses the user's timezone", ci.local_date === nyToday, { got: ci.local_date, want: nyToday });
  check("photo path must be in own folder", await fails(U.ben, `insert into public.checkins (subject, minutes, photo_path) values ('x', 1, $1)`, [`${U.ana}/p.jpg`]));
  check("cannot check in as someone else", await fails(U.ben, `insert into public.checkins (user_id, subject, minutes) values ($1, 'x', 1)`, [U.ana]));
  check("squadmate sees check-in", (await as(U.ana, `select id from public.checkins`)).length === 1);
  check("outsider does not", (await as(U.cat, `select id from public.checkins`)).length === 0);
  await db.query(`insert into public.checkins (user_id, subject, minutes, created_at, local_date) values ($1, 'Seeded', 30, now() - interval '3 days', current_date - 3)`, [U.ana]);
  check("trusted role can backfill history", (await db.query(`select 1 from public.checkins where subject = 'Seeded' and local_date = current_date - 3`)).rows.length === 1);

  console.log("\nreactions & comments");
  await as(U.ana, `insert into public.checkin_reactions (checkin_id, emoji) values ($1, '🔥')`, [ci.id]);
  check("invalid emoji rejected", await fails(U.ana, `insert into public.checkin_reactions (checkin_id, emoji) values ($1, '💩')`, [ci.id]));
  check("outsider cannot react", await fails(U.cat, `insert into public.checkin_reactions (checkin_id, emoji) values ($1, '🔥')`, [ci.id]));
  await as(U.ana, `insert into public.checkin_comments (checkin_id, body) values ($1, 'Nice work!')`, [ci.id]);
  check("comment visible to author of check-in", (await as(U.ben, `select body from public.checkin_comments`)).length === 1);
  check("outsider cannot comment", await fails(U.cat, `insert into public.checkin_comments (checkin_id, body) values ($1, 'hi')`, [ci.id]));

  console.log("\nnudges");
  check("cannot nudge someone already checked in", await fails(U.ana, `insert into public.nudges (squad_id, to_user) values ($1, $2)`, [squad, U.ben], "already_checked_in"));
  await as(U.ben, `insert into public.nudges (squad_id, to_user) values ($1, $2)`, [squad, U.ana]);
  check("one nudge per person per day", await fails(U.ben, `insert into public.nudges (squad_id, to_user) values ($1, $2)`, [squad, U.ana]));
  check("cannot nudge non-squadmate", await fails(U.ana, `insert into public.nudges (squad_id, to_user) values ($1, $2)`, [squad, U.cat]));
  check("recipient sees nudge", (await as(U.ana, `select id from public.nudges where to_user = auth.uid()`)).length === 1);

  console.log("\nrooms, timers, activity");
  const [{ s }] = await as<{ s: string }>(U.ana, `select public.start_room_session($1) as s`, [squad]);
  check("outsider cannot start a room session", await fails(U.cat, `select public.start_room_session($1)`, [squad], "forbidden"));
  check("heartbeat extends own fresh session", (await as<{ ok: boolean }>(U.ana, `select public.room_heartbeat($1) as ok`, [s]))[0].ok === true);
  check("cannot heartbeat someone else's session", (await as<{ ok: boolean }>(U.ben, `select public.room_heartbeat($1) as ok`, [s]))[0].ok === false);
  check("cannot write room_sessions directly", await fails(U.ana, `update public.room_sessions set joined_at = now() - interval '5 hours'`, []) ||
    (await as(U.ana, `update public.room_sessions set joined_at = now() - interval '5 hours' returning id`)).length === 0);
  await db.query(`update public.room_sessions set joined_at = now() - interval '40 minutes', last_seen_at = now() - interval '10 minutes' where id = $1`, [s]);
  check("stale session cannot be revived", (await as<{ ok: boolean }>(U.ana, `select public.room_heartbeat($1) as ok`, [s]))[0].ok === false);
  const act = await as<{ user_id: string; checkins: number; room_minutes: number }>(U.ben, `select * from public.daily_activity where user_id = $1 and local_date = (now() at time zone 'Africa/Johannesburg')::date`, [U.ana]);
  check("daily_activity aggregates room minutes for squadmates", act[0]?.room_minutes === 30, act);
  check("daily_activity hidden from outsiders", (await as(U.cat, `select * from public.daily_activity`)).length === 0);
  const [t1] = await as<{ phase: string; started_at: Date | null }>(U.ben, `select * from public.set_room_timer($1, 'start', 'focus', 1500)`, [squad]);
  check("member starts shared timer with server time", t1.phase === "focus" && t1.started_at !== null, t1);
  await db.query(`update public.room_timers set started_at = now() - interval '100 seconds' where squad_id = $1`, [squad]);
  const [t2] = await as<{ paused_remaining_sec: number }>(U.ana, `select * from public.set_room_timer($1, 'pause')`, [squad]);
  check("pause stores remaining seconds", t2.paused_remaining_sec === 1400, t2);
  const [t3] = await as<{ paused_remaining_sec: number | null; elapsed: number }>(U.ana,
    `select paused_remaining_sec, extract(epoch from now() - started_at)::int as elapsed from public.set_room_timer($1, 'resume')`, [squad]);
  check("resume continues where it paused", t3.paused_remaining_sec === null && t3.elapsed === 100, t3);
  check("outsider cannot touch timer", await fails(U.cat, `select public.set_room_timer($1, 'reset')`, [squad], "forbidden"));
  check("timer not writable directly", await fails(U.ana, `update public.room_timers set phase = 'idle' where squad_id = $1`, [squad]) ||
    (await as(U.ana, `update public.room_timers set phase = 'idle' where squad_id = $1 returning squad_id`, [squad])).length === 0);
  check("server_now is callable", (await as<{ n: Date }>(U.ana, `select public.server_now() as n`))[0].n instanceof Date);

  console.log("\nGoogle Meet link");
  const meet = "https://meet.google.com/abc-defg-hij";
  check("any member can set the Meet link", (await as<{ u: string }>(U.ben, `select public.set_meet_url($1, $2) as u`, [squad, meet]))[0].u === meet);
  check("squadmates see the link", (await as<{ meet_url: string }>(U.ana, `select meet_url from public.squads where id = $1`, [squad]))[0]?.meet_url === meet);
  check("outsider cannot set the link", await fails(U.cat, `select public.set_meet_url($1, $2)`, [squad, meet], "forbidden"));
  check("anon cannot set the link", await fails(null, `select public.set_meet_url($1, $2)`, [squad, meet]));
  check("non-Meet links rejected", await fails(U.ben, `select public.set_meet_url($1, 'https://evil.example/abc')`, [squad], "squads_meet_url_format"));
  check("look-alike domains rejected", await fails(U.ben, `select public.set_meet_url($1, 'https://meet.google.com.evil.example/abc')`, [squad], "squads_meet_url_format"));
  check("member cannot bypass via direct update", (await as(U.ben, `update public.squads set meet_url = null where id = $1 returning id`, [squad])).length === 0);
  check("empty string clears the link", (await as<{ u: string | null }>(U.ana, `select public.set_meet_url($1, '  ') as u`, [squad]))[0].u === null &&
    (await db.query<{ meet_url: string | null }>(`select meet_url from public.squads where id = $1`, [squad])).rows[0].meet_url === null);

  console.log("\nchat");
  await as(U.ana, `insert into public.messages (squad_id, body) values ($1, 'Hello owls')`, [squad]);
  check("members read chat", (await as(U.ben, `select id from public.messages`)).length === 1);
  check("outsider cannot post", await fails(U.cat, `insert into public.messages (squad_id, body) values ($1, 'spam')`, [squad]));

  console.log("\nstorage");
  await as(U.ben, `insert into storage.objects (bucket_id, name) values ('proofs', $1)`, [`${U.ben}/a.jpg`]);
  check("cannot upload proof into another user's folder", await fails(U.ben, `insert into storage.objects (bucket_id, name) values ('proofs', $1)`, [`${U.ana}/a.jpg`]));
  check("squadmate can read proof", (await as(U.ana, `select id from storage.objects where bucket_id = 'proofs'`)).length === 1);
  check("outsider cannot read proof", (await as(U.cat, `select id from storage.objects where bucket_id = 'proofs'`)).length === 0);

  console.log("\nleaving");
  await as(U.ana, `select public.leave_squad($1)`, [squad]);
  check("ownership passes on when owner leaves", (await db.query<{ role: string }>(`select role from public.squad_members where squad_id = $1 and user_id = $2`, [squad, U.ben])).rows[0]?.role === "owner");
  check("ex-member loses access", (await as(U.ana, `select id from public.messages`)).length === 0);
  await as(U.ben, `select public.leave_squad($1)`, [squad]);
  check("empty squad is deleted", (await db.query(`select id from public.squads where id = $1`, [squad])).rows.length === 0);

  console.log(failures ? `\n${failures} check(s) failed` : "\nAll database checks passed");
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
