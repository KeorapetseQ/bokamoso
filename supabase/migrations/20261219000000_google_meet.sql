-- Study rooms use Google Meet instead of an in-app video call.
-- Each squad keeps one Meet link; any member can set or change it.
-- Room time is still tracked by room_sessions while the member's Bokamoso room tab is open.

alter table public.squads
  add column meet_url text
  constraint squads_meet_url_format
  check (meet_url is null or meet_url ~ '^https://meet\.google\.com/[a-z0-9-]{3,64}$');

create or replace function public.set_meet_url(p_squad uuid, p_url text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text := nullif(btrim(p_url), '');
begin
  if not public.is_squad_member(p_squad) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.squads set meet_url = v_url where id = p_squad;
  return v_url;
end;
$$;

revoke execute on function public.set_meet_url(uuid, text) from public, anon;
grant execute on function public.set_meet_url(uuid, text) to authenticated, service_role;
