-- Bokamoso: initial schema
-- Tables, row-level security, RPCs, storage buckets and realtime.
-- Streaks, freezes, XP and badges are derived in TypeScript (src/lib/streaks,
-- src/lib/gamification) from the `daily_activity` view, so nothing here can drift.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function public.is_valid_timezone(tz text)
returns boolean
language sql stable
set search_path = ''
as $$
  select exists (select 1 from pg_catalog.pg_timezone_names where name = tz);
$$;

-- Unambiguous alphabet (no 0/O/1/I/L) for invite codes people read aloud.
create or replace function public.gen_invite_code()
returns text
language plpgsql volatile
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  code text := '';
begin
  for i in 1..8 loop
    code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
  end loop;
  return code;
end;
$$;

-- ---------------------------------------------------------------------------
-- Profiles
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 50),
  avatar_url text check (avatar_url is null or char_length(avatar_url) <= 500),
  timezone text not null default 'UTC',
  goal_type text not null default 'minutes' check (goal_type in ('minutes', 'tasks')),
  goal_target integer not null default 30 check (goal_target between 1 and 720),
  reminder_enabled boolean not null default false,
  reminder_time time not null default '19:00',
  onboarded boolean not null default false,
  created_at timestamptz not null default now()
);

create or replace function public.validate_timezone()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not public.is_valid_timezone(new.timezone) then
    raise exception 'invalid timezone: %', new.timezone using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger profiles_validate_timezone
  before insert or update of timezone on public.profiles
  for each row execute function public.validate_timezone();

-- Create a profile for every new auth user (email or Google).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    left(coalesce(
      nullif(new.raw_user_meta_data ->> 'full_name', ''),
      nullif(new.raw_user_meta_data ->> 'name', ''),
      split_part(coalesce(new.email, ''), '@', 1)
    ), 50),
    new.raw_user_meta_data ->> 'avatar_url'
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Squads
-- ---------------------------------------------------------------------------

create table public.squads (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 40),
  emoji text not null default '📚' check (char_length(emoji) <= 16),
  invite_code text not null unique default public.gen_invite_code(),
  timezone text not null default 'UTC',
  created_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

create trigger squads_validate_timezone
  before insert or update of timezone on public.squads
  for each row execute function public.validate_timezone();

create table public.squad_members (
  squad_id uuid not null references public.squads (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (squad_id, user_id)
);

create index squad_members_user_idx on public.squad_members (user_id);

-- Is the current user a member of this squad?
create or replace function public.is_squad_member(p_squad uuid)
returns boolean
language sql stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.squad_members
    where squad_id = p_squad and user_id = auth.uid()
  );
$$;

-- Does the current user share at least one squad with this user (or is it them)?
create or replace function public.shares_squad_with(p_user uuid)
returns boolean
language sql stable
security definer
set search_path = ''
as $$
  select p_user = auth.uid() or exists (
    select 1
    from public.squad_members me
    join public.squad_members them on them.squad_id = me.squad_id
    where me.user_id = auth.uid() and them.user_id = p_user
  );
$$;

-- Hard cap of 20 members, enforced under a row lock so concurrent joins can't overshoot.
create or replace function public.enforce_squad_capacity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.squads where id = new.squad_id for update;
  if (select count(*) from public.squad_members where squad_id = new.squad_id) >= 20 then
    raise exception 'squad_full' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger squad_members_capacity
  before insert on public.squad_members
  for each row execute function public.enforce_squad_capacity();

create or replace function public.create_squad(p_name text, p_emoji text default '📚')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_tz text;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  select timezone into v_tz from public.profiles where id = auth.uid();

  insert into public.squads (name, emoji, timezone, created_by)
  values (trim(p_name), coalesce(nullif(trim(p_emoji), ''), '📚'), coalesce(v_tz, 'UTC'), auth.uid())
  returning id into v_id;

  insert into public.squad_members (squad_id, user_id, role)
  values (v_id, auth.uid(), 'owner');

  return v_id;
end;
$$;

-- Public preview for invite links: just enough to show "Join <name>?".
create or replace function public.get_squad_preview(p_code text)
returns table (id uuid, name text, emoji text, member_count integer)
language sql stable
security definer
set search_path = ''
as $$
  select s.id, s.name, s.emoji,
    (select count(*)::int from public.squad_members m where m.squad_id = s.id)
  from public.squads s
  where s.invite_code = upper(regexp_replace(p_code, '[^a-zA-Z0-9]', '', 'g'));
$$;

create or replace function public.join_squad(p_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select id into v_id from public.squads
  where invite_code = upper(regexp_replace(p_code, '[^a-zA-Z0-9]', '', 'g'));
  if v_id is null then
    raise exception 'invalid_code' using errcode = 'P0002';
  end if;

  insert into public.squad_members (squad_id, user_id)
  values (v_id, auth.uid())
  on conflict (squad_id, user_id) do nothing;

  return v_id;
end;
$$;

-- Leave a squad. Ownership passes to the longest-standing member; an empty squad is deleted.
create or replace function public.leave_squad(p_squad uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_next uuid;
begin
  delete from public.squad_members
  where squad_id = p_squad and user_id = auth.uid()
  returning role into v_role;

  if v_role is null then
    return;
  end if;

  if not exists (select 1 from public.squad_members where squad_id = p_squad) then
    delete from public.squads where id = p_squad;
  elsif v_role = 'owner' then
    select user_id into v_next from public.squad_members
    where squad_id = p_squad order by joined_at limit 1;
    update public.squad_members set role = 'owner'
    where squad_id = p_squad and user_id = v_next;
  end if;
end;
$$;

create or replace function public.regenerate_invite_code(p_squad uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text;
begin
  if not exists (
    select 1 from public.squad_members
    where squad_id = p_squad and user_id = auth.uid() and role = 'owner'
  ) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.squads set invite_code = public.gen_invite_code()
  where id = p_squad returning invite_code into v_code;
  return v_code;
end;
$$;

-- ---------------------------------------------------------------------------
-- Check-ins, reactions, comments
-- ---------------------------------------------------------------------------

create table public.checkins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  subject text not null check (char_length(subject) between 1 and 80),
  minutes integer not null check (minutes between 0 and 720),
  note text check (note is null or char_length(note) <= 500),
  photo_path text,
  local_date date not null,
  created_at timestamptz not null default now()
);

create index checkins_user_date_idx on public.checkins (user_id, local_date);
create index checkins_created_idx on public.checkins (created_at desc);

-- For end users the server decides the time and local day, so check-ins can't be back-dated.
-- Trusted roles (service_role, postgres) may supply both, which the seed script uses.
create or replace function public.set_checkin_local_date()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') or new.created_at is null then
    new.created_at := now();
  end if;
  if current_user in ('authenticated', 'anon') or new.local_date is null then
    new.local_date := (new.created_at at time zone coalesce(
      (select timezone from public.profiles where id = new.user_id), 'UTC'))::date;
  end if;
  return new;
end;
$$;

create trigger checkins_set_local_date
  before insert on public.checkins
  for each row execute function public.set_checkin_local_date();

create table public.checkin_reactions (
  checkin_id uuid not null references public.checkins (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  emoji text not null check (emoji in ('🔥', '👏', '💪', '🎉', '❤️', '🧠')),
  created_at timestamptz not null default now(),
  primary key (checkin_id, user_id, emoji)
);

create table public.checkin_comments (
  id uuid primary key default gen_random_uuid(),
  checkin_id uuid not null references public.checkins (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);

create index checkin_comments_checkin_idx on public.checkin_comments (checkin_id, created_at);

create or replace function public.can_view_checkin(p_checkin uuid)
returns boolean
language sql stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.checkins c
    where c.id = p_checkin and public.shares_squad_with(c.user_id)
  );
$$;

-- ---------------------------------------------------------------------------
-- Live rooms
-- ---------------------------------------------------------------------------

create table public.room_sessions (
  id uuid primary key default gen_random_uuid(),
  squad_id uuid not null references public.squads (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  local_date date not null,
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create index room_sessions_user_date_idx on public.room_sessions (user_id, local_date);
create index room_sessions_squad_idx on public.room_sessions (squad_id, last_seen_at desc);

create or replace function public.start_room_session(p_squad uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not public.is_squad_member(p_squad) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  insert into public.room_sessions (squad_id, user_id, local_date)
  values (
    p_squad,
    auth.uid(),
    (now() at time zone coalesce(
      (select timezone from public.profiles where id = auth.uid()), 'UTC'))::date
  )
  returning id into v_id;
  return v_id;
end;
$$;

-- Extends a session by one beat. A session silent for over 3 minutes (closed tab,
-- sleeping phone) is finished; the client then starts a new one, so idle gaps never count.
create or replace function public.room_heartbeat(p_session uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.room_sessions
  set last_seen_at = now()
  where id = p_session
    and user_id = auth.uid()
    and last_seen_at > now() - interval '3 minutes'
    and joined_at > now() - interval '12 hours';
  return found;
end;
$$;

create table public.room_timers (
  squad_id uuid primary key references public.squads (id) on delete cascade,
  phase text not null default 'idle' check (phase in ('idle', 'focus', 'break')),
  duration_sec integer not null default 1500 check (duration_sec between 60 and 7200),
  started_at timestamptz,
  paused_remaining_sec integer check (paused_remaining_sec is null or paused_remaining_sec >= 0),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

-- Shared Pomodoro. Changes go through this RPC so started_at is the server's clock;
-- clients correct for their own clock drift with server_now().
create or replace function public.set_room_timer(
  p_squad uuid,
  p_action text,          -- start | pause | resume | reset
  p_phase text default 'focus',
  p_duration_sec integer default 1500
)
returns public.room_timers
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.room_timers;
  v_remaining integer;
begin
  if not public.is_squad_member(p_squad) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  insert into public.room_timers (squad_id) values (p_squad) on conflict (squad_id) do nothing;
  select * into t from public.room_timers where squad_id = p_squad for update;

  if p_action = 'start' then
    if p_phase not in ('focus', 'break') then raise exception 'invalid phase'; end if;
    update public.room_timers
    set phase = p_phase, duration_sec = p_duration_sec, started_at = now(), paused_remaining_sec = null
    where squad_id = p_squad returning * into t;
  elsif p_action = 'pause' and t.started_at is not null and t.paused_remaining_sec is null then
    v_remaining := greatest(0, t.duration_sec - floor(extract(epoch from now() - t.started_at))::int);
    update public.room_timers set paused_remaining_sec = v_remaining
    where squad_id = p_squad returning * into t;
  elsif p_action = 'resume' and t.paused_remaining_sec is not null then
    update public.room_timers
    set started_at = now() - make_interval(secs => t.duration_sec - t.paused_remaining_sec), paused_remaining_sec = null
    where squad_id = p_squad returning * into t;
  elsif p_action = 'reset' then
    update public.room_timers set phase = 'idle', started_at = null, paused_remaining_sec = null
    where squad_id = p_squad returning * into t;
  end if;

  update public.room_timers set updated_by = auth.uid(), updated_at = now()
  where squad_id = p_squad returning * into t;
  return t;
end;
$$;

create or replace function public.server_now()
returns timestamptz
language sql stable
as $$ select now(); $$;

-- ---------------------------------------------------------------------------
-- Daily activity: one row per user per local day, from check-ins and room time.
-- security_invoker means the caller's RLS applies.
-- ---------------------------------------------------------------------------

create view public.daily_activity
with (security_invoker = true)
as
select
  user_id,
  local_date,
  sum(checkins)::int as checkins,
  sum(checkin_minutes)::int as checkin_minutes,
  sum(room_minutes)::int as room_minutes
from (
  select user_id, local_date, 1 as checkins, minutes as checkin_minutes, 0 as room_minutes
  from public.checkins
  union all
  select user_id, local_date, 0, 0,
    floor(extract(epoch from (last_seen_at - joined_at)) / 60)::int
  from public.room_sessions
) a
group by user_id, local_date;

-- ---------------------------------------------------------------------------
-- Chat
-- ---------------------------------------------------------------------------

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  squad_id uuid not null references public.squads (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index messages_squad_created_idx on public.messages (squad_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Accountability: nudges, push subscriptions, reminder log
-- ---------------------------------------------------------------------------

create table public.nudges (
  id uuid primary key default gen_random_uuid(),
  squad_id uuid not null references public.squads (id) on delete cascade,
  from_user uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  to_user uuid not null references public.profiles (id) on delete cascade,
  local_date date not null,
  seen boolean not null default false,
  created_at timestamptz not null default now(),
  unique (from_user, to_user, local_date),
  check (from_user <> to_user)
);

create index nudges_to_user_idx on public.nudges (to_user, created_at desc);

-- A nudge is for the recipient's "today", and only while they haven't checked in.
create or replace function public.prepare_nudge()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.local_date := (now() at time zone coalesce(
    (select timezone from public.profiles where id = new.to_user), 'UTC'))::date;
  if exists (
    select 1 from public.checkins
    where user_id = new.to_user and local_date = new.local_date
  ) then
    raise exception 'already_checked_in' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger nudges_prepare
  before insert on public.nudges
  for each row execute function public.prepare_nudge();

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

-- Written only by the cron job (service role), so each notification goes out once:
-- kind 'reminder' at most once per user per local day, 'weekly' once per week (keyed by its Monday).
create table public.notification_log (
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('reminder', 'weekly')),
  local_date date not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, kind, local_date)
);

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.squads enable row level security;
alter table public.squad_members enable row level security;
alter table public.checkins enable row level security;
alter table public.checkin_reactions enable row level security;
alter table public.checkin_comments enable row level security;
alter table public.room_sessions enable row level security;
alter table public.room_timers enable row level security;
alter table public.messages enable row level security;
alter table public.nudges enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.notification_log enable row level security;

-- profiles
create policy "profiles: read self and squadmates" on public.profiles
  for select to authenticated using (public.shares_squad_with(id));
create policy "profiles: update self" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- squads (created via create_squad RPC)
create policy "squads: members read" on public.squads
  for select to authenticated using (public.is_squad_member(id));
create policy "squads: owner updates" on public.squads
  for update to authenticated
  using (exists (select 1 from public.squad_members m
                 where m.squad_id = squads.id and m.user_id = auth.uid() and m.role = 'owner'));

-- squad_members (joined via join_squad RPC, left via leave_squad RPC)
create policy "squad_members: members read" on public.squad_members
  for select to authenticated using (public.is_squad_member(squad_id));

-- checkins
create policy "checkins: read self and squadmates" on public.checkins
  for select to authenticated using (public.shares_squad_with(user_id));
create policy "checkins: insert own" on public.checkins
  for insert to authenticated
  with check (user_id = auth.uid()
              and (photo_path is null or photo_path like auth.uid()::text || '/%'));
create policy "checkins: delete own" on public.checkins
  for delete to authenticated using (user_id = auth.uid());

-- reactions
create policy "reactions: read visible" on public.checkin_reactions
  for select to authenticated using (public.can_view_checkin(checkin_id));
create policy "reactions: add own" on public.checkin_reactions
  for insert to authenticated
  with check (user_id = auth.uid() and public.can_view_checkin(checkin_id));
create policy "reactions: remove own" on public.checkin_reactions
  for delete to authenticated using (user_id = auth.uid());

-- comments
create policy "comments: read visible" on public.checkin_comments
  for select to authenticated using (public.can_view_checkin(checkin_id));
create policy "comments: add own" on public.checkin_comments
  for insert to authenticated
  with check (user_id = auth.uid() and public.can_view_checkin(checkin_id));
create policy "comments: delete own" on public.checkin_comments
  for delete to authenticated using (user_id = auth.uid());

-- room sessions (written only through RPCs)
create policy "room_sessions: read self and squadmates" on public.room_sessions
  for select to authenticated using (public.shares_squad_with(user_id));

-- room timers
create policy "room_timers: members read" on public.room_timers
  for select to authenticated using (public.is_squad_member(squad_id));
-- (changed only through set_room_timer)

-- messages
create policy "messages: members read" on public.messages
  for select to authenticated using (public.is_squad_member(squad_id));
create policy "messages: members send" on public.messages
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_squad_member(squad_id));
create policy "messages: delete own" on public.messages
  for delete to authenticated using (user_id = auth.uid());

-- nudges
create policy "nudges: read involved or squad" on public.nudges
  for select to authenticated
  using (to_user = auth.uid() or from_user = auth.uid() or public.is_squad_member(squad_id));
create policy "nudges: send to squadmate" on public.nudges
  for insert to authenticated
  with check (
    from_user = auth.uid()
    and public.is_squad_member(squad_id)
    and exists (select 1 from public.squad_members m
                where m.squad_id = nudges.squad_id and m.user_id = nudges.to_user)
  );
create policy "nudges: recipient marks seen" on public.nudges
  for update to authenticated using (to_user = auth.uid()) with check (to_user = auth.uid());

-- push subscriptions
create policy "push: own" on public.push_subscriptions
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- notification_log: no policies, service role only.

-- ---------------------------------------------------------------------------
-- Grants (explicit, so the Data API works whether or not the project auto-exposes tables)
-- ---------------------------------------------------------------------------

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on
  public.profiles, public.squads, public.squad_members, public.checkins,
  public.checkin_reactions, public.checkin_comments, public.room_sessions,
  public.room_timers, public.messages, public.nudges, public.push_subscriptions
  to authenticated;
grant select on public.daily_activity to authenticated;
grant all on all tables in schema public to service_role;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
grant execute on function public.get_squad_preview(text) to anon;

-- ---------------------------------------------------------------------------
-- Storage: avatars (public) and proof photos (private, squadmates only)
-- Files live under "<user_id>/..." in both buckets.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', true, 1048576, array['image/jpeg', 'image/png', 'image/webp']),
  ('proofs', 'proofs', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "avatars: owner writes" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars: owner updates" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars: owner deletes" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "proofs: owner uploads" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'proofs' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "proofs: squadmates read" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'proofs'
    and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    and public.shares_squad_with(((storage.foldername(name))[1])::uuid)
  );
create policy "proofs: owner deletes" on storage.objects
  for delete to authenticated
  using (bucket_id = 'proofs' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------------------
-- Realtime (RLS applies to postgres_changes subscriptions)
-- ---------------------------------------------------------------------------

alter publication supabase_realtime add table public.messages, public.room_timers, public.nudges;
