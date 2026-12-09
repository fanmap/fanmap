-- Selection changes still use the member state's optimistic revision check.
drop trigger retain_member_teams on public.fanmap_member_state;
create function public.fanmap_leave_removed_networks() returns trigger language plpgsql set search_path='' as $$
begin
 delete from public.fanmap_local_fans m where m.member_id=new.user_id
 and not exists(select 1 from jsonb_each_text(coalesce(new.state->'myTeams','{}')) pick where pick.value=m.team);
 return new;
end $$;
create trigger leave_removed_networks after update of state on public.fanmap_member_state
for each row when ((old.state->'myTeams') is distinct from (new.state->'myTeams')) execute function public.fanmap_leave_removed_networks();
-- The state is saved by the service role, which normally has no direct access to local memberships.
alter function public.fanmap_leave_removed_networks() security definer;
revoke all on function public.fanmap_leave_removed_networks() from public,anon,authenticated;

alter table public.fanmap_gatherings add column confirm_after timestamptz not null default '-infinity';
alter table public.fanmap_gathering_rsvps add column confirmed_at timestamptz not null default now();
create function public.fanmap_reconfirm_changed_event() returns trigger language plpgsql set search_path='' as $$
begin new.confirm_after=clock_timestamp(); return new; end $$;
create trigger reconfirm_changed_event before update on public.fanmap_gatherings for each row
when ((old.team_key,old.kind,old.place,old.address,old.starts_at) is distinct from (new.team_key,new.kind,new.place,new.address,new.starts_at))
execute function public.fanmap_reconfirm_changed_event();
create or replace function public.fanmap_set_rsvp(gathering uuid,viewer uuid,choice text) returns boolean
language plpgsql security invoker set search_path='' as $$
begin
 perform 1 from public.fanmap_gatherings where id=gathering and starts_at>now() and not cancelled for share;
 if not found then return false; end if;
 insert into public.fanmap_gathering_rsvps(gathering_id,member_id,response,confirmed_at) values(gathering,viewer,choice,clock_timestamp())
 on conflict(gathering_id,member_id) do update set response=excluded.response,confirmed_at=excluded.confirmed_at;
 return true;
end $$;
create function public.fanmap_confirmed_attendance(event_id uuid,after_time timestamptz) returns integer
language sql stable security definer set search_path='' as $$
 select count(*)::integer from public.fanmap_gathering_rsvps r join auth.users u on u.id=r.member_id
 where r.gathering_id=event_id and r.response='Going' and r.confirmed_at>=after_time and u.email_confirmed_at is not null
 and not coalesce(u.is_anonymous,false) and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
$$;
create function public.fanmap_visible_gatherings(team text,viewer uuid,invitation uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(item) order by (item.id=invitation) desc nulls last,starts_at),'[]') from (
 select g.id,g.kind,g.title,g.place,g.address,g.details,g.starts_at,g.cancelled,g.host_id=viewer as hosting,
 a.going,(a.going>=3 and not g.cancelled) as listed,case when r.confirmed_at>=g.confirm_after then r.response end as response
 from public.fanmap_gatherings g
 cross join lateral(select public.fanmap_confirmed_attendance(g.id,g.confirm_after) as going) a
 left join public.fanmap_gathering_rsvps r on r.gathering_id=g.id and r.member_id=viewer
 where g.team_key=team and g.starts_at>=now() and (g.host_id=viewer or g.id=invitation or r.member_id is not null or (not g.cancelled and a.going>=3))
 order by (g.id=invitation) desc nulls last,g.starts_at,g.id limit 100) item
$$;
create or replace function public.fanmap_list_gatherings(team text,viewer uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select public.fanmap_visible_gatherings(team,viewer,null)
$$;
revoke all on function public.fanmap_confirmed_attendance(uuid,timestamptz),public.fanmap_visible_gatherings(text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.fanmap_confirmed_attendance(uuid,timestamptz),public.fanmap_visible_gatherings(text,uuid,uuid) to service_role;
create or replace function public.fanmap_local_invitations(team_key text, share_event uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare network jsonb; home public.fanmap_cities;
begin
 network:=public.fanmap_local_network(team_key);
 if not (network->>'joined')::boolean then
   if share_event is not null then raise exception 'Join this team’s local network first.'; end if;
   return '[]';
 end if;
 select c.* into strict home from public.fanmap_cities c join public.fanmap_local_fans m on m.city=c.id where m.member_id=auth.uid() and m.team=$1;
 if share_event is not null then
   update public.fanmap_gatherings g set network_city=home.id where g.id=share_event and g.team_key=$1 and g.host_id=auth.uid() and not g.cancelled and g.starts_at>now();
   if not found then raise exception 'Choose an upcoming event you host.'; end if;
 end if;
 return (select coalesce(jsonb_agg(to_jsonb(item) order by starts_at),'[]') from
 (select g.id,g.title,g.starts_at,g.place from public.fanmap_gatherings g join public.fanmap_cities c on c.id=g.network_city
 where g.team_key=$1 and not g.cancelled and g.starts_at>now() and public.fanmap_confirmed_attendance(g.id,g.confirm_after)>=3 and c.lat between home.lat-0.37 and home.lat+0.37
 and public.fanmap_city_distance(home.lat,home.lon,c.lat,c.lon)<=25 order by g.starts_at limit 20) item);
end $$;
