alter table public.fanmap_gatherings add column network_city integer references public.fanmap_cities;
create index fanmap_local_invites on public.fanmap_gatherings(team_key,network_city,starts_at) where network_city is not null;
create function public.fanmap_local_invitations(team_key text, share_event uuid default null)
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
 where g.team_key=$1 and not g.cancelled and g.starts_at>now() and c.lat between home.lat-0.37 and home.lat+0.37
 and public.fanmap_city_distance(home.lat,home.lon,c.lat,c.lon)<=25 order by g.starts_at limit 20) item);
end $$;
revoke all on function public.fanmap_local_invitations(text,uuid) from public,anon,authenticated;
grant execute on function public.fanmap_local_invitations(text,uuid) to authenticated;
